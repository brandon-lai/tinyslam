import {
  BALL_R,
  DRAG_K,
  DT,
  GRAVITY,
  MAGNUS_K,
  NET_H_CENTRE,
  NET_H_POST,
  NET_HALF_SPAN,
  RAIN_KEEP,
  RAIN_RESTITUTION,
  SIDE_K,
  SUBSTEPS,
  SURFACE,
  type Surface,
} from "./constants";
import { clamp, fsqrt } from "./math";

export const MAX_TOPSPIN = 1.8;
// A solved shot must clear the net by at least this share of its nominal clearance.
export const NET_MARGIN_MIN = 0.45;

export interface Ball {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spin: number; // + topspin, − slice (normalised, about −1..1)
  side: number; // lateral curve (slice serve), signed
  bounces: number; // bounces since the last hit
  netTouch: boolean;
  stopped: boolean; // dead in the net or rolled out
}

export interface Conditions {
  surface: Surface;
  rainAffects: boolean; // casual + rain only
}

export function netHeight(x: number): number {
  const t = clamp((x < 0 ? -x : x) / NET_HALF_SPAN, 0, 1);
  return NET_H_CENTRE + (NET_H_POST - NET_H_CENTRE) * t * t;
}

export type BallEvent = { kind: "bounce"; x: number; y: number; n: number } | { kind: "net"; cord: boolean; x: number; z: number };

function substep(b: Ball, cond: Conditions, out: BallEvent[] | null): void {
  if (b.stopped) return;
  const sp = fsqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
  const hs = fsqrt(b.vx * b.vx + b.vy * b.vy);
  let ax = -DRAG_K * sp * b.vx;
  let ay = -DRAG_K * sp * b.vy;
  const az = -GRAVITY - DRAG_K * sp * b.vz - MAGNUS_K * b.spin * hs;
  if (b.side !== 0 && hs > 0.001) {
    // Curve perpendicular to horizontal travel.
    const px = -b.vy / hs;
    const py = b.vx / hs;
    ax += SIDE_K * b.side * hs * px;
    ay += SIDE_K * b.side * hs * py;
  }
  b.vx += ax * DT;
  b.vy += ay * DT;
  b.vz += az * DT;
  const py0 = b.y;
  b.x += b.vx * DT;
  b.y += b.vy * DT;
  b.z += b.vz * DT;

  // Net plane crossing.
  if ((py0 < 0 && b.y >= 0) || (py0 > 0 && b.y <= 0)) {
    const f = py0 / (py0 - b.y);
    const zc = b.z - b.vz * DT * (1 - f);
    const xc = b.x - b.vx * DT * (1 - f);
    if ((xc < 0 ? -xc : xc) < NET_HALF_SPAN + 0.3) {
      const h = netHeight(xc);
      if (zc < h - BALL_R) {
        // Into the net: drops dead on the hitter's side.
        b.y = py0 < 0 ? -0.05 : 0.05;
        b.vx *= 0.2;
        b.vy = -b.vy * 0.08;
        b.vz = b.vz < 0 ? b.vz : 0;
        b.spin = 0;
        b.side = 0;
        if (out) out.push({ kind: "net", cord: false, x: xc, z: zc });
        b.netTouch = true;
        b.stopped = b.z <= BALL_R;
      } else if (zc < h + BALL_R) {
        // Net cord: loses pace and pops up, then carries on.
        b.vy *= 0.55;
        b.vx *= 0.7;
        b.vz = (b.vz < 0 ? -b.vz * 0.3 : b.vz) + 0.8;
        b.netTouch = true;
        if (out) out.push({ kind: "net", cord: true, x: xc, z: zc });
      }
    }
  }

  if (b.z <= BALL_R && b.vz < 0) {
    const s = SURFACE[cond.surface];
    let e = s.restitution + (cond.rainAffects ? RAIN_RESTITUTION : 0);
    let keep = s.keep + (cond.rainAffects ? RAIN_KEEP : 0);
    if (b.spin > 0) {
      e *= 1 + 0.14 * b.spin; // topspin kicks up
      keep *= 1 + 0.03 * b.spin;
    } else if (b.spin < 0) {
      e *= 1 + 0.4 * b.spin; // slice stays low
      keep *= 1 + s.sliceSkid * -b.spin;
    }
    if (keep > 0.99) keep = 0.99;
    b.z = BALL_R + (BALL_R - b.z) * e;
    b.vz = -b.vz * e;
    b.vx *= keep;
    b.vy *= keep;
    b.spin *= 0.5;
    b.side *= 0.3;
    b.bounces++;
    if (out) out.push({ kind: "bounce", x: b.x, y: b.y, n: b.bounces });
    if (b.vz < 0.6) {
      b.vz = 0;
      b.z = BALL_R;
      if (hs < 1) b.stopped = true;
    }
  }
}

export function stepBall(b: Ball, cond: Conditions, out: BallEvent[] | null): void {
  for (let i = 0; i < SUBSTEPS; i++) substep(b, cond, out);
}

export function cloneBall(b: Ball): Ball {
  return { ...b };
}

// Find the first ground contact of a trajectory (ignoring the net), for the launch solver.
function landing(b: Ball, cond: Conditions, maxTicks: number): { x: number; y: number; t: number; netZ: number } {
  const c = cloneBall(b);
  c.bounces = 0;
  let netZ = 99;
  for (let t = 0; t < maxTicks * SUBSTEPS; t++) {
    const py0 = c.y;
    const sp = fsqrt(c.vx * c.vx + c.vy * c.vy + c.vz * c.vz);
    const hs = fsqrt(c.vx * c.vx + c.vy * c.vy);
    let ax = -DRAG_K * sp * c.vx;
    let ay = -DRAG_K * sp * c.vy;
    const az = -GRAVITY - DRAG_K * sp * c.vz - MAGNUS_K * c.spin * hs;
    if (c.side !== 0 && hs > 0.001) {
      ax += SIDE_K * c.side * hs * (-c.vy / hs);
      ay += SIDE_K * c.side * hs * (c.vx / hs);
    }
    c.vx += ax * DT;
    c.vy += ay * DT;
    c.vz += az * DT;
    c.x += c.vx * DT;
    c.y += c.vy * DT;
    c.z += c.vz * DT;
    if ((py0 < 0 && c.y >= 0) || (py0 > 0 && c.y <= 0)) {
      const f = py0 / (py0 - c.y);
      const zc = c.z - c.vz * DT * (1 - f);
      const xc = c.x - c.vx * DT * (1 - f);
      netZ = zc - netHeight(xc);
    }
    if (c.z <= BALL_R && c.vz < 0) return { x: c.x, y: c.y, t: t / SUBSTEPS, netZ };
  }
  return { x: c.x, y: c.y, t: maxTicks, netZ };
}

export interface Launch {
  vx: number;
  vy: number;
  vz: number;
  pace: number;
  spin: number;
  netMargin: number;
}

// Solve for a launch velocity from (x0,y0,z0) that lands on (tx,ty) at horizontal speed
// `pace`, clearing the net by about `clearance`. Uses the sim's own integrator, so the
// solution is exact for the sim and identical on every engine. Pace is reduced when the
// requested speed cannot clear the net and still land on target (a low, near ball).
export function solveLaunch(
  x0: number,
  y0: number,
  z0: number,
  tx: number,
  ty: number,
  pace: number,
  spin: number,
  side: number,
  clearance: number,
  cond: Conditions,
  crossesNet: boolean,
): Launch {
  let p = pace;
  let sp = spin;
  let best: Launch | null = null;
  // Curve correction: aim point shifts against the lateral drift of a curving ball.
  let ax = tx;
  let ay = ty;
  for (let attempt = 0; attempt < 16; attempt++) {
    for (let corr = 0; corr < (side !== 0 ? 3 : 1); corr++) {
      const dx = ax - x0;
      const dy = ay - y0;
      const d = fsqrt(dx * dx + dy * dy) || 0.001;
      const ux = dx / d;
      const uy = dy / d;
      let lo = -12;
      let hi = 30;
      let land = { x: 0, y: 0, t: 0, netZ: 0 };
      for (let i = 0; i < 26; i++) {
        const vz = (lo + hi) / 2;
        const b: Ball = { x: x0, y: y0, z: z0, vx: ux * p, vy: uy * p, vz, spin: sp, side, bounces: 0, netTouch: false, stopped: false };
        land = landing(b, cond, 300);
        const ld = (land.x - x0) * ux + (land.y - y0) * uy;
        if (ld < d) lo = vz;
        else hi = vz;
      }
      const vz = (lo + hi) / 2;
      best = { vx: ux * p, vy: uy * p, vz, pace: p, spin: sp, netMargin: crossesNet ? land.netZ : 99 };
      if (side !== 0) {
        ax += tx - land.x;
        ay += ty - land.y;
      }
    }
    if (!crossesNet || best!.netMargin >= clearance * NET_MARGIN_MIN) return best!;
    // Too fast to dip in over the net: roll more topspin first (keeps the pace a good
    // contact earned), and only then take pace off.
    if (sp >= 0 && sp < MAX_TOPSPIN) sp = sp + 0.2 > MAX_TOPSPIN ? MAX_TOPSPIN : sp + 0.2;
    else p *= 0.92;
    if (p < 6) break;
  }
  return best!;
}
