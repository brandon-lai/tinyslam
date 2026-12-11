import { cloneBall } from "../sim/ball";
import { IN, TICK_MS } from "../sim/constants";
import { contactFor, newMatch, solveLaunchFor, step, type Input, type MatchConfig, type MatchState, type SimEvent } from "../sim/match";
import { cfgOf } from "./harness";

export const NONE: Input = { b: 0, r: 0 };

// A rally in progress: player `from` has just hit a ball toward player `to`, who stands
// so it arrives `lateral` metres to their right at a comfortable height.
export function incoming(opts: { cfg?: Partial<MatchConfig>; to?: number; pace?: number; spin?: number; land?: number; lateral?: number; toY?: number; rally?: number; z0?: number } = {}): MatchState {
  const s = newMatch(cfgOf(7, "ranked", "hard", opts.cfg ?? {}));
  const to = opts.to ?? 0;
  const from = 1 - to;
  const pt = s.players[to];
  const pf = s.players[from];
  pf.x = 0;
  pf.y = pf.side * 11.5;
  pt.x = 0;
  pt.y = pt.side * (opts.toY ?? 12.4);
  s.phase = "rally";
  s.rally = opts.rally ?? 3;
  s.lastHitter = from;
  const land = opts.land ?? 9.5;
  const b = solveLaunchFor(s, 0, pf.y, opts.z0 ?? 1.0, 0, pt.side * land, opts.pace ?? 22, opts.spin ?? 0.5);
  s.ball = b;
  s.hitBall = cloneBall(b);
  s.ballVersion++;
  s.hitTick = s.tick + 1;
  s.ballTick = s.tick;
  // Put the receiver so the ball crosses their contact plane `lateral` m to their right.
  const c0 = contactFor(s, to);
  if (c0) {
    const lat = opts.lateral ?? 0.6;
    pt.x = c0.x - -pt.side * lat;
  }
  return s;
}

// Hold `key` from now and release so the release time is exactly `t` ms (sim time).
export function swingAt(s: MatchState, i: number, key: number, t: number, extra = 0, aim = 0, aimFrom = -1, after = 90): SimEvent[] {
  const other = 1 - i;
  const evs: SimEvent[] = [];
  while (true) {
    const relTick = s.tick + 1;
    const r = t - s.tick * TICK_MS;
    const inp: Input = { b: 0, r: 0 };
    const aimNow = aim && (aimFrom < 0 || s.tick * TICK_MS >= aimFrom) ? aim : 0;
    if (r <= 17 - 0.0001) {
      inp.b = aimNow; // key up this tick
      inp.r = Math.round(r);
      const two: [Input, Input] = [NONE, NONE];
      two[i] = inp;
      step(s, two);
      evs.push(...s.events);
      for (let k = 0; k < after; k++) {
        step(s, [NONE, NONE]);
        evs.push(...s.events);
      }
      return evs;
    }
    inp.b = key | extra | aimNow;
    const two: [Input, Input] = [NONE, NONE];
    two[i] = inp;
    two[other] = NONE;
    step(s, two);
    evs.push(...s.events);
    if (relTick > 100000) throw new Error("never released");
  }
}

export function runUntil(s: MatchState, pred: (s: MatchState) => boolean, max = 600, inp: [Input, Input] = [NONE, NONE]): boolean {
  for (let k = 0; k < max; k++) {
    step(s, inp);
    if (pred(s)) return true;
  }
  return false;
}

export function collect(s: MatchState, ticks: number, inp: [Input, Input] = [NONE, NONE]): SimEvent[] {
  const out: SimEvent[] = [];
  for (let k = 0; k < ticks; k++) {
    step(s, inp);
    out.push(...s.events);
  }
  return out;
}

export { IN };

export function hitOf(evs: SimEvent[]) {
  const h = evs.find((e) => e.t === "hit");
  return h && h.t === "hit" ? h : null;
}
