// One bot seat in a real room: a NetClient driven by the HUMAN-profile CPU, behind an
// ordered link with injected latency and jitter. The same code runs in Node (net-bot.ts)
// and in a browser page (bundled by e2e-browsers.ts), so a Firefox or WebKit client can
// play the gate against Node.
import { NetClient } from "../net/client";
import { cpuInput, HUMAN, newCpu } from "../sim/cpu";
import { hashState } from "../sim/match";

export interface SeatOpts {
  base: string;
  room: string;
  token: string;
  name: string;
  cpuSeed: number;
  oneWay: number;
  jitter: number;
  makeWs: (url: string) => WebSocket;
}

export interface SeatResult {
  seat: number;
  points: number; // points settled, as seen by this client
  desyncs: number;
  hashChecks: number;
  hitChecks: number;
  hitMismatches: number;
  ownHits: number;
  gradeMismatches: number; // own hits the server graded differently from what this player saw
  winner: number;
  reason: string;
  finalHash: string;
  rttMs: number;
  ua: string;
}

// An ordered link (WebSockets never reorder): a FIFO drained by one timer, so jitter only
// ever delays a message, never lets a later one overtake it. (One setTimeout per message
// let Node's integer-ms timers reorder close messages: see the commit that added this.)
export function link(oneWay: number, jitter: number) {
  let last = 0;
  const q: { at: number; fn: () => void }[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  const pump = () => {
    timer = null;
    const now = performance.now();
    while (q.length && q[0].at <= now + 0.5) q.shift()!.fn();
    if (q.length) timer = setTimeout(pump, Math.max(0, q[0].at - performance.now()));
  };
  return (fn: () => void) => {
    const at = Math.max(last, performance.now() + oneWay + (Math.random() * 2 - 1) * jitter);
    last = at;
    q.push({ at, fn });
    if (!timer) timer = setTimeout(pump, Math.max(0, at - performance.now()));
  };
}

export function playSeat(o: SeatOpts): Promise<SeatResult> {
  const up = link(o.oneWay, o.jitter);
  const down = link(o.oneWay, o.jitter);
  const url = `${o.base.replace(/^http/, "ws")}/room/${o.room}/ws?token=${o.token}&name=${encodeURIComponent(o.name)}&archetype=baseliner`;
  const ws = o.makeWs(url);
  ws.binaryType = "arraybuffer";
  const cpu = newCpu(HUMAN, o.cpuSeed);
  const predicted = new Map<number, string>();
  let points = 0;
  let ownHits = 0;
  let gradeMismatches = 0;
  return new Promise<SeatResult>((resolve, reject) => {
    const c: NetClient = new NetClient((d) => up(() => ws.readyState === 1 && ws.send(d)), {
      onSettled(e) {
        if (e.t === "point") points++;
        if (e.t === "hit" && e.p === c.seat) {
          ownHits++;
          if (predicted.get(c.conf!.tick) !== `${e.grade}:${e.ms}`) gradeMismatches++;
        }
      },
      onText(m) {
        if (m.t === "end") {
          clearInterval(timer);
          // let the last batches land
          setTimeout(() => {
            ws.close(1000, "done");
            resolve({
              seat: c.seat,
              points,
              desyncs: c.stats.desyncs,
              hashChecks: c.stats.hashChecks,
              hitChecks: c.stats.hitChecks,
              hitMismatches: c.stats.hitMismatches,
              ownHits,
              gradeMismatches,
              winner: m.winner,
              reason: m.reason,
              finalHash: c.conf ? hashState(c.conf) : "",
              rttMs: Math.round(c.stats.rttMs),
              ua: typeof navigator !== "undefined" ? navigator.userAgent : "node",
            });
          }, 500);
        }
        if (m.t === "error") reject(new Error(m.message));
      },
    });
    ws.onmessage = (ev) => down(() => c.onMessage(ev.data as ArrayBuffer | string, performance.now()));
    ws.onerror = () => reject(new Error(`socket error in room ${o.room}`));
    const timer = setInterval(() => {
      c.tick(performance.now(), () => cpuInput(c.pred!, c.seat, cpu));
      for (const { e, tick } of c.drainPredicted()) if (e.t === "hit" && e.p === c.seat) predicted.set(tick, `${e.grade}:${e.ms}`);
    }, 16);
  });
}
