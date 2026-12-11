// A discrete-event network for the netcode tests: one RoomCore, two NetClients driven by
// bots, and links with latency and jitter that keep message order (as a WebSocket does).
import { TICK_MS } from "../sim/constants";
import { cpuInput, HUMAN, newCpu, type CpuProfile } from "../sim/cpu";
import { type MatchConfig, type SimEvent, type MatchState } from "../sim/match";
import { NetClient } from "../net/client";
import { RoomCore } from "../net/room";
import { decodeClient, encodePong, type PlayerInfo, type ServerText } from "../net/protocol";
import { Recorder } from "../sim/log";

interface Ev {
  at: number;
  seq: number;
  run: () => void;
}

class Queue {
  private a: Ev[] = [];
  private seq = 0;
  push(at: number, run: () => void): void {
    const e = { at, seq: this.seq++, run };
    // binary insert
    let lo = 0;
    let hi = this.a.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      const x = this.a[m];
      if (x.at < at || (x.at === at && x.seq < e.seq)) lo = m + 1;
      else hi = m;
    }
    this.a.splice(lo, 0, e);
  }
  pop(): Ev | undefined {
    return this.a.shift();
  }
  get size(): number {
    return this.a.length;
  }
}

function rng(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface LinkSpec {
  oneWayMs: number;
  jitterMs: number; // uniform ± around oneWay
}

export interface HarnessResult {
  points: number;
  ticks: number;
  winner: number;
  desyncs: number;
  hashChecks: number;
  hitChecks: number;
  hitMismatches: number;
  ownHits: number;
  gradeMismatches: number; // a player's hit graded differently by the server than they saw
  lateInputs: number;
  scoreAgrees: boolean;
  lagMs: [number, number];
  rttMs: [number, number];
  serverHash: string;
}

export function runNetMatch(cfg: MatchConfig, links: [LinkSpec, LinkSpec], opts: { seed?: number; profiles?: [CpuProfile, CpuProfile]; maxMs?: number } = {}): HarnessResult {
  const q = new Queue();
  const rand = rng(opts.seed ?? 1);
  let now = 0;
  const lastDown = [0, 0];
  const lastUp = [0, 0];
  const delay = (seat: number) => links[seat].oneWayMs + (rand() * 2 - 1) * links[seat].jitterMs;
  const clients: NetClient[] = [];
  let ended: { winner: number } | null = null;
  const room = new RoomCore(cfg, {
    send(seat, data) {
      for (const k of seat < 0 ? [0, 1] : [seat]) {
        const at = Math.max(lastDown[k], now + delay(k));
        lastDown[k] = at;
        q.push(at, () => clients[k].onMessage(data, now));
      }
    },
    onEnd(winner: number, _r: string, _s: MatchState, _rec: Recorder) {
      ended = { winner };
    },
  });
  const players: [PlayerInfo, PlayerInfo] = [
    { name: "A", connected: true },
    { name: "B", connected: true },
  ];
  // predicted own hits, by tick, to compare with what the server settles
  const predicted: Map<number, string>[] = [new Map(), new Map()];
  const stats = { ownHits: 0, gradeMismatches: 0, points: 0 };
  for (let k = 0; k < 2; k++) {
    const seat = k;
    const c = new NetClient(
      (d) => {
        const at = Math.max(lastUp[seat], now + delay(seat));
        lastUp[seat] = at;
        q.push(at, () => {
          if (typeof d === "string") return;
          const m = decodeClient(d);
          if (!m) return;
          if (m.t === "input") {
            room.onInput(seat, m.tick, m.inp, now);
            room.advance(now);
          } else {
            const reply = encodePong(m.clientT, room.clockMs(now));
            const at = Math.max(lastDown[seat], now + delay(seat));
            lastDown[seat] = at;
            q.push(at, () => clients[seat].onMessage(reply, now));
          }
        });
      },
      {
        onSettled(e: SimEvent) {
          if (e.t === "point" && seat === 0) stats.points++;
          if (e.t === "hit" && e.p === seat) {
            stats.ownHits++;
            const key = predicted[seat].get(c.conf!.tick);
            if (key !== `${e.grade}:${e.ms}`) {
              stats.gradeMismatches++;
              if (process.env.NETDBG) console.log("mismatch", seat, c.conf!.tick, key, e.grade, e.ms, "conf-lag", c.localTick - c.conf!.tick, "opp hit", c.conf!.hitTick);
            }
          }
        },
      },
    );
    clients.push(c);
  }
  const profiles = opts.profiles ?? [HUMAN, HUMAN];
  const cpus = [newCpu(profiles[0], 11), newCpu(profiles[1], 23)];
  // connect both
  room.setConnected(0, true, now);
  room.setConnected(1, true, now);
  for (let k = 0; k < 2; k++) {
    const msg: ServerText = { t: "welcome", v: 1, seat: k, cfg, log: room.rec.log(), serverMs: room.clockMs(now), players, ranked: false };
    const s = JSON.stringify(msg);
    const at = now + delay(k);
    lastDown[k] = at;
    q.push(at, () => clients[k].onMessage(s, now));
  }
  // client frames (rAF with jitter) and the server's own timer
  const frame = (k: number) => {
    const c = clients[k];
    c.tick(now, (t) => {
      const p = c.pred!;
      const inp = cpuInput(p, k, cpus[k]);
      void t;
      return inp;
    });
    // what this player saw for their own hits: predicted at the moment of their release
    c.predict(c.localTick);
    for (const { e, tick } of c.drainPredicted()) if (e.t === "hit" && e.p === k) predicted[k].set(tick, `${e.grade}:${e.ms}`);
    if (!ended) q.push(now + 16.7 + (rand() - 0.5) * 2, () => frame(k));
  };
  const serverTimer = () => {
    room.advance(now);
    if (!ended) q.push(now + 16 + rand() * 2, serverTimer);
  };
  q.push(0, () => frame(0));
  q.push(5, () => frame(1));
  q.push(1, serverTimer);
  const maxMs = opts.maxMs ?? 40 * 60 * 1000;
  while (q.size && now < maxMs) {
    const e = q.pop()!;
    now = e.at;
    e.run();
    if (ended && q.size === 0) break;
  }
  // drain deliveries after the end
  const s = room.s;
  const agree = clients.every((c) => c.conf!.score.winner === s.score.winner && c.conf!.tick === s.tick);
  return {
    points: stats.points,
    ticks: s.tick,
    winner: s.score.winner,
    desyncs: clients[0].stats.desyncs + clients[1].stats.desyncs,
    hashChecks: clients[0].stats.hashChecks + clients[1].stats.hashChecks,
    hitChecks: clients[0].stats.hitChecks + clients[1].stats.hitChecks,
    hitMismatches: clients[0].stats.hitMismatches + clients[1].stats.hitMismatches,
    ownHits: stats.ownHits,
    gradeMismatches: stats.gradeMismatches,
    lateInputs: room.stats[0].late + room.stats[1].late,
    scoreAgrees: agree,
    lagMs: [Math.round(clients[0].stats.lagMs), Math.round(clients[1].stats.lagMs)],
    rttMs: [Math.round(clients[0].stats.rttMs), Math.round(clients[1].stats.rttMs)],
    serverHash: s.tick ? s.tick + ":" + s.score.winner : "",
  };
}

export { TICK_MS };
