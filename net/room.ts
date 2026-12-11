// The authoritative match room, independent of transport: the Durable Object wraps it,
// and the tests drive it directly with simulated latency.
//
// The server settles ticks in order. Tick t is settled once both players' inputs up to t
// have arrived, or once t is REWIND_TICKS (150 ms) old, whichever comes first. A release
// stamped with tick T that arrives in time is therefore judged at T, against the ball the
// player saw (the ball's flight is deterministic, so every machine shows the same ball at
// the same tick). A later release lands on the first unsettled tick, which counts against
// the late player, as the PRD asks. The server never rolls back, so every hit, line call
// and score it sends is final.
import { TICK_MS } from "../sim/constants";
import { Recorder } from "../sim/log";
import { hashState, newMatch, step, type Input, type MatchConfig, type MatchState, type SimEvent } from "../sim/match";
import { BATCH_TICKS, REWIND_TICKS, RECONNECT_S, START_DELAY_TICKS, encodeBatch, encodeHit, type Batch, type HitMsg } from "./protocol";

const VALID_BITS = 511;
const MAX_AHEAD_TICKS = 60;

export interface SeatStats {
  received: number;
  rejected: number;
  applied: number;
  late: number; // arrived after the rewind window and moved to a later tick
  merged: number;
  // how old inputs are on arrival, in ticks behind the room clock: <0, 0-2, 3-5, 6-8, 9+
  age: [number, number, number, number, number];
}

export interface Flags {
  fastReactions: number; // presses under 100 ms after the opponent's hit
  shots: number;
  perfect: number;
}

interface Queued {
  tick: number;
  b: number;
  r: number;
}

export interface RoomOut {
  // seat −1 = both
  send(seat: number, data: ArrayBuffer | string): void;
  onEnd?(winner: number, reason: "played" | "forfeit", s: MatchState, rec: Recorder): void;
}

export class RoomCore {
  s: MatchState;
  rec: Recorder;
  startMs: number | null = null; // wall time of tick 0
  private q: [Queued[], Queued[]] = [[], []];
  private lastRecv = [0, 0];
  private lastQueued = [0, 0];
  private last: [Input, Input] = [
    { b: 0, r: 0 },
    { b: 0, r: 0 },
  ];
  private pending: [Input, Input][] = [];
  private pendingFrom = 1;
  connected = [false, false];
  everConnected = [false, false];
  awaySince: [number | null, number | null] = [null, null];
  private pausedAt: number | null = null;
  stats: [SeatStats, SeatStats] = [
    { received: 0, rejected: 0, applied: 0, late: 0, merged: 0, age: [0, 0, 0, 0, 0] },
    { received: 0, rejected: 0, applied: 0, late: 0, merged: 0, age: [0, 0, 0, 0, 0] },
  ];
  flags: [Flags, Flags] = [
    { fastReactions: 0, shots: 0, perfect: 0 },
    { fastReactions: 0, shots: 0, perfect: 0 },
  ];
  ended: { winner: number; reason: "played" | "forfeit" } | null = null;
  hits = 0;

  constructor(
    public cfg: MatchConfig,
    private out: RoomOut,
  ) {
    this.s = newMatch(cfg);
    this.rec = new Recorder(cfg);
  }

  // The match clock: ms since tick 0 (negative during the countdown).
  clockMs(nowMs: number): number {
    if (this.startMs === null) return -START_DELAY_TICKS * TICK_MS;
    return (this.pausedAt ?? nowMs) - this.startMs;
  }

  nowTick(nowMs: number): number {
    return Math.floor(this.clockMs(nowMs) / TICK_MS);
  }

  setConnected(seat: number, on: boolean, nowMs: number): void {
    this.connected[seat] = on;
    if (on) {
      this.everConnected[seat] = true;
      this.awaySince[seat] = null;
    } else if (!this.ended) this.awaySince[seat] = nowMs;
    const both = this.connected[0] && this.connected[1];
    if (both && this.startMs === null) this.startMs = nowMs + START_DELAY_TICKS * TICK_MS;
    // The match clock stops while a player is away (up to the reconnect window), so nobody
    // loses points to a dropped connection.
    if (!both && this.startMs !== null && this.pausedAt === null && !this.ended) this.pausedAt = nowMs;
    if (both && this.pausedAt !== null) {
      this.startMs = (this.startMs ?? nowMs) + nowMs - this.pausedAt;
      this.pausedAt = null;
    }
  }

  reconnectBy(): number | null {
    const a = [this.awaySince[0], this.awaySince[1]].filter((x): x is number => x !== null && this.everConnected[0] && this.everConnected[1]);
    return a.length ? Math.min(...a) + RECONNECT_S * 1000 : null;
  }

  onInput(seat: number, tick: number, inp: Input, nowMs: number): void {
    const st = this.stats[seat];
    st.received++;
    if (this.ended || this.startMs === null || this.pausedAt !== null) return;
    if ((inp.b & ~VALID_BITS) !== 0 || inp.r < -34 || inp.r > 17 || tick > this.nowTick(nowMs) + MAX_AHEAD_TICKS || !Number.isInteger(tick)) {
      st.rejected++;
      return;
    }
    const age = this.nowTick(nowMs) - tick;
    st.age[age < 0 ? 0 : age < 3 ? 1 : age < 6 ? 2 : age < 9 ? 3 : 4]++;
    const q = this.q[seat];
    const floor = Math.max(this.lastQueued[seat] + 1, this.s.tick + 1);
    let t = tick;
    let r = inp.r;
    if (t < floor) {
      // Late, or behind an earlier late input. A direction-only change folds into the
      // queued tail; anything touching the shot keys or Shift keeps its own tick.
      const tail = q[q.length - 1];
      if (tail && (tail.b & ~15) === (inp.b & ~15)) {
        tail.b = inp.b;
        st.merged++;
        this.lastRecv[seat] = Math.max(this.lastRecv[seat], tick);
        return;
      }
      if (tick <= this.s.tick) st.late++;
      t = floor;
      r = 0;
    }
    q.push({ tick: t, b: inp.b, r });
    this.lastQueued[seat] = t;
    this.lastRecv[seat] = Math.max(this.lastRecv[seat], t);
  }

  private take(seat: number, t: number): Input {
    const q = this.q[seat];
    if (q.length && q[0].tick <= t) {
      const x = q.shift()!;
      this.stats[seat].applied++;
      this.last[seat] = { b: x.b, r: x.r };
    } else this.last[seat] = { b: this.last[seat].b, r: 0 };
    return this.last[seat];
  }

  // Settle every tick that can be settled by wall time nowMs, and send what changed.
  advance(nowMs: number): void {
    if (this.ended) return;
    const by = this.reconnectBy();
    if (by !== null && nowMs >= by) {
      const away = this.awaySince[0] !== null && (this.awaySince[1] === null || this.awaySince[0] <= this.awaySince[1]) ? 0 : 1;
      this.finish(1 - away, "forfeit");
      return;
    }
    if (this.startMs === null || this.pausedAt !== null) return;
    const now = this.nowTick(nowMs);
    const s = this.s;
    let n = 0;
    while (s.tick < now && n < 120) {
      const t = s.tick + 1;
      const known = this.lastRecv[0] >= t && this.lastRecv[1] >= t;
      if (!known && t > now - REWIND_TICKS) break;
      const inputs: [Input, Input] = [this.take(0, t), this.take(1, t)];
      if (this.pending.length === 0) this.pendingFrom = t;
      step(s, inputs);
      this.rec.push(inputs[0], inputs[1]);
      this.pending.push([{ ...inputs[0] }, { ...inputs[1] }]);
      n++;
      let hit = false;
      for (const e of s.events) {
        this.watch(e);
        if (e.t === "hit" || e.t === "serve") hit = true;
      }
      if (hit) {
        // Send the inputs that lead up to the hit first, then the hit itself, at once.
        this.flush(now);
        this.hits++;
        const b = s.hitBall;
        const h: HitMsg = { tick: s.hitTick, p: s.lastHitter, ball: { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, spin: b.spin }, seed: s.rng.s };
        this.out.send(-1, encodeHit(h));
      }
      if (this.pending.length >= BATCH_TICKS) this.flush(now);
      if (s.phase === "over") {
        this.flush(now);
        this.finish(s.score.winner, "played");
        return;
      }
    }
  }

  private watch(e: SimEvent): void {
    const s = this.s;
    if (e.t === "hit") {
      const f = this.flags[e.p];
      f.shots++;
      if (e.grade === "perfect") f.perfect++;
      const p = s.players[e.p];
      // reaction: from the opponent's shot to this player's press
      const react = (p.chargeStart - (s.hitTick - 1)) * TICK_MS;
      if (react > 0 && react < 100) f.fastReactions++;
    }
  }

  flush(serverTick: number): void {
    if (!this.pending.length) return;
    const s = this.s;
    const b: Batch = {
      serverTick: Math.max(0, serverTick),
      from: this.pendingFrom,
      inputs: this.pending,
      pos: [s.players[0].x, s.players[0].y, s.players[1].x, s.players[1].y],
      hash: parseInt(hashState(s), 16),
    };
    this.out.send(-1, encodeBatch(b));
    this.pending = [];
  }

  private finish(winner: number, reason: "played" | "forfeit"): void {
    if (this.ended) return;
    this.ended = { winner, reason };
    this.out.onEnd?.(winner, reason, this.s, this.rec);
  }

  // Abuse rule from the PRD: releases faster than human reaction on every shot.
  suspicious(seat: number): boolean {
    const f = this.flags[seat];
    return (f.shots >= 12 && f.fastReactions >= f.shots * 0.9) || (f.shots >= 30 && f.perfect / f.shots > 0.85);
  }

  health() {
    return {
      tick: this.s.tick,
      phase: this.s.phase,
      started: this.startMs !== null,
      paused: this.pausedAt !== null,
      connected: this.connected,
      hits: this.hits,
      seats: this.stats,
      queued: [this.q[0].length, this.q[1].length],
      ended: this.ended,
    };
  }
}

