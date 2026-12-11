// The online client's view of a match, independent of transport and rendering. The
// browser engine and the headless test bots both use it.
//
// - `conf` is the settled state: rebuilt by stepping the same sim with the inputs the
//   server settled (20 Hz batches). It is bit-identical to the server's state, which the
//   batch's state hash checks every time.
// - `pred` is conf stepped forward to the local tick with your own unsettled inputs (and
//   the opponent's last settled input held), so your own movement and swing are instant.
// - Hits arrive at once as their own message (position, velocity, spin, seed), so both
//   clients run the ball's whole flight locally, before the batch that settles it.
import { TICK_MS } from "../sim/constants";
import { inputsOf, Recorder, type InputLog } from "../sim/log";
import { hashState, newMatch, step, type Input, type MatchConfig, type MatchState, type SimEvent } from "../sim/match";
import { decodeServer, encodeInput, encodePing, type HitMsg, type PlayerInfo, type ServerText } from "./protocol";

export interface NetStats {
  batches: number;
  hashChecks: number;
  desyncs: number; // settled state hash differs from the server's
  hitChecks: number;
  hitMismatches: number; // a fast-path hit differs from the settled one
  rttMs: number;
  lagMs: number; // how far the settled state trails the local tick
  inputsSent: number;
  shiftedInputs: number; // settled ticks where the server applied something other than what this client sent
  lastShiftTick: number;
}

export interface HitRecord {
  // Shaped like the parts of MatchState that ballPath reads, so pathAt works on it.
  hitTick: number;
  hitBall: MatchState["hitBall"];
  cond: MatchState["cond"];
  ballVersion: number;
  p: number;
  settled: boolean;
}

export interface NetHooks {
  // events from the settled sim, in order, with the state just after their tick
  onSettled?(e: SimEvent, s: MatchState): void;
  onText?(m: ServerText): void;
  onWelcome?(c: NetClient): void;
  // after every settled tick
  onTick?(s: MatchState): void;
}

export class NetClient {
  seat = 0;
  cfg: MatchConfig | null = null;
  conf: MatchState | null = null;
  pred: MatchState | null = null;
  players: [PlayerInfo, PlayerInfo] | null = null;
  ranked = false;
  ended: Extract<ServerText, { t: "end" }> | null = null;
  presence: Extract<ServerText, { t: "presence" }> | null = null;
  hits: HitRecord[] = [];
  rec: Recorder | null = null; // every settled input: the match's log for the post-match screen
  stats: NetStats = { batches: 0, hashChecks: 0, desyncs: 0, hitChecks: 0, hitMismatches: 0, rttMs: 0, lagMs: 100, inputsSent: 0, shiftedInputs: 0, lastShiftTick: -1 };
  // clock: server match ms ≈ local now + offset
  offset = 0;
  private haveClock = false;
  private samples: { rtt: number; off: number }[] = [];
  private lastPing = -1e9;
  localTick = 0; // the newest tick whose input was sampled and sent
  private own = new Map<number, Input>();
  private lastOwn: Input = { b: 0, r: 0 };
  private oppLast: Input = { b: 0, r: 0 };
  private fastHits = new Map<number, HitMsg>();
  private settledHits = new Map<number, HitMsg>();
  private predTick = 0; // newest tick already reported from prediction
  private vers = 1e6;
  private predEvents: { e: SimEvent; tick: number; seat: number }[] = [];

  constructor(
    private send: (d: ArrayBuffer | string) => void,
    public hooks: NetHooks = {},
  ) {}

  get started(): boolean {
    return !!this.conf;
  }

  serverMs(now: number): number {
    return now + this.offset;
  }

  onMessage(data: ArrayBuffer | string, now: number): void {
    if (typeof data === "string") {
      const m = JSON.parse(data) as ServerText;
      if (m.t === "welcome") this.welcome(m, now);
      else if (m.t === "presence") {
        this.presence = m;
        this.players = m.players;
      } else if (m.t === "end") this.ended = m;
      this.hooks.onText?.(m);
      return;
    }
    const m = decodeServer(data);
    if (!m || !this.conf) return;
    if (m.t === "pong") {
      const rtt = now - m.clientT;
      this.samples.push({ rtt, off: m.serverMs + rtt / 2 - now });
      if (this.samples.length > 10) this.samples.shift();
      const best = this.samples.reduce((a, b) => (b.rtt < a.rtt ? b : a));
      this.stats.rttMs = rtt;
      // NTP-style: trust the least-delayed of the recent samples; snap on a big error
      // (the room's clock stops while a player is away), else ease towards it.
      if (!this.haveClock || Math.abs(best.off - this.offset) > 250) this.offset = best.off;
      else this.offset += (best.off - this.offset) * 0.2;
      this.haveClock = true;
      return;
    }
    if (m.t === "hit") {
      const done = this.settledHits.get(m.h.tick);
      if (done) {
        this.checkHit(m.h, done);
        this.settledHits.delete(m.h.tick);
        return;
      }
      this.fastHits.set(m.h.tick, m.h);
      return;
    }
    const b = m.b;
    const s = this.conf;
    if (b.from !== s.tick + 1) return; // a gap can't happen on an ordered socket
    for (const pair of b.inputs) {
      step(s, pair);
      this.rec?.push(pair[0], pair[1]);
      this.oppLast = { b: pair[1 - this.seat].b, r: 0 };
      // An input that reached the server after its 150 ms window lands on a later tick.
      const sent = this.own.get(s.tick);
      if (sent && (sent.b !== pair[this.seat].b || sent.r !== pair[this.seat].r)) {
        this.stats.shiftedInputs++;
        this.stats.lastShiftTick = s.tick;
      }
      this.own.delete(s.tick);
      for (const e of s.events) {
        if (e.t === "hit" || e.t === "serve") this.settleHit(s);
        this.hooks.onSettled?.(e, s);
      }
      this.hooks.onTick?.(s);
    }
    this.stats.batches++;
    this.stats.hashChecks++;
    if (parseInt(hashState(s), 16) !== b.hash) this.stats.desyncs++;
    const lag = (this.localTick - s.tick) * TICK_MS;
    this.stats.lagMs += (lag - this.stats.lagMs) * 0.1;
  }

  private settleHit(s: MatchState): void {
    const h = s.hitBall;
    const rec: HitRecord = { hitTick: s.hitTick, hitBall: { ...h }, cond: s.cond, ballVersion: ++this.vers, p: s.lastHitter, settled: true };
    const mine: HitMsg = { tick: s.hitTick, p: s.lastHitter, ball: { x: h.x, y: h.y, z: h.z, vx: h.vx, vy: h.vy, vz: h.vz, spin: h.spin }, seed: s.rng.s };
    const fast = this.fastHits.get(s.hitTick);
    if (fast) {
      this.checkHit(fast, mine);
      this.fastHits.delete(s.hitTick);
    } else {
      // Usually the batch that settles a hit lands just before the hit message.
      this.settledHits.set(s.hitTick, mine);
      if (this.settledHits.size > 8) this.settledHits.delete(this.settledHits.keys().next().value!);
    }
    this.hits = this.hits.filter((x) => x.hitTick !== s.hitTick);
    this.addHit(rec);
  }

  private checkHit(a: HitMsg, b: HitMsg): void {
    this.stats.hitChecks++;
    const x = a.ball;
    const y = b.ball;
    if (a.p !== b.p || x.x !== y.x || x.y !== y.y || x.z !== y.z || x.vx !== y.vx || x.vy !== y.vy || x.vz !== y.vz || x.spin !== y.spin || a.seed !== b.seed) this.stats.hitMismatches++;
  }

  private addHit(r: HitRecord): void {
    this.hits.push(r);
    this.hits.sort((a, b) => a.hitTick - b.hitTick);
    if (this.hits.length > 8) this.hits.shift();
  }

  private welcome(m: Extract<ServerText, { t: "welcome" }>, now: number): void {
    this.seat = m.seat;
    this.cfg = m.cfg;
    this.players = m.players;
    this.ranked = m.ranked;
    const s = newMatch(m.cfg);
    this.rec = new Recorder(m.cfg);
    let last: [Input, Input] = [
      { b: 0, r: 0 },
      { b: 0, r: 0 },
    ];
    for (const pair of inputsOf(m.log as InputLog)) {
      step(s, pair);
      this.rec.push(pair[0], pair[1]);
      last = pair;
    }
    this.conf = s;
    this.oppLast = { b: last[1 - this.seat].b, r: 0 };
    this.lastOwn = { b: last[this.seat].b, r: 0 };
    this.own.clear();
    this.hits = [];
    if (s.tick > 0) this.hits.push({ hitTick: s.hitTick, hitBall: { ...s.hitBall }, cond: s.cond, ballVersion: ++this.vers, p: s.lastHitter, settled: true });
    this.offset = m.serverMs - now;
    this.haveClock = false;
    this.samples = [];
    this.localTick = Math.max(s.tick, Math.floor(this.serverMs(now) / TICK_MS));
    this.predTick = this.localTick;
    this.hooks.onWelcome?.(this);
  }

  // Sample and send inputs for every local tick that has come due. `sample(t)` returns the
  // input for tick t (the keyboard, or a bot reading `pred`). Returns ticks advanced.
  tick(now: number, sample: (t: number) => Input): number {
    if (!this.conf || this.ended) return 0;
    if (now - this.lastPing > (this.samples.length < 5 ? 100 : 500)) {
      this.lastPing = now;
      this.send(encodePing(now));
    }
    const target = Math.floor(this.serverMs(now) / TICK_MS);
    if (target < 1) return 0;
    // Never run more than 150 ms ahead of what has settled... and never go backwards.
    let n = 0;
    while (this.localTick < target && n < 12) {
      const t = this.localTick + 1;
      if (t <= this.conf.tick) {
        this.localTick = this.conf.tick;
        continue;
      }
      this.predict(t - 1);
      const inp = sample(t);
      this.own.set(t, inp);
      this.lastOwn = inp;
      this.send(encodeInput(t, inp));
      this.stats.inputsSent++;
      this.localTick = t;
      n++;
    }
    if (n === 12) this.localTick = Math.max(this.localTick, target - 1);
    return n;
  }

  // The settled state stepped forward to tick `to` (default: the local tick) with your own
  // inputs and the opponent's last settled input. Events on ticks not predicted before
  // (your own swing and hit, instantly) queue up for `drainPredicted`.
  predict(to = this.localTick): MatchState | null {
    if (!this.conf) return null;
    const p = structuredClone(this.conf);
    for (let t = p.tick + 1; t <= to; t++) {
      const mine = this.own.get(t) ?? this.lastOwnBefore(t);
      step(p, this.seat === 0 ? [mine, this.oppLast] : [this.oppLast, mine]);
      if (t > this.predTick) {
        for (const e of p.events) this.predEvents.push({ e, tick: t, seat: this.seat });
        if (this.predEvents.length > 64) this.predEvents.splice(0, this.predEvents.length - 64);
        this.predTick = t;
      }
    }
    this.pred = p;
    return p;
  }

  drainPredicted(): { e: SimEvent; tick: number }[] {
    const a = this.predEvents;
    this.predEvents = [];
    return a;
  }

  private lastOwnBefore(t: number): Input {
    for (let k = t - 1; k > t - 30; k--) {
      const x = this.own.get(k);
      if (x) return { b: x.b, r: 0 };
    }
    return { b: this.lastOwn.b, r: 0 };
  }
}
