import { cloneBall, solveLaunch, stepBall, type Ball, type BallEvent, type Conditions } from "./ball";
import {
  AIM_LINE_MS,
  AIR_SWING_MS,
  ARCHETYPES,
  AUTO_RELEASE_LATE_MS,
  CALL_S,
  REPLAY_S,
  CHANGEOVER_S,
  CHARGE_MOVE,
  CHARGE_S,
  CHARGE_S_TIRED,
  CLOSE_CALL_M,
  CONTACT_AHEAD,
  COURT_HALF_L,
  COURT_HALF_W,
  DEAD_BALL_S,
  EARLY_LATE_MS,
  GOOD_MS,
  GRAVITY,
  IN,
  LAUNCH_SCATTER,
  SCATTER_M,
  K_RETURN_WIDEN,
  LUNGE_PACE,
  LUNGE_REACH,
  MAX_CONTACT_Z,
  PERFECT_MS,
  PERFECT_PACE,
  REACH,
  SERVE,
  SERVE_CLOCK_S,
  SERVE_KICK_2ND_WIDEN,
  SERVE_PERFECT_MS,
  SERVICE_LINE,
  SET_BREAK_S,
  SHOT,
  SHOT_KEYS,
  SMASH_Z,
  STAMINA_LUNGE,
  STAMINA_MAX,
  STAMINA_PER_M,
  STAMINA_POINT,
  STAMINA_POWER,
  STAMINA_TIRED,
  SURFACE,
  SWING_RECOVER_MS,
  TICK_HZ,
  TICK_MS,
  TIRED_SPEED,
  RUN_SPEED,
  DASH_MS,
  DASH_SPEED,
  DASH_STAMINA,
  DASH_GAP_MS,
  DASH_TAP_MS,
  TOSS_CATCH_Z,
  TOSS_VZ,
  TOSS_Z0,
  VOLLEY_PERFECT_MS,
  type ArchetypeId,
  type Stats,
  type ServeKind,
  type ShotType,
  type Surface,
} from "./constants";
import { clamp, fsqrt, Hasher, lerp, rngGauss, rngNext, type Rng } from "./math";
import { awardPoint, deuceSide, newScore, type FormatId, type PointResult, type Score } from "./rules";
import { DRILL_DEPTH, DRILL_FIRST_S, DRILL_NET_D, DRILL_PACE, DRILL_REFEED_S, DRILL_VOLLEY_D, newDrillState, type DrillConfig, type DrillState } from "./drill";

const DASH_TAP_TICKS = Math.round(DASH_TAP_MS / TICK_MS);
const DASH_GAP_TICKS = Math.round(DASH_GAP_MS / TICK_MS);
const DASH_TICKS = Math.round(DASH_MS / TICK_MS);

export type Grade = "perfect" | "good" | "early" | "late" | "miss";
export type TimeOfDay = "day" | "dusk" | "night";
export type Weather = "dry" | "rain";
export type Mode = "practice" | "casual" | "private" | "ranked" | "tutorial" | "drill";

export interface PlayerConfig {
  name: string;
  archetype: ArchetypeId;
  lefty: boolean;
  stats?: Stats; // a player-style bot's own 100-point line; otherwise the archetype's
}

export interface MatchConfig {
  seed: number;
  format: FormatId;
  surface: Surface;
  time: TimeOfDay;
  weather: Weather;
  mode: Mode;
  players: [PlayerConfig, PlayerConfig];
  firstServer: number;
  drill?: DrillConfig; // rally practice (offline only): no score, player 1 feeds
}

export interface Input {
  b: number; // IN bitmask, directions in the player's own frame
  r: number; // ms offset of a release inside this tick (see releaseTime)
}
export const NO_INPUT: Input = { b: 0, r: 0 };

export interface PlayerStats {
  points: number;
  aces: number;
  doubleFaults: number;
  winners: number;
  unforced: number;
  shots: number;
  lunges: number;
  grades: Record<Grade, number>;
  fastestServe: number;
  firstServes: number;
  firstServesIn: number;
}

export interface Player {
  x: number;
  y: number;
  vx: number;
  vy: number;
  side: number; // baseline at y = side × 11.885
  stamina: number;
  hand: number; // +1 right-handed, −1 left
  prev: number; // previous buttons
  dir: number; // current direction bits
  dirSince: number; // tick the direction last changed
  pressDir: number; // direction bits last pressed, and when (double-tap dash)
  pressTick: number;
  tapDir: number; // direction bits of a completed short tap, and when it was let go
  tapTick: number;
  dashUntil: number; // tick the current dash ends
  charging: number; // shot key bit being held, 0 = none
  chargeStart: number;
  chargeShift: boolean;
  powerArmed: boolean; // Shift tapped since the last shot: the next shot is a power shot
  swing: number; // 0 idle, 1 committed (waiting for contact), 2 recovering
  swingTick: number;
  recoverUntil: number;
  // committed swing
  cTc: number;
  cDt: number;
  cKey: number;
  cShift: boolean;
  cAim: number;
  cAimMs: number;
  cCharge: number;
  cLunge: boolean;
  lastGrade: Grade | "";
  lastGradeTick: number;
  lastMs: number; // signed ms of the last release vs ideal
  serveWarned: boolean;
}

export type Phase = "serve" | "rally" | "dead" | "changeover" | "over";

export type SimEvent =
  | { t: "toss"; p: number; kind: ServeKind }
  | { t: "serve"; p: number; kind: ServeKind; kmh: number; grade: Grade; tx: number; ty: number }
  | { t: "hit"; p: number; shot: ShotType; grade: Grade; ms: number; kmh: number; lunge: boolean; tx: number; ty: number; power: boolean; fh: boolean }
  | { t: "swing"; p: number; key: number }
  | { t: "whiff"; p: number }
  | { t: "bounce"; x: number; y: number; n: number; out: boolean; close: boolean }
  | { t: "net"; cord: boolean }
  | { t: "fault"; p: number; reason: string; double: boolean }
  | { t: "let" }
  | { t: "clockWarning"; p: number }
  | { t: "point"; w: number; reason: string; rally: number; res: PointResult; close: { x: number; y: number } | null }
  | { t: "changeover" }
  | { t: "match"; w: number }
  | { t: "caught"; p: number }
  | { t: "dash"; p: number }
  | { t: "feed"; p: number; kmh: number }
  | { t: "rallyEnd"; count: number; reason: string; by: number; best: boolean };

export interface MatchState {
  cfg: MatchConfig;
  cond: Conditions;
  tick: number;
  rng: Rng;
  phase: Phase;
  phaseTick: number;
  score: Score;
  players: [Player, Player];
  ball: Ball;
  ballVersion: number;
  hitTick: number;
  ballTick: number; // the tick whose end the ball state describes
  hitBall: Ball; // launch state of the last hit/serve; the flight path derives from it
  lastHitter: number; // −1 before the serve contact
  rally: number; // shots this point, serve included
  serveNum: number;
  tossing: boolean;
  tossTick: number;
  serveKind: ServeKind;
  serveClock: number;
  lastPace: number; // horizontal pace of the last shot
  lastLunge: boolean;
  receiverTouched: boolean;
  pending: PointResult | null;
  pointWinner: number;
  stats: [PlayerStats, PlayerStats];
  events: SimEvent[];
  lastServeKmh: number;
  marks: { x: number; y: number; tick: number }[]; // clay ball marks
  closeCall: { x: number; y: number } | null; // the dead ball runs REPLAY_S longer for the replay
  drill: DrillState | null;
}

function emptyStats(): PlayerStats {
  return {
    points: 0,
    aces: 0,
    doubleFaults: 0,
    winners: 0,
    unforced: 0,
    shots: 0,
    lunges: 0,
    grades: { perfect: 0, good: 0, early: 0, late: 0, miss: 0 },
    fastestServe: 0,
    firstServes: 0,
    firstServesIn: 0,
  };
}

function newPlayer(side: number, lefty: boolean): Player {
  return {
    x: 0,
    y: side * COURT_HALF_L,
    vx: 0,
    vy: 0,
    side,
    stamina: STAMINA_MAX,
    hand: lefty ? -1 : 1,
    prev: 0,
    dir: 0,
    dirSince: 0,
    pressDir: 0,
    pressTick: -999,
    tapDir: 0,
    tapTick: -999,
    dashUntil: 0,
    charging: 0,
    chargeStart: 0,
    chargeShift: false,
    powerArmed: false,
    swing: 0,
    swingTick: -999,
    recoverUntil: 0,
    cTc: 0,
    cDt: 0,
    cKey: 0,
    cShift: false,
    cAim: 0,
    cAimMs: 0,
    cCharge: 0,
    cLunge: false,
    lastGrade: "",
    lastGradeTick: -999,
    lastMs: 0,
    serveWarned: false,
  };
}

export function newMatch(cfg: MatchConfig): MatchState {
  const s: MatchState = {
    cfg,
    cond: { surface: cfg.surface, rainAffects: cfg.weather === "rain" && cfg.mode !== "ranked" },
    tick: 0,
    rng: { s: cfg.seed | 0 },
    phase: "serve",
    phaseTick: 0,
    score: newScore(cfg.format, cfg.firstServer),
    players: [newPlayer(-1, cfg.players[0].lefty), newPlayer(1, cfg.players[1].lefty)],
    ball: { x: 0, y: 0, z: 1, vx: 0, vy: 0, vz: 0, spin: 0, side: 0, bounces: 0, netTouch: false, stopped: true },
    ballVersion: 0,
    hitTick: 0,
    ballTick: 0,
    hitBall: { x: 0, y: 0, z: 1, vx: 0, vy: 0, vz: 0, spin: 0, side: 0, bounces: 0, netTouch: false, stopped: true },
    lastHitter: -1,
    rally: 0,
    serveNum: 1,
    tossing: false,
    tossTick: 0,
    serveKind: "kick",
    serveClock: 0,
    lastPace: 0,
    lastLunge: false,
    receiverTouched: false,
    pending: null,
    pointWinner: -1,
    stats: [emptyStats(), emptyStats()],
    events: [],
    lastServeKmh: 0,
    marks: [],
    closeCall: null,
    drill: cfg.drill ? newDrillState() : null,
  };
  if (cfg.drill) s.score.server = 0; // you serve in serve practice
  setupPoint(s);
  if (cfg.drill) drillSetup(s);
  return s;
}

// ——— frames ———
// A player's frame: X to their right, D away from them. Court x = −side·X, y = −side·D.
export function toCourtX(side: number, X: number): number {
  return -side * X;
}
export function toCourtY(side: number, D: number): number {
  return -side * D;
}

export function stats(p: number, s: MatchState): Stats {
  return s.cfg.players[p].stats ?? ARCHETYPES[s.cfg.players[p].archetype].stats;
}

export function serverIdx(s: MatchState): number {
  return s.score.server;
}

function setupPoint(s: MatchState): void {
  const srv = s.score.server;
  const rcv = 1 - srv;
  const deuce = deuceSide(s.score);
  const ps = s.players[srv];
  const pr = s.players[rcv];
  ps.x = toCourtX(ps.side, deuce ? 0.8 : -0.8);
  ps.y = ps.side * (COURT_HALF_L + 0.3);
  pr.x = toCourtX(pr.side, deuce ? 2.3 : -2.3);
  pr.y = pr.side * (COURT_HALF_L + 0.9);
  for (const p of s.players) {
    p.vx = 0;
    p.vy = 0;
    p.charging = 0;
    p.swing = 0;
    p.recoverUntil = 0;
  }
  s.phase = "serve";
  s.phaseTick = s.tick;
  s.serveClock = s.tick;
  s.tossing = false;
  s.lastHitter = -1;
  s.rally = 0;
  s.receiverTouched = false;
  s.pointWinner = -1;
  s.closeCall = null;
  resetTossBall(s);
}

function resetTossBall(s: MatchState): void {
  const p = s.players[s.score.server];
  s.ball = {
    x: p.x + toCourtX(p.side, 0.3 * p.hand),
    y: p.y,
    z: TOSS_Z0,
    vx: 0,
    vy: 0,
    vz: 0,
    spin: 0,
    side: 0,
    bounces: 0,
    netTouch: false,
    stopped: true,
  };
}

// ——— timing ———
// Release time in sim ms. The client sets r so this equals the sim time it was showing
// when the key went up (it renders one tick behind), which is what the player judged.
export function releaseTime(tick: number, r: number): number {
  return (tick - 1) * TICK_MS + clamp(r, -34, 17);
}

export interface Contact {
  tc: number; // ideal contact time, sim ms
  x: number;
  y: number;
  z: number;
  bounced: boolean;
  lateral: number; // in the player's frame, + = their right
  lunge: boolean;
}

interface Path {
  x: Float64Array;
  y: Float64Array;
  z: Float64Array;
  n: Uint8Array;
  len: number;
  start: number;
  version: number;
}
const pathCache = new WeakMap<MatchState, Path>();
// The ball's flight since the last hit at tick resolution: index k is the state at the end
// of tick start + k. Built from hitBall, so it never depends on when it was first asked
// for. Derived data: cached per state object, never hashed.
export function ballPath(s: MatchState): Path {
  const start = s.hitTick - 1;
  const hit = pathCache.get(s);
  if (hit && hit.start === start && hit.version === s.ballVersion) return hit;
  const len = 300;
  const b = cloneBall(s.hitBall);
  const p: Path = { y: new Float64Array(len), x: new Float64Array(len), z: new Float64Array(len), n: new Uint8Array(len), len, start, version: s.ballVersion };
  p.x[0] = b.x;
  p.y[0] = b.y;
  p.z[0] = b.z;
  p.n[0] = b.bounces;
  for (let i = 1; i < len; i++) {
    stepBall(b, s.cond, null);
    p.x[i] = b.x;
    p.y[i] = b.y;
    p.z[i] = b.z;
    p.n[i] = b.bounces;
  }
  pathCache.set(s, p);
  return p;
}

export function pathAt(s: MatchState, tMs: number): { x: number; y: number; z: number; n: number } {
  const p = ballPath(s);
  const ft = tMs / TICK_MS - p.start;
  const k = clamp(Math.floor(ft), 0, p.len - 2);
  const f = clamp(ft - k, 0, 1);
  return { x: lerp(p.x[k], p.x[k + 1], f), y: lerp(p.y[k], p.y[k + 1], f), z: lerp(p.z[k], p.z[k + 1], f), n: f > 0 ? p.n[k + 1] : p.n[k] };
}

// The ideal contact for player i at a position (default: where they stand): when the
// ball crosses the plane just in front of them, after at most one bounce on their side.
// Scans from up to 200 ms in the past so a late release still finds the crossing.
export function contactFor(s: MatchState, i: number, px?: number, py?: number): Contact | null {
  if (s.phase !== "rally" || s.lastHitter !== 1 - i) return null;
  const p = s.players[i];
  const x0 = px ?? p.x;
  const y0 = py ?? p.y;
  const path = ballPath(s);
  const plane = y0 - p.side * CONTACT_AHEAD;
  const isServe = s.rally === 1;
  const k0 = Math.max(0, s.ballTick - path.start - 12);
  for (let k = k0; k < path.len - 1; k++) {
    if (path.n[k] >= 2) return null;
    const a = (path.y[k] - plane) * p.side;
    const b = (path.y[k + 1] - plane) * p.side;
    if (a < 0 && b >= 0) {
      const n = path.n[k + 1];
      if (n >= 2) return null;
      if (isServe && n < 1) return null; // a serve must bounce
      if (path.y[k + 1] * p.side <= 0) return null; // still on the hitter's side
      const f = -a / (b - a);
      const z = lerp(path.z[k], path.z[k + 1], f);
      const x = lerp(path.x[k], path.x[k + 1], f);
      if (z > MAX_CONTACT_Z || z < 0.06) return null;
      const lateral = toCourtX(p.side, x - x0); // court→frame is the same flip
      const al = lateral < 0 ? -lateral : lateral;
      if (al > LUNGE_REACH) return null;
      return { tc: (path.start + k + f) * TICK_MS, x, y: plane, z, bounced: n >= 1, lateral, lunge: al > REACH };
    }
  }
  return null;
}

// Landing scatter σ in metres (PRD Aim: grows with pace, power, low stamina, poor timing
// and lunges; shrinks with Perfect timing and the Touch stat).
export function scatterSigma(paceN: number, power: boolean, tired: boolean, lunge: boolean, grade: Grade, touch: number, shot: ShotType): number {
  let sigma = SCATTER_M * (1 + 0.9 * paceN + (power ? 0.6 : 0) + (tired ? 0.6 : 0) + (lunge ? 0.8 : 0));
  sigma *= grade === "perfect" ? 0.4 : grade === "good" ? 1 : 1.5;
  sigma *= 1.25 - touch / 40;
  if (shot === "drop" || shot === "volley") sigma *= 0.8;
  return sigma;
}

export function gradeFor(dtMs: number, perfect: number, widen: number): Grade {
  const a = dtMs < 0 ? -dtMs : dtMs;
  if (a <= perfect * widen) return "perfect";
  if (a <= GOOD_MS * widen) return "good";
  if (a <= EARLY_LATE_MS * widen) return dtMs < 0 ? "early" : "late";
  return "miss";
}

// ——— the step ———
export function step(s: MatchState, inputs: [Input, Input]): void {
  s.tick++;
  s.events.length = 0;
  for (let i = 0; i < 2; i++) handleInput(s, i, inputs[i]);
  if (s.drill && s.phase === "dead" && s.pointWinner === -4 && s.tick >= s.drill.nextFeed) drillFeed(s);
  if (s.phase === "serve") servePhase(s);
  if (s.tossing) {
    const t = (s.tick - s.tossTick) / TICK_HZ;
    s.ball.z = TOSS_Z0 + TOSS_VZ * t - 0.5 * GRAVITY * t * t;
    if (s.ball.z < TOSS_CATCH_Z && t > TOSS_VZ / GRAVITY) {
      // Let it drop: the server catches the toss, no fault (the clock keeps running).
      s.tossing = false;
      s.players[s.score.server].charging = 0;
      resetTossBall(s);
      s.events.push({ t: "caught", p: s.score.server });
    }
  }
  // Hits resolve before the ball steps, so a launch is always the state at the end of the
  // previous tick and the path index lines up on every machine.
  if (s.phase === "rally") {
    for (let i = 0; i < 2; i++) {
      const p = s.players[i];
      if (p.swing === 1 && s.tick * TICK_MS >= p.cTc) resolveHit(s, i);
      else if (p.charging && p.swing === 0) {
        const c = contactFor(s, i);
        if (c && s.tick * TICK_MS >= c.tc + AUTO_RELEASE_LATE_MS) {
          // PRD: holding too long auto-releases 100 ms late and counts as Late.
          release(s, i, c.tc + AUTO_RELEASE_LATE_MS, c);
        }
      }
    }
  }
  if (!s.tossing && (s.phase === "rally" || s.phase === "dead")) {
    const evs: BallEvent[] = [];
    stepBall(s.ball, s.cond, evs);
    s.ballTick = s.tick;
    if (s.phase === "rally") for (const e of evs) ballEvent(s, e);
  }
  for (const p of s.players) if (p.swing === 2 && s.tick >= p.recoverUntil) p.swing = 0;
  flow(s);
  if (s.drill && !s.cfg.drill!.stamina) for (const p of s.players) p.stamina = STAMINA_MAX;
}

function handleInput(s: MatchState, i: number, inp: Input): void {
  const p = s.players[i];
  const b = inp.b;
  const pressed = b & ~p.prev;
  const dir = b & 15;
  if (dir !== p.dir) {
    p.dir = dir;
    p.dirSince = s.tick;
  }
  // Double-tap dash: a short tap of a direction, then the same direction again soon after.
  // Letting go and re-pressing while running is not a tap, so it never dashes.
  const released = p.prev & ~dir & 15;
  if (released & p.pressDir && s.tick - p.pressTick <= DASH_TAP_TICKS) {
    p.tapDir = released & p.pressDir;
    p.tapTick = s.tick;
  }
  const tapped = dir & ~p.prev & 15;
  if (tapped) {
    if (
      tapped & p.tapDir &&
      s.tick - p.tapTick <= DASH_GAP_TICKS &&
      s.phase === "rally" &&
      // Not while winding up or swinging: the direction held then is aim, and a tap to aim
      // must never spend stamina on a dash.
      !p.charging &&
      p.swing === 0 &&
      s.tick >= p.dashUntil &&
      p.stamina >= DASH_STAMINA
    ) {
      p.dashUntil = s.tick + DASH_TICKS;
      p.stamina -= DASH_STAMINA;
      p.tapDir = 0;
      s.events.push({ t: "dash", p: i });
    }
    p.pressDir = tapped;
    p.pressTick = s.tick;
  }
  const isServer = s.score.server === i;
  // Power is a latch, not only a chord. The PRD's busiest default chord (W + D + Shift + J)
  // is four keys, which many laptop keyboards drop, while its risk table asks to keep the
  // default map within three. Tapping Shift any time before the release arms the next shot
  // (tap again to disarm), so a diagonal power shot needs at most W + D + J held at once.
  // Holding Shift through the shot still works for keyboards that cope.
  if (pressed & IN.SHIFT && s.phase !== "over") {
    if (p.charging) p.chargeShift = true;
    else p.powerArmed = !p.powerArmed;
  }
  // Shot key press → start charging (or toss).
  if (!p.charging && p.swing === 0 && pressed & SHOT_KEYS) {
    const key = pressed & IN.J ? IN.J : pressed & IN.K ? IN.K : pressed & IN.L ? IN.L : IN.I;
    if (s.phase === "serve" && isServer && !s.tossing) {
      if (key === IN.J || key === IN.K) {
        s.tossing = true;
        s.tossTick = s.tick;
        const power = p.powerArmed || (b & IN.SHIFT) !== 0;
        s.serveKind = key === IN.K ? "slice" : power ? "flat" : "kick";
        p.charging = key;
        p.chargeStart = s.tick;
        p.chargeShift = power;
        p.powerArmed = false;
        s.events.push({ t: "toss", p: i, kind: s.serveKind });
      }
    } else if (s.phase === "rally" || (s.phase === "serve" && !isServer && s.tossing)) {
      p.charging = key;
      p.chargeStart = s.tick;
      p.chargeShift = p.powerArmed || (b & IN.SHIFT) !== 0;
      p.powerArmed = false;
    }
  }
  // Release.
  if (p.charging && !(b & p.charging)) {
    const tr = releaseTime(s.tick, inp.r);
    if (s.phase === "serve" && isServer && s.tossing) serveRelease(s, i, tr, b);
    else if (s.phase === "rally" && p.swing === 0) release(s, i, tr, contactFor(s, i), b);
    else p.charging = 0;
  }
  if (p.charging) p.chargeShift = p.chargeShift || (b & IN.SHIFT) !== 0;
  p.prev = b;
  move(s, i, dir);
}

function move(s: MatchState, i: number, dir: number): void {
  const p = s.players[i];
  const st = stats(i, s);
  let mx = (dir & IN.RIGHT ? 1 : 0) - (dir & IN.LEFT ? 1 : 0);
  let my = (dir & IN.UP ? 1 : 0) - (dir & IN.DOWN ? 1 : 0);
  const isServer = s.score.server === i;
  let locked = p.swing === 1;
  if (s.phase === "serve" && isServer) {
    if (s.tossing) locked = true;
    my = 0; // PRD: before the toss, A and D slide along the baseline
  }
  if (s.phase === "over") locked = true;
  if (mx !== 0 && my !== 0) {
    mx *= 0.7071067811865476;
    my *= 0.7071067811865476;
  }
  let speed = (4.4 + (st.speed - 14) * 0.1) * RUN_SPEED;
  if (p.charging && !(s.phase === "serve")) speed *= CHARGE_MOVE;
  if (p.stamina < STAMINA_TIRED) speed *= TIRED_SPEED;
  if (s.phase === "dead" || s.phase === "changeover") speed *= 0.6;
  else if (s.tick < p.dashUntil) speed *= DASH_SPEED;
  const tx = locked ? 0 : toCourtX(p.side, mx) * speed;
  const ty = locked ? 0 : toCourtY(p.side, my) * speed;
  const dvx = tx - p.vx;
  const dvy = ty - p.vy;
  const dv = fsqrt(dvx * dvx + dvy * dvy);
  const turning = tx * p.vx + ty * p.vy < 0 || tx * tx + ty * ty < p.vx * p.vx + p.vy * p.vy;
  const acc = (turning ? SURFACE[s.cfg.surface].slideAccel : 40) / TICK_HZ;
  if (dv <= acc) {
    p.vx = tx;
    p.vy = ty;
  } else {
    p.vx += (dvx / dv) * acc;
    p.vy += (dvy / dv) * acc;
  }
  const ox = p.x;
  const oy = p.y;
  p.x = clamp(p.x + p.vx / TICK_HZ, -7.5, 7.5);
  let d = p.side * (p.y + p.vy / TICK_HZ);
  d = clamp(d, 0.5, 17);
  p.y = p.side * d;
  if (s.phase === "serve" && isServer && !s.tossing) {
    const deuce = deuceSide(s.score);
    const X = clamp(toCourtX(p.side, p.x), deuce ? 0.15 : -3.6, deuce ? 3.6 : -0.15);
    p.x = toCourtX(p.side, X);
    resetTossBall(s);
  }
  const ddx = p.x - ox;
  const ddy = p.y - oy;
  if (s.phase === "rally") p.stamina = clamp(p.stamina - fsqrt(ddx * ddx + ddy * ddy) * STAMINA_PER_M, 0, STAMINA_MAX);
}

function chargeOf(s: MatchState, p: Player): number {
  const full = (p.stamina < STAMINA_TIRED ? CHARGE_S_TIRED : CHARGE_S) * TICK_HZ;
  return clamp((s.tick - p.chargeStart) / full, 0, 1);
}

export function chargeFraction(s: MatchState, i: number): number {
  const p = s.players[i];
  return p.charging ? chargeOf(s, p) : 0;
}

function release(s: MatchState, i: number, tr: number, c: Contact | null, b = -1): void {
  const p = s.players[i];
  const key = p.charging;
  const charge = chargeOf(s, p);
  p.charging = 0;
  p.swingTick = s.tick;
  s.events.push({ t: "swing", p: i, key });
  if (!c) {
    p.swing = 2;
    p.recoverUntil = s.tick + Math.round((SWING_RECOVER_MS / 1000) * TICK_HZ);
    return;
  }
  const dt = tr - c.tc;
  if (dt < -AIR_SWING_MS || dt > EARLY_LATE_MS * K_RETURN_WIDEN) {
    p.swing = 2;
    p.recoverUntil = s.tick + Math.round((SWING_RECOVER_MS / 1000) * TICK_HZ);
    s.events.push({ t: "whiff", p: i });
    return;
  }
  p.swing = 1;
  p.cTc = c.tc;
  p.cDt = dt;
  p.cKey = key;
  p.cShift = p.chargeShift || (b >= 0 && (b & IN.SHIFT) !== 0);
  p.cAim = p.dir;
  p.cAimMs = (s.tick - p.dirSince) * TICK_MS;
  p.cCharge = charge;
  p.cLunge = c.lunge;
  if (dt >= 0 || s.tick * TICK_MS >= c.tc) resolveHit(s, i);
}

function resolveHit(s: MatchState, i: number): void {
  const p = s.players[i];
  p.swing = 2;
  p.recoverUntil = s.tick + Math.round((SWING_RECOVER_MS / 1000) * TICK_HZ);
  // Contact happens where the ball was at the later of the ideal time and the release
  // (early swings wait for the ball; late ones meet it just past the plane).
  const tHit = p.cDt > 0 ? p.cTc + p.cDt : p.cTc;
  const at = pathAt(s, tHit);
  const ball = s.ball;
  if (at.n >= 2 || ball.bounces >= 2 || at.y * p.side <= 0 || (s.rally === 1 && at.n < 1)) {
    s.events.push({ t: "whiff", p: i });
    return;
  }
  ball.x = at.x;
  ball.y = at.y;
  ball.z = at.z;
  ball.bounces = at.n;
  const st = stats(i, s);
  const lateral = toCourtX(p.side, ball.x - p.x);
  const lunge = p.cLunge;
  const volley = at.n === 0;
  const insideService = p.side * p.y < SERVICE_LINE + 0.5;
  const returnOfServe = s.rally === 1;
  const key = p.cKey;
  let shot: ShotType;
  if (key === IN.J) shot = volley && ball.z > SMASH_Z ? "smash" : volley && insideService ? "volley" : p.cShift ? "flat" : "topspin";
  else if (key === IN.K) shot = volley && insideService ? "volley" : "slice";
  else if (key === IN.L) shot = "lob";
  else shot = "drop";
  const kSlice = key === IN.K;
  const widen = returnOfServe && kSlice ? K_RETURN_WIDEN : 1;
  const perfectWin = volley && insideService ? VOLLEY_PERFECT_MS : PERFECT_MS;
  let grade = gradeFor(p.cDt, perfectWin, widen);
  if (lunge && grade === "perfect") grade = "good"; // PRD: lunges cap at Good
  const power = p.cShift && shot !== "volley";
  // Pace
  const def = SHOT[shot as Exclude<ShotType, "serve">];
  const charge = shot === "volley" ? 0.5 : p.cCharge;
  let pace = lerp(def.pace0, def.pace1, charge) * (0.9 + (st.power - 14) / 80);
  if (power && shot !== "flat" && shot !== "smash") pace *= 1.18;
  if (grade === "perfect") pace *= PERFECT_PACE;
  if (lunge) pace *= LUNGE_PACE;
  if (grade === "miss") pace *= 0.55;
  if (kSlice && volley && insideService) pace *= 0.82;
  let spin = def.spin * (0.8 + (st.spin - 14) / 40);
  if (kSlice && shot === "volley") spin = -0.55;
  if (power) spin *= 0.5;
  // Aim (in the hitter's frame: X right, D depth past the net)
  const aimF = clamp(p.cAimMs / AIM_LINE_MS, 0, 1);
  const L = (p.cAim & IN.LEFT) !== 0;
  const R = (p.cAim & IN.RIGHT) !== 0;
  const U = (p.cAim & IN.UP) !== 0;
  const Dn = (p.cAim & IN.DOWN) !== 0;
  let X = 0;
  let D = 9.0;
  const wide = 2.2 + 1.35 * aimF;
  if (L) X = -wide;
  if (R) X = wide;
  if (U) D = 9.9 + 1.0 * aimF;
  if (Dn) {
    D = 6.4 - 0.9 * aimF;
    X *= 1.1;
  }
  if (shot === "drop") D = Dn ? 2.4 : 3.0;
  if (shot === "lob") D = U ? 10.4 : 9.6;
  if (shot === "smash") D = Math.max(D, 7.5);
  // Timing drift (PRD: early pulls crosscourt, late pushes the other way; grows with pace)
  const paceN = clamp((pace - 10) / 25, 0, 1);
  const contactSide = lateral >= 0 ? 1 : -1;
  if (grade === "early" || grade === "late") {
    const a = (p.cDt < 0 ? -p.cDt : p.cDt) / widen;
    const drift = 0.5 + ((a - GOOD_MS) / (EARLY_LATE_MS - GOOD_MS)) * (0.9 + 1.7 * paceN);
    X += (grade === "early" ? -contactSide : contactSide) * drift;
  } else if (grade === "good") {
    const a = (p.cDt < 0 ? -p.cDt : p.cDt) / widen;
    X += (p.cDt < 0 ? -contactSide : contactSide) * 0.3 * ((a - PERFECT_MS) / (GOOD_MS - PERFECT_MS));
  }
  // Scatter (PRD: grows with pace, power, low stamina, poor timing, lunges; shrinks with Perfect and Touch)
  const sigma = scatterSigma(paceN, power, p.stamina < STAMINA_TIRED, lunge, grade, st.touch, shot);
  X += rngGauss(s.rng) * sigma;
  D += rngGauss(s.rng) * sigma * 1.3;
  if (grade === "miss") {
    // Frame shot: usually into the net or well out.
    const r = rngNext(s.rng);
    if (r < 0.45) D = -2 - r * 2;
    else if (r < 0.8) D = 13 + r * 4;
    else X = (rngNext(s.rng) < 0.5 ? -1 : 1) * (5 + r * 2);
  }
  const partner = s.drill !== null && i === 1;
  if (partner && grade !== "miss") {
    // The practice partner sends every ball to your chosen side and depth, at the chosen
    // pace, with a third of the usual scatter: it rallies with you, never for winners.
    const t = drillTarget(s);
    X = -t.tx * p.side + rngGauss(s.rng) * sigma * 0.35;
    D = -t.ty * p.side + rngGauss(s.rng) * sigma * 0.45;
    pace *= DRILL_PACE[s.cfg.drill!.pace].scale;
  }
  const tx = toCourtX(p.side, X);
  const ty = toCourtY(p.side, D);
  const launch = solveLaunch(ball.x, ball.y, Math.max(ball.z, 0.15), tx, ty, pace, spin, 0, def.clearance, s.cond, true);
  ball.vx = launch.vx;
  ball.vy = launch.vy;
  // Height error: the same scatter applied to the launch angle, which is what puts
  // low-margin shots (flat, power, drops) into the net and floats tired ones long.
  ball.vz = launch.vz + rngGauss(s.rng) * sigma * LAUNCH_SCATTER * (partner ? 0.35 : 1);
  ball.spin = launch.spin;
  ball.side = 0;
  ball.bounces = 0;
  ball.netTouch = false;
  ball.stopped = false;
  s.ballVersion++;
  s.hitTick = s.tick;
  s.ballTick = s.tick - 1;
  s.hitBall = cloneBall(ball);
  s.lastHitter = i;
  s.rally++;
  s.lastPace = launch.pace;
  s.lastLunge = lunge;
  if (i !== s.score.server) s.receiverTouched = true;
  if (power) p.stamina = clamp(p.stamina - STAMINA_POWER, 0, STAMINA_MAX);
  if (lunge) p.stamina = clamp(p.stamina - STAMINA_LUNGE, 0, STAMINA_MAX);
  const ss = s.stats[i];
  ss.shots++;
  ss.grades[grade]++;
  if (lunge) ss.lunges++;
  p.lastGrade = grade;
  p.lastGradeTick = s.tick;
  p.lastMs = Math.round(p.cDt);
  if (s.drill && i === 0) {
    s.drill.grades[grade]++;
    s.drill.shots[shot] = (s.drill.shots[shot] ?? 0) + 1;
  }
  if (partner) s.drill!.feeds++;
  const kmh = Math.round(fsqrt(launch.vx * launch.vx + launch.vy * launch.vy + launch.vz * launch.vz) * 3.6);
  // Forehand when the ball is on the hitting hand's side; a left-hander mirrors it.
  const fh = lateral * p.hand >= 0;
  s.events.push({ t: "hit", p: i, shot, grade, ms: Math.round(p.cDt), kmh, lunge, tx, ty, power, fh });
}

// ——— serving ———
function servePhase(s: MatchState): void {
  if (s.tossing || s.drill) return;
  const i = s.score.server;
  if (s.tick - s.serveClock > SERVE_CLOCK_S * TICK_HZ) {
    const p = s.players[i];
    if (!p.serveWarned) {
      p.serveWarned = true;
      s.serveClock = s.tick;
      s.events.push({ t: "clockWarning", p: i });
    } else {
      // PRD: after the first warning, an overrun is a fault.
      fault(s, "serve clock");
    }
  }
}

export function tossApexMs(): number {
  return (TOSS_VZ / GRAVITY) * 1000;
}

function serveRelease(s: MatchState, i: number, tr: number, b: number): void {
  const p = s.players[i];
  const st = stats(i, s);
  p.charging = 0;
  s.tossing = false;
  p.swingTick = s.tick;
  s.events.push({ t: "swing", p: i, key: IN.J });
  const kind = s.serveKind;
  const dt = tr - s.tossTick * TICK_MS - tossApexMs();
  const band = SERVE_PERFECT_MS * (s.serveNum === 2 && kind === "kick" ? SERVE_KICK_2ND_WIDEN : 1);
  const a = dt < 0 ? -dt : dt;
  const grade: Grade = a <= band ? "perfect" : a <= band * 2 ? "good" : dt < 0 ? "early" : "late";
  const def = SERVE[kind];
  let pace = def.speed * (0.85 + (0.15 * (st.serve - 14)) / 16);
  let sigma = 0.18;
  let longBias = 0;
  if (dt < -band) pace *= 1 - Math.min(0.35, (-dt - band) / 500); // early loses pace
  if (dt > band) {
    // falling: fault chance rises
    sigma += (dt - band) / 260;
    longBias = (dt - band) / 450;
  }
  if (grade !== "perfect") sigma += 0.1;
  sigma *= 1.2 - st.touch / 60;
  if (kind === "flat") sigma *= 1.25;
  // Aim: A left target, D right target, nothing = body (PRD)
  const deuce = deuceSide(s.score);
  const lo = deuce ? -COURT_HALF_W : 0;
  const hi = deuce ? 0 : COURT_HALF_W;
  const dir = b & 15;
  const aimF = clamp(((s.tick - p.dirSince) * TICK_MS) / AIM_LINE_MS, 0, 1);
  let X: number;
  let D = 5.2 + 0.5 * aimF;
  if (dir & IN.LEFT) X = lo + 0.8 - 0.5 * aimF;
  else if (dir & IN.RIGHT) X = hi - 0.8 + 0.5 * aimF;
  else {
    const r = s.players[1 - i];
    X = clamp(toCourtX(p.side, r.x), lo + 0.5, hi - 0.5);
    D = 5.0;
  }
  const ball = s.ball;
  const clearance = kind === "flat" ? 0.12 : kind === "slice" ? 0.22 : 0.45;
  const side = def.side * p.hand * (kind === "kick" ? -1 : 1) * (p.side < 0 ? 1 : 1);
  if (!(dir & (IN.LEFT | IN.RIGHT))) {
    // A body serve should reach the body. Kick and slice curve sideways after the
    // bounce, so aim the bounce off by however far the nominal ball drifts by the time
    // it reaches the receiver's depth.
    const r = s.players[1 - i];
    const nominal = solveLaunch(ball.x, ball.y, ball.z, toCourtX(p.side, X), toCourtY(p.side, D), pace, def.spin, side, clearance, s.cond, true);
    const b = cloneBall(ball);
    b.vx = nominal.vx;
    b.vy = nominal.vy;
    b.vz = nominal.vz;
    b.spin = nominal.spin;
    b.side = side;
    b.bounces = 0;
    b.netTouch = false;
    b.stopped = false;
    for (let k = 0; k < 240; k++) {
      stepBall(b, s.cond, null);
      if ((b.y - r.y) * r.side >= 0) break;
    }
    X = clamp(X - (-p.side * b.x - X), lo + 0.3, hi - 0.3);
  }
  X += rngGauss(s.rng) * sigma;
  D += rngGauss(s.rng) * sigma * 1.2 + longBias;
  const tx = toCourtX(p.side, X);
  const ty = toCourtY(p.side, D);
  const launch = solveLaunch(ball.x, ball.y, ball.z, tx, ty, pace, def.spin, side, clearance, s.cond, true);
  ball.vx = launch.vx;
  ball.vy = launch.vy;
  ball.vz = launch.vz;
  ball.spin = launch.spin;
  ball.side = side;
  ball.bounces = 0;
  ball.netTouch = false;
  ball.stopped = false;
  s.ballVersion++;
  s.hitTick = s.tick;
  s.ballTick = s.tick - 1;
  s.hitBall = cloneBall(ball);
  s.lastHitter = i;
  s.rally = 1;
  s.phase = "rally";
  s.phaseTick = s.tick;
  s.lastPace = launch.pace;
  s.lastLunge = false;
  const kmh = Math.round(fsqrt(launch.vx * launch.vx + launch.vy * launch.vy + launch.vz * launch.vz) * 3.6);
  s.lastServeKmh = kmh;
  const ss = s.stats[i];
  if (kmh > ss.fastestServe) ss.fastestServe = kmh;
  if (s.serveNum === 1) ss.firstServes++;
  p.lastGrade = grade;
  p.lastGradeTick = s.tick;
  p.lastMs = Math.round(dt);
  if (s.drill) {
    s.drill.grades[grade]++;
    s.drill.shots.serve = (s.drill.shots.serve ?? 0) + 1;
  }
  s.events.push({ t: "serve", p: i, kind, kmh, grade, tx, ty });
}

function fault(s: MatchState, reason: string): void {
  const i = s.score.server;
  if (s.drill) {
    // Serve practice: a fault ends the run of serves in; serve again from the same side.
    s.events.push({ t: "fault", p: i, reason, double: false });
    drillEnd(s, reason);
    return;
  }
  const double = s.serveNum === 2;
  s.events.push({ t: "fault", p: i, reason, double });
  if (double) {
    s.stats[i].doubleFaults++;
    endPoint(s, 1 - i, "double fault");
  } else {
    s.serveNum = 2;
    s.phase = "dead";
    s.phaseTick = s.tick;
    s.pending = null;
    s.pointWinner = -2; // marker: replay the serve (second serve) after the dead ball
  }
}

// ——— ball events → rules ———
function ballEvent(s: MatchState, e: BallEvent): void {
  const hitter = s.lastHitter;
  const isServe = s.rally === 1;
  if (e.kind === "net") {
    s.events.push({ t: "net", cord: e.cord });
    if (!e.cord) {
      if (isServe) fault(s, "net");
      else endPoint(s, 1 - hitter, "net");
    }
    return;
  }
  // bounce
  const recv = 1 - hitter;
  const rp = s.players[recv];
  const onRecvSide = e.y * rp.side > 0;
  if (e.n === 1) {
    if (s.cfg.surface === "clay") {
      s.marks.push({ x: e.x, y: e.y, tick: s.tick });
      if (s.marks.length > 24) s.marks.shift();
    }
    let out: boolean;
    let dist: number;
    const ax = e.x < 0 ? -e.x : e.x;
    const ad = e.y * rp.side;
    if (isServe) {
      const deuce = deuceSide(s.score);
      // receiver's box: deuce = receiver's right = court x sign −rp.side
      const X = toCourtX(rp.side, e.x); // receiver frame
      const inSide = deuce ? X >= -0.033 : X <= 0.033;
      out = !onRecvSide || ad > SERVICE_LINE + 0.033 || ax > COURT_HALF_W + 0.033 || !inSide;
      dist = Math.min(Math.abs(ad - SERVICE_LINE), Math.abs(ax - COURT_HALF_W), Math.abs(X));
    } else {
      out = !onRecvSide || ad > COURT_HALF_L + 0.033 || ax > COURT_HALF_W + 0.033;
      dist = Math.min(Math.abs(ad - COURT_HALF_L), Math.abs(ax - COURT_HALF_W));
    }
    const close = onRecvSide && dist < CLOSE_CALL_M;
    s.events.push({ t: "bounce", x: e.x, y: e.y, n: 1, out, close });
    if (isServe) {
      if (s.ball.netTouch && !out) {
        s.events.push({ t: "let" });
        s.phase = "dead";
        s.phaseTick = s.tick;
        s.pointWinner = -3; // replay the same serve
        return;
      }
      if (out) {
        if (close) s.closeCall = { x: e.x, y: e.y };
        fault(s, close ? "out (close)" : "out");
        return;
      }
      if (s.serveNum === 1) s.stats[hitter].firstServesIn++;
      if (s.drill) {
        s.drill.count++;
        s.drill.box ^= 1;
        drillDead(s, DRILL_REFEED_S * 0.9);
      }
      return;
    }
    if (out) endPoint(s, recv, "out", close ? { x: e.x, y: e.y } : null);
    else if (s.drill && s.rally >= 3) {
      s.drill.count++;
      // The machine doesn't return: your ball landing in is the end of that ball.
      if (s.cfg.drill!.feeder === "machine") drillDead(s, 0.4);
    }
    return;
  }
  if (e.n === 2) {
    s.events.push({ t: "bounce", x: e.x, y: e.y, n: 2, out: false, close: false });
    endPoint(s, hitter, isServe ? "ace" : "winner");
  }
}

function endPoint(s: MatchState, w: number, reason: string, close: { x: number; y: number } | null = null): void {
  if (s.phase !== "rally" && s.phase !== "serve") return;
  if (s.drill) {
    drillEnd(s, reason);
    return;
  }
  const l = 1 - w;
  const st = s.stats;
  st[w].points++;
  if (reason === "ace") {
    if (!s.receiverTouched) st[w].aces++;
    else reason = "winner";
  }
  if (reason === "winner") st[w].winners++;
  if ((reason === "out" || reason === "net") && s.lastHitter === l) {
    if (!s.lastLunge && s.lastPace < 26 && s.rally > 1) st[l].unforced++;
  }
  const res = awardPoint(s.score, w);
  s.events.push({ t: "point", w, reason, rally: s.rally, res, close });
  s.pending = res;
  s.pointWinner = w;
  if (close) s.closeCall = close;
  s.serveNum = 1;
  s.phase = "dead";
  s.phaseTick = s.tick;
  for (const p of s.players) {
    p.charging = 0;
    if (p.swing === 1) p.swing = 0;
  }
  if (res.match) s.events.push({ t: "match", w });
}

function flow(s: MatchState): void {
  const el = (s.tick - s.phaseTick) / TICK_HZ;
  if (s.phase === "dead") {
    const marker = s.pointWinner;
    if (marker === -4) return; // rally practice: step() feeds again at drill.nextFeed
    if (marker === -2 || marker === -3) {
      // fault or let: short pause, then serve again from the same spot
      if (el >= 1.1 + (s.closeCall ? REPLAY_S : 0)) {
        s.closeCall = null;
        s.phase = "serve";
        s.phaseTick = s.tick;
        s.serveClock = s.tick;
        s.lastHitter = -1;
        s.rally = 0;
        resetTossBall(s);
        const srv = s.players[s.score.server];
        srv.charging = 0;
        srv.swing = 0;
      }
      return;
    }
    if (el < DEAD_BALL_S + CALL_S + (s.closeCall ? REPLAY_S : 0)) return;
    const res = s.pending;
    if (s.score.winner >= 0) {
      s.phase = "over";
      s.phaseTick = s.tick;
      return;
    }
    for (const p of s.players) p.stamina = res && res.game ? STAMINA_MAX : clamp(p.stamina + STAMINA_POINT, 0, STAMINA_MAX);
    if (res && res.changeover) {
      for (const p of s.players) p.side = -p.side;
      s.phase = "changeover";
      s.phaseTick = s.tick;
      s.events.push({ t: "changeover" });
      return;
    }
    setupPoint(s);
    return;
  }
  if (s.phase === "changeover") {
    const res = s.pending;
    if (el >= (res && res.set ? SET_BREAK_S : CHANGEOVER_S)) setupPoint(s);
  }
}

// ——— hashing ———
export function hashState(s: MatchState): string {
  const h = new Hasher();
  h.num(s.tick).num(s.rng.s).str(s.phase).num(s.phaseTick);
  const b = s.ball;
  h.num(b.x).num(b.y).num(b.z).num(b.vx).num(b.vy).num(b.vz).num(b.spin).num(b.side).num(b.bounces);
  h.num(b.netTouch ? 1 : 0).num(b.stopped ? 1 : 0);
  for (const p of s.players) {
    h.num(p.x).num(p.y).num(p.vx).num(p.vy).num(p.side).num(p.stamina).num(p.charging).num(p.swing).num(p.chargeStart).num(p.powerArmed ? 1 : 0).num(p.dashUntil);
  }
  const sc = s.score;
  h.num(sc.games[0]).num(sc.games[1]).num(sc.points[0]).num(sc.points[1]).num(sc.server).num(sc.setsWon[0]).num(sc.setsWon[1]);
  h.num(s.lastHitter).num(s.rally).num(s.serveNum).num(s.ballVersion).num(s.closeCall ? 1 : 0);
  if (s.drill) h.num(s.drill.count).num(s.drill.feeds).num(s.drill.nextFeed).num(s.drill.rallies).num(s.drill.box);
  return h.hex();
}

export function isLive(s: MatchState): boolean {
  return s.phase === "rally";
}

export function receiverIdx(s: MatchState): number {
  return 1 - s.score.server;
}

export { COURT_HALF_L, COURT_HALF_W, SERVICE_LINE };

// A ball launched from (x0,y0,z0) to land at (tx,ty) — used by tests, the tutorial feeder
// and the practice ball machine.
export function solveLaunchFor(s: MatchState, x0: number, y0: number, z0: number, tx: number, ty: number, pace: number, spin: number): Ball {
  const l = solveLaunch(x0, y0, z0, tx, ty, pace, spin, 0, 0.6, s.cond, true);
  return { x: x0, y: y0, z: z0, vx: l.vx, vy: l.vy, vz: l.vz, spin: l.spin, side: 0, bounces: 0, netTouch: false, stopped: false };
}

// ——— rally practice ———
// Where the feeder sends the next ball: your forehand or backhand side (by your hand),
// at the chosen depth on your half. Mixed alternates ball by ball.
export function drillTarget(s: MatchState): { tx: number; ty: number } {
  const cfg = s.cfg.drill!;
  const you = s.players[0];
  const side = cfg.side === "fh" ? 1 : cfg.side === "bh" ? -1 : s.drill!.feeds & 1 ? -1 : 1;
  let X = side * you.hand * 1.7;
  let D = DRILL_DEPTH[cfg.depth];
  if (cfg.focus === "volley") {
    // Aimed to land deep, so it passes you at the net at chest height.
    X = side * you.hand * 0.9;
    D = 10.6;
  }
  return { tx: toCourtX(you.side, X), ty: you.side * D };
}

function drillSetup(s: MatchState): void {
  const cfg = s.cfg.drill!;
  const d = s.drill!;
  if (cfg.focus === "serve") return; // setupPoint already put you on the deuce side to serve
  const you = s.players[0];
  const f = s.players[1];
  you.x = 0;
  you.y = you.side * (cfg.focus === "volley" ? DRILL_VOLLEY_D : COURT_HALF_L + 0.6);
  f.x = 0;
  f.y = f.side * (cfg.feeder === "partner" && cfg.focus === "lob" ? DRILL_NET_D : COURT_HALF_L + 0.5);
  s.ball = { x: f.x, y: f.y - f.side * 0.4, z: 1, vx: 0, vy: 0, vz: 0, spin: 0, side: 0, bounces: 0, netTouch: false, stopped: true };
  s.phase = "dead";
  s.phaseTick = s.tick;
  s.pointWinner = -4;
  d.nextFeed = s.tick + Math.round(DRILL_FIRST_S * TICK_HZ);
}

// The ball is finished with (missed, or the machine's ball came back in): feed again later.
function drillDead(s: MatchState, delayS: number): void {
  const d = s.drill!;
  const cfg = s.cfg.drill!;
  s.phase = "dead";
  s.phaseTick = s.tick;
  s.pointWinner = -4;
  s.pending = null;
  s.serveNum = 1;
  for (const p of s.players) {
    p.charging = 0;
    if (p.swing === 1) p.swing = 0;
  }
  let at = s.tick + Math.round(delayS * TICK_HZ);
  if (cfg.feeder === "machine" && cfg.focus !== "serve") at = Math.max(at, d.lastFeed + Math.round(DRILL_PACE[cfg.pace].rhythm * TICK_HZ));
  d.nextFeed = at;
}

function drillEnd(s: MatchState, reason: string): void {
  const d = s.drill!;
  const n = d.count;
  d.last = n;
  d.rallies++;
  d.sum += n;
  const best = n > d.best;
  if (best) d.best = n;
  d.ended = reason;
  d.count = 0;
  s.events.push({ t: "rallyEnd", count: n, reason, by: s.lastHitter, best });
  if (s.cfg.drill!.stamina) for (const p of s.players) p.stamina = clamp(p.stamina + STAMINA_POINT, 0, STAMINA_MAX);
  drillDead(s, DRILL_REFEED_S);
}

function drillFeed(s: MatchState): void {
  const cfg = s.cfg.drill!;
  const d = s.drill!;
  if (cfg.focus === "serve") {
    s.score.points[0] = 0;
    s.score.points[1] = d.box; // deuceSide reads the parity of the points played
    setupPoint(s);
    return;
  }
  const f = s.players[1];
  if (cfg.feeder === "machine") {
    f.x = 0;
    f.y = f.side * (COURT_HALF_L + 0.5);
    f.vx = f.vy = 0;
  }
  const t = drillTarget(s);
  const spin = cfg.focus === "slice" ? -0.5 : cfg.focus === "volley" ? 0.1 : 0.45;
  const clearance = cfg.focus === "volley" ? 0.45 : cfg.focus === "slice" ? 0.4 : 0.8;
  const x0 = f.x;
  const y0 = f.y - f.side * 0.4;
  const l = solveLaunch(x0, y0, 1.0, t.tx, t.ty, DRILL_PACE[cfg.pace].feed, spin, 0, clearance, s.cond, true);
  s.ball = { x: x0, y: y0, z: 1.0, vx: l.vx, vy: l.vy, vz: l.vz, spin: l.spin, side: 0, bounces: 0, netTouch: false, stopped: false };
  s.ballVersion++;
  s.hitTick = s.tick;
  s.ballTick = s.tick - 1;
  s.hitBall = cloneBall(s.ball);
  s.lastHitter = 1;
  s.rally = 2; // past the serve rules: the feed bounces like any rally ball
  s.phase = "rally";
  s.phaseTick = s.tick;
  s.closeCall = null;
  s.receiverTouched = false;
  s.lastPace = l.pace;
  s.lastLunge = false;
  d.feeds++;
  d.lastFeed = s.tick;
  s.events.push({ t: "feed", p: 1, kmh: Math.round(fsqrt(l.vx * l.vx + l.vy * l.vy + l.vz * l.vz) * 3.6) });
}
