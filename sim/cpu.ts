// CPU opponent, levels 1–5. It plays through the same Input bits a person does: it sees
// a hit only after a reaction delay, runs with the same speed limits, charges, holds a
// direction to aim, and releases with timing noise. Levels differ in reaction, timing
// spread, positioning error and shot choice, not in physics.
// The same planner drives the casual "auto-move" assist and the scripted test players.

import { DRILL_NET_D } from "./drill";
import { CONTACT_AHEAD, COURT_HALF_L, DASH_GAP_MS, DASH_STAMINA, IN, RUN_SPEED, SERVE_PERFECT_MS, SERVICE_LINE, TICK_MS, type ServeKind } from "./constants";
import { clamp, rngGauss, rngNext, type Rng } from "./math";
import { ballPath, contactFor, tossApexMs, type Input, type MatchState } from "./match";

export interface CpuProfile {
  reactMs: number;
  timingSd: number; // ms, Gaussian spread of release vs ideal contact
  timingBias: number; // ms, mean offset (negative = early)
  lapse: number; // chance per shot of a gross error (uniform ±220 ms)
  posSd: number; // metres of positioning error per shot
  aim: number; // 0..1 how often it aims at a line
  power: number; // chance of the power modifier on a sitter
  variety: number; // chance of slice/lob/drop when they fit
  serveSd: number; // ms spread on the serve release
  iq: number; // chance of playing safe when stretched or rushed
  firstServe: ServeKind[];
  // Levels 1–2 roll the serve in: released this many ms before the sweet band, which
  // the sim turns into lost pace (the same rule a person gets), aimed at the receiver.
  serveEase?: number;
  dash?: number; // chance of a deliberate double-tap dash when it can't reach a ball in time
  coop?: boolean; // the rally-practice partner: plain rally balls (the sim places them), home spot by focus
  safe?: boolean; // never aims for a line: rallies down the middle (the practice gate's scripted player)
}

// Level table. Timing spread is the lever that matters most; the rest keep low levels
// from looking robotic and high levels from being unfair (no level reads your inputs).
export const CPU_LEVELS: CpuProfile[] = [
  { reactMs: 330, timingSd: 75, timingBias: -15, lapse: 0.1, posSd: 0.55, aim: 0.05, power: 0, variety: 0.05, iq: 0, serveSd: 90, firstServe: ["kick"], serveEase: 175 },
  { reactMs: 270, timingSd: 55, timingBias: -10, lapse: 0.06, posSd: 0.4, aim: 0.25, power: 0.05, variety: 0.1, iq: 0.3, serveSd: 70, firstServe: ["kick"], serveEase: 95 },
  { reactMs: 210, timingSd: 40, timingBias: -6, lapse: 0.04, posSd: 0.28, aim: 0.4, power: 0.1, variety: 0.15, iq: 0.55, serveSd: 55, firstServe: ["kick", "slice", "flat"], dash: 0.3 },
  { reactMs: 160, timingSd: 29, timingBias: -4, lapse: 0.025, posSd: 0.2, aim: 0.62, power: 0.24, variety: 0.2, iq: 0.75, serveSd: 42, firstServe: ["slice", "flat"], dash: 0.6 },
  { reactMs: 110, timingSd: 16, timingBias: 0, lapse: 0.01, posSd: 0.06, aim: 0.75, power: 0.34, variety: 0.22, iq: 0.95, serveSd: 28, firstServe: ["flat", "slice"], dash: 0.85 },
];

// A person with ordinary anticipation-timing noise (coincidence-timing studies put the
// spread of a timed key release against a moving target at roughly 40–70 ms), used by the
// Perfect-rate gate test. Positioning is human-ish too.
// The rally-practice partner: quick and steady so it gets back nearly everything you hit
// in, and it never decides where its ball goes (the sim sends it to your chosen side and
// depth at your chosen pace).
export const PARTNER: CpuProfile = { reactMs: 110, timingSd: 14, timingBias: 0, lapse: 0, posSd: 0.05, aim: 0, power: 0, variety: 0, iq: 0, serveSd: 28, firstServe: ["kick"], dash: 1, coop: true };

export const HUMAN: CpuProfile = { iq: 0.4, reactMs: 240, timingSd: 60, timingBias: -10, lapse: 0.05, posSd: 0.3, aim: 0.4, power: 0.1, variety: 0.1, serveSd: 70, firstServe: ["kick", "slice"], dash: 0.3 };

export interface Cpu {
  prof: CpuProfile;
  rng: Rng;
  plannedFor: number; // ballVersion planned for
  plannedPoint: number; // phaseTick the serve plan belongs to
  tx: number;
  ty: number;
  tcPlan: number;
  key: number;
  shift: boolean;
  aim: number;
  aimMs: number;
  err: number;
  chargeMs: number;
  serveAt: number;
  serveKind: ServeKind;
  serveAim: number;
  serveErr: number;
  lastDir: number;
  assistOnly: boolean;
  wantDash: boolean; // this ball needs a dash
  dashStep: number; // 0 idle; 1–4 walking through the off/on/off/on double tap
  reach: boolean; // the last plan found a contact it can get to in time
}

export function newCpu(level: number | CpuProfile, seed: number, assistOnly = false): Cpu {
  const prof = typeof level === "number" ? CPU_LEVELS[clamp(level, 1, 5) - 1] : level;
  return {
    prof,
    rng: { s: seed | 0 },
    plannedFor: -1,
    plannedPoint: -1,
    tx: 0,
    ty: 0,
    tcPlan: 0,
    key: 0,
    shift: false,
    aim: 0,
    aimMs: 0,
    err: 0,
    chargeMs: 0,
    serveAt: -1,
    serveKind: "kick",
    serveAim: 0,
    serveErr: 0,
    lastDir: 0,
    assistOnly,
    wantDash: false,
    dashStep: 0,
    reach: false,
  };
}

function timingErr(c: Cpu): number {
  if (rngNext(c.rng) < c.prof.lapse) return (rngNext(c.rng) * 2 - 1) * 220;
  return c.prof.timingBias + rngGauss(c.rng) * c.prof.timingSd;
}

// Direction bits (player frame) that move player i toward court point (tx, ty).
export function steer(s: MatchState, i: number, tx: number, ty: number, dead = 0.14): number {
  const p = s.players[i];
  // court → frame: X = −side·dx, D = −side·dy (D positive toward the net)
  const X = -p.side * (tx - p.x);
  const D = -p.side * (ty - p.y);
  // Brake early enough to stop on the spot: v²/2a with a ≈ 30 m/s².
  const vX = -p.side * p.vx;
  const vD = -p.side * p.vy;
  let b = 0;
  const stopX = (vX * (vX < 0 ? -vX : vX)) / 60;
  const stopD = (vD * (vD < 0 ? -vD : vD)) / 60;
  // Hysteresis, like a person: start moving past the dead zone, keep the key down until
  // the stop would land on the spot. Without it the keys chatter every other tick.
  const ex = X - stopX;
  const ed = D - stopD;
  const d = p.dir;
  if (ex > (d & IN.RIGHT ? 0 : dead)) b |= IN.RIGHT;
  else if (ex < -(d & IN.LEFT ? 0 : dead)) b |= IN.LEFT;
  if (ed > (d & IN.UP ? 0 : dead)) b |= IN.UP;
  else if (ed < -(d & IN.DOWN ? 0 : dead)) b |= IN.DOWN;
  return b;
}

// Where to stand for this incoming ball: the first comfortable contact point the player
// can reach in time, with the ball a little to the forehand (or the side it is already on).
function planRally(s: MatchState, i: number, c: Cpu): void {
  const p = s.players[i];
  const path = ballPath(s);
  const now = s.tick * TICK_MS;
  const speed = 4.6 * RUN_SPEED; // the planner's typical run speed, scaled with the sim's
  let best = -1;
  let bestScore = 1e9;
  let bx = 0;
  let by = 0;
  const k0 = Math.max(1, s.ballTick - path.start);
  const isServe = s.rally === 1;
  for (let k = k0; k < path.len - 1; k++) {
    const n = path.n[k];
    if (n >= 2) break;
    const y = path.y[k];
    const d = y * p.side; // distance from the net on my side
    if (d <= 0.6) continue;
    if (d > COURT_HALF_L + 4) break;
    const z = path.z[k];
    const falling = path.z[k + 1] < z;
    const volleyOk = n === 0 && !isServe && d < SERVICE_LINE + 1 && z > 0.5 && z < 2.4;
    const groundOk = n === 1 && z > 0.35 && z < 1.5 && (falling || z > 0.9);
    if (!volleyOk && !groundOk) continue;
    const t = (path.start + k) * TICK_MS - now;
    const side = (path.x[k] - p.x) * -p.side >= 0 ? 1 : -1;
    const sx = path.x[k] - -p.side * side * 0.55;
    const sy = y + p.side * CONTACT_AHEAD;
    const dist = Math.sqrt((sx - p.x) * (sx - p.x) + (sy - p.y) * (sy - p.y));
    const need = dist / speed + 0.25;
    // Prefer the first reachable groundstroke near waist height; volleys only when
    // already close to the net.
    let score = need > t / 1000 ? 100 + (need - t / 1000) * 50 : k * 0.01 + (z - 0.95) * (z - 0.95);
    if (volleyOk && p.side * p.y > SERVICE_LINE + 1.5) score += 50;
    if (score < bestScore) {
      bestScore = score;
      best = k;
      bx = sx;
      by = sy;
    }
  }
  c.plannedFor = s.ballVersion;
  const tight = best < 0 || bestScore >= 100;
  c.reach = !tight;
  // Far ball: a level that dashes double-taps toward it (the same input a person uses).
  const run = best >= 0 ? Math.sqrt((bx - p.x) * (bx - p.x) + (by - p.y) * (by - p.y)) : 0;
  const far = run >= 4.5 && run / speed + 0.25 > ((path.start + best) * TICK_MS - now) / 1000 - 0.15;
  c.wantDash = far && p.stamina >= DASH_STAMINA + 10 && rngNext(c.rng) < (c.prof.dash ?? 0);
  c.dashStep = 0;
  if (best < 0) {
    c.tx = p.x;
    c.ty = p.y;
    c.tcPlan = now + 600;
  } else {
    c.tx = bx + rngGauss(c.rng) * c.prof.posSd;
    c.ty = by + rngGauss(c.rng) * c.prof.posSd * 0.6;
    c.tcPlan = (path.start + best) * TICK_MS;
  }
  // Shot choice.
  const o = s.players[1 - i];
  const oppAtNet = o.side * o.y < SERVICE_LINE + 1;
  const oppDeep = o.side * o.y > COURT_HALF_L + 1.5;
  const zAt = best >= 0 ? path.z[best] : 1;
  const near = p.side * by < SERVICE_LINE + 1;
  const v = rngNext(c.rng);
  c.key = IN.J;
  c.shift = false;
  if (oppAtNet && v < 0.25 + c.prof.variety) c.key = IN.L;
  else if (isServe && v < 0.25) c.key = IN.K;
  else if (zAt < 0.5 && v < 0.5) c.key = IN.K;
  else if (oppDeep && near && v < c.prof.variety) c.key = IN.I;
  else if (v < c.prof.variety * 0.6) c.key = IN.K;
  if (c.key === IN.J && (near || zAt > 1.1) && rngNext(c.rng) < c.prof.power) c.shift = true;
  // Aim: mostly away from the opponent.
  const a = rngNext(c.rng);
  const oX = -p.side * o.x; // opponent's x in my frame
  c.aim = 0;
  c.aimMs = 120;
  if (a < 0.35 + c.prof.aim * 0.4) c.aim = oX > 0.6 ? IN.LEFT : oX < -0.6 ? IN.RIGHT : rngNext(c.rng) < 0.5 ? IN.LEFT : IN.RIGHT;
  else if (a < 0.45 + c.prof.aim * 0.4) c.aim = IN.UP;
  if (c.aim && rngNext(c.rng) < c.prof.aim) c.aimMs = 330;
  if (tight && rngNext(c.rng) < c.prof.iq) {
    // Stretched: block it back deep and central with a slice or a lob.
    c.key = oppAtNet ? IN.L : IN.K;
    c.shift = false;
    c.aim = 0;
    c.aimMs = 0;
  }
  if (c.prof.coop) {
    c.key = s.cfg.drill?.focus === "slice" ? IN.K : IN.J;
    c.shift = false;
    c.aim = 0;
    c.aimMs = 0;
  } else if (c.prof.safe) {
    c.shift = false;
    c.aim = 0;
    c.aimMs = 0;
    // A rally player mixes topspin with the safer slice (K's window is 20% wider).
    c.key = rngNext(c.rng) < 0.5 ? IN.K : IN.J;
  }
  c.err = timingErr(c);
  if (c.prof.coop) {
    c.chargeMs = 60; // a short wind-up: the sim sets the partner's pace from the drill
    return;
  }
  if (c.prof.safe) {
    c.chargeMs = 60 + rngNext(c.rng) * 120; // a rally ball: a short wind-up, not a full swing
    return;
  }
  c.chargeMs = c.key === IN.J || c.key === IN.K ? 300 + rngNext(c.rng) * 300 : 250;
}

function recoverSpot(s: MatchState, i: number): { x: number; y: number } {
  const p = s.players[i];
  const b = s.ball;
  // Middle of the possible replies, a step behind the baseline.
  return { x: clamp(b.x * 0.35, -2, 2), y: p.side * (COURT_HALF_L + 0.6) };
}

const GAP_TICKS = Math.round(DASH_GAP_MS / TICK_MS);

// Steering makes short taps as it settles on a spot. Pressing the same direction again right
// after one would be a dash, so that one re-press waits until the window has passed.
function unchatter(s: MatchState, i: number, dir: number): number {
  const p = s.players[i];
  const pressed = dir & ~p.prev & 15;
  if (pressed & p.tapDir && s.tick + 1 - p.tapTick <= GAP_TICKS) return dir & ~(pressed & p.tapDir);
  return dir;
}

// Deliberate dash: off, on, off, on along the main direction of travel, one tick each.
function dashTaps(s: MatchState, i: number, c: Cpu, dir: number): number {
  const p = s.players[i];
  const main = dir & (IN.LEFT | IN.RIGHT) || dir & (IN.UP | IN.DOWN);
  if (!main || s.tick < p.dashUntil) return unchatter(s, i, dir);
  c.dashStep++;
  if (c.dashStep >= 4) c.wantDash = false;
  return c.dashStep & 1 ? dir & ~main : dir;
}

// The partner's spot between balls: at the net when you practise lobs, else behind the
// middle of its baseline.
function homeSpot(s: MatchState, i: number): { x: number; y: number } {
  const p = s.players[i];
  return { x: 0, y: p.side * (s.cfg.drill?.focus === "lob" ? DRILL_NET_D : COURT_HALF_L + 0.5) };
}

export function cpuInput(s: MatchState, i: number, c: Cpu): Input {
  const p = s.players[i];
  const dr = s.cfg.drill;
  if (dr && i === 1 && (dr.feeder === "machine" || dr.focus === "serve")) return { b: 0, r: 0 };
  if (c.prof.coop && s.phase === "dead") {
    const h = homeSpot(s, i);
    const b = unchatter(s, i, steer(s, i, h.x, h.y, 0.3));
    c.lastDir = b;
    return { b, r: 0 };
  }
  const now = s.tick * TICK_MS; // the next step's tick − 1, in ms
  let b = 0;
  let r = 0;
  const holding = p.charging !== 0;
  if (s.phase === "serve") {
    if (s.score.server === i) {
      if (c.plannedPoint !== s.phaseTick) {
        c.plannedPoint = s.phaseTick;
        c.serveAt = s.tick + Math.round((150 + rngNext(c.rng) * 200) / TICK_MS);
        const opts = s.serveNum === 2 ? (["kick"] as ServeKind[]) : c.prof.firstServe;
        c.serveKind = opts[Math.floor(rngNext(c.rng) * opts.length)];
        const a = rngNext(c.rng);
        const g = rngGauss(c.rng);
        const ease = c.prof.serveEase ?? 0;
        // A kind first opponent: no aim (the sim aims a no-direction serve at the
        // receiver) and an early release that keeps the pace returnable.
        c.serveAim = ease > 0 ? 0 : a < 0.4 ? IN.LEFT : a < 0.8 ? IN.RIGHT : 0;
        c.serveErr = ease > 0 ? Math.min(-(SERVE_PERFECT_MS + ease) + g * 20, -(SERVE_PERFECT_MS + 30)) : c.prof.timingBias + g * c.prof.serveSd;
      }
      const key = c.serveKind === "slice" ? IN.K : IN.J;
      const shift = c.serveKind === "flat" ? IN.SHIFT : 0;
      if (!s.tossing) {
        if (s.tick >= c.serveAt && !c.assistOnly) b = key | shift;
      } else {
        const t = (s.tick - s.tossTick) * TICK_MS;
        if (t > 120) b |= c.serveAim;
        const rel = s.tossTick * TICK_MS + tossApexMs() + c.serveErr;
        if (holding && now + TICK_MS < rel) b |= key | shift;
        else if (holding) r = clamp(rel - now, -34, 17);
        if (!holding) b |= 0;
      }
    }
    c.lastDir = b & 15;
    return { b, r: Math.round(r) };
  }
  if (s.phase !== "rally") {
    c.lastDir = 0;
    return { b: 0, r: 0 };
  }
  const incoming = s.lastHitter === 1 - i;
  if (incoming) {
    if (c.plannedFor !== s.ballVersion) {
      if ((s.tick - s.hitTick) * TICK_MS >= c.prof.reactMs) planRally(s, i, c);
      else {
        // Not reacted yet: keep doing what we were doing.
        return { b: c.lastDir, r: 0 };
      }
    }
    if (p.swing !== 0) return { b: 0, r: 0 };
    const relT = c.tcPlan + c.err;
    let dir = steer(s, i, c.tx, c.ty);
    if (c.aim && now >= relT - c.aimMs) dir = c.aim;
    else if (!holding) dir = c.wantDash ? dashTaps(s, i, c, dir) : unchatter(s, i, dir);
    b = dir;
    if (c.assistOnly) {
      c.lastDir = dir;
      return { b, r: 0 };
    }
    const cNow = contactFor(s, i);
    const target = cNow ? cNow.tc + c.err : relT;
    const startCharge = target - c.chargeMs;
    if (!holding) {
      if (now >= startCharge && now < target - TICK_MS) b |= c.key | (c.shift ? IN.SHIFT : 0);
    } else {
      if (now + TICK_MS < target && now < relT + 400) b |= c.key | (c.shift ? IN.SHIFT : 0);
      else r = clamp(target - now, -34, 17);
    }
    c.lastDir = dir;
    return { b, r: Math.round(r) };
  }
  // Ball going away: recover.
  const spot = c.prof.coop ? homeSpot(s, i) : recoverSpot(s, i);
  b = unchatter(s, i, steer(s, i, spot.x, spot.y, 0.3));
  c.lastDir = b;
  return { b, r: 0 };
}
