// All tuning numbers live here. Values marked PRD are the PRD's "starting values for
// playtesting"; anything changed from the PRD says so and why (also in README "Tuning").

export const TICK_HZ = 60;
export const TICK_MS = 1000 / TICK_HZ;
export const SUBSTEPS = 2;
export const DT = 1 / TICK_HZ / SUBSTEPS;

// Court, metres. x across, y along (net at y = 0), z up.
export const COURT_HALF_W = 4.115; // singles sideline
export const COURT_HALF_L = 11.885; // baseline
export const SERVICE_LINE = 6.4;
export const NET_H_CENTRE = 0.914;
export const NET_H_POST = 1.07;
export const NET_HALF_SPAN = 5.03;
export const BALL_R = 0.033;
export const CLOSE_CALL_M = 0.05; // within 5 cm of a line → 2 s pixel replay

// Ball physics (arcade-leaning: drag is ~60% of a real ball so rallies keep pace).
export const GRAVITY = 9.81;
export const DRAG_K = 0.012;
export const MAGNUS_K = 0.16; // vertical accel per (spin × m/s)
export const SIDE_K = 0.05; // lateral curve per (side × m/s)

export type Surface = "clay" | "hard" | "grass";
export const SURFACES: Surface[] = ["clay", "hard", "grass"];

// PRD table "Ball physics and surfaces": speed kept after bounce, bounce height.
export const SURFACE: Record<Surface, { keep: number; restitution: number; slideAccel: number; sliceSkid: number }> = {
  clay: { keep: 0.8, restitution: 0.8, slideAccel: 16, sliceSkid: 0 }, // PRD 80%, high
  hard: { keep: 0.88, restitution: 0.72, slideAccel: 34, sliceSkid: 0 }, // PRD 88%, medium
  grass: { keep: 0.94, restitution: 0.62, slideAccel: 30, sliceSkid: 0.03 }, // PRD 94%, low; slice skids further
};
// PRD: rain in casual = "slightly lower, skiddier bounce". Ranked: cosmetic only.
export const RAIN_RESTITUTION = -0.06;
export const RAIN_KEEP = 0.02;

// Timing grades (PRD "Release vs ideal contact"), ms.
export const PERFECT_MS = 30;
export const GOOD_MS = 70;
export const EARLY_LATE_MS = 150;
export const VOLLEY_PERFECT_MS = 50; // PRD: volleys widen Perfect to 50 ms
export const K_RETURN_WIDEN = 1.2; // PRD: K returns 20% wider window than J
export const AUTO_RELEASE_LATE_MS = 100; // PRD: holding too long auto-releases 100 ms late
export const AIR_SWING_MS = 400; // released earlier than this before contact = swing at air, not a frame shot
export const CHARGE_S = 0.6; // PRD: meter fills in 0.6 s
export const CHARGE_S_TIRED = 0.75; // PRD "slower charge" under 30 stamina (value is ours)
export const CHARGE_MOVE = 0.7; // PRD: run at 70% while charging
export const PERFECT_PACE = 1.1; // PRD: full pace +10%
export const LUNGE_PACE = 0.7; // PRD: lunges cut pace 30%
export const SWING_RECOVER_MS = 280;
export const AIM_LINE_MS = 300; // PRD: holding 300 ms or more pushes to the line
export const TARGET_FLASH_MS = 300; // PRD: target ring flashes 0.3 s
export const SCATTER_M = 0.56; // landing scatter σ (m) at Good timing, before multipliers
export const LAUNCH_SCATTER = 1.1; // vertical launch error, m/s per metre of scatter σ

// Reach (metres, lateral from the player's centre at the contact plane).
export const REACH = 1.25;
export const LUNGE_REACH = 2.05;
export const CONTACT_AHEAD = 0.35; // contact plane sits this far in front of the body
export const MAX_CONTACT_Z = 3.1;
export const SMASH_Z = 2.15;

// Stamina (PRD).
export const STAMINA_MAX = 100;
export const STAMINA_POWER = 6;
export const STAMINA_LUNGE = 4;
export const STAMINA_PER_M = 0.22; // "a little per metre"
export const STAMINA_POINT = 30;
export const STAMINA_TIRED = 30;
export const TIRED_SPEED = 0.9;
// Base run speed scale (ours). Brandon, after trying the dash: the base run should be faster.
// Every archetype's speed is scaled by this, so the spread between them is kept.
export const RUN_SPEED = 1.1;

// Dash (ours, not in the PRD): double-tap a direction for a short burst. Brandon asked for a
// sprint; a held sprint key would make the busiest chord four keys (W + D + Space + J), past
// the PRD's three-key rule, so the burst comes from a double tap and adds no key to any chord.
export const DASH_TAP_MS = 150; // the first tap: pressed and let go within this
export const DASH_GAP_MS = 200; // the second press follows the first tap's release within this
export const DASH_MS = 400;
export const DASH_SPEED = 1.35;
export const DASH_STAMINA = 5; // between a lunge (4) and a power shot (6)

// Serving.
export const TOSS_VZ = 6.0; // apex ≈ 0.61 s after toss, 2.83 m
export const TOSS_Z0 = 1.0;
export const SERVE_PERFECT_MS = 55; // sweet band half-width at the apex (value is ours)
export const SERVE_KICK_2ND_WIDEN = 1.5; // PRD: 2nd-serve kick band 50% wider
export const SERVE_CLOCK_S = 15; // PRD
export const TOSS_CATCH_Z = 1.7; // a toss let fall below this is caught (no fault)

// Point flow timing (seconds). Tuned so match lengths land in the PRD's estimates; with the
// CPU's serve wait and the toss, a point ends about 1.65 s before the next serve is struck
// (the floor we keep is about 1.6 s). Stamina recovers per point, not per second, so these
// don't move the stamina rules.
export const DEAD_BALL_S = 0.3;
export const CALL_S = 0.45;
export const REPLAY_S = 2.0; // PRD: a close line call shows a 2 s replay before the next point
export const CHANGEOVER_S = 1.8; // the 180° island turn takes 1.5 s
export const SET_BREAK_S = 2.4;

// Archetypes: PRD table, 100 points across five stats.
export type ArchetypeId = "baseliner" | "serveVolley" | "counterpuncher" | "bigServer";
export interface Stats {
  serve: number;
  power: number;
  spin: number;
  speed: number;
  touch: number;
}
export const ARCHETYPES: Record<ArchetypeId, { name: string; stats: Stats; plays: string }> = {
  baseliner: { name: "Baseliner", stats: { serve: 18, power: 22, spin: 26, speed: 18, touch: 16 }, plays: "Heavy topspin, deep and safe" },
  serveVolley: { name: "Serve and volley", stats: { serve: 24, power: 16, spin: 14, speed: 20, touch: 26 }, plays: "Big first serve, finishes at the net" },
  counterpuncher: { name: "Counterpuncher", stats: { serve: 14, power: 16, spin: 20, speed: 30, touch: 20 }, plays: "Gets everything back, wins long rallies" },
  bigServer: { name: "Big server", stats: { serve: 30, power: 26, spin: 14, speed: 14, touch: 16 }, plays: "Aces and flat winners, slow to move" },
};
export const ARCHETYPE_IDS = Object.keys(ARCHETYPES) as ArchetypeId[];

// Shots (PRD "Shot types"). pace = horizontal m/s at no charge → full charge.
export type ShotType = "topspin" | "flat" | "slice" | "lob" | "drop" | "smash" | "volley" | "serve";
export const SHOT: Record<Exclude<ShotType, "serve">, { pace0: number; pace1: number; spin: number; clearance: number }> = {
  topspin: { pace0: 22, pace1: 30, spin: 0.7, clearance: 0.85 },
  flat: { pace0: 26, pace1: 36, spin: 0.15, clearance: 0.3 },
  slice: { pace0: 16, pace1: 21, spin: -0.6, clearance: 0.35 },
  lob: { pace0: 9.5, pace1: 12.5, spin: 0.35, clearance: 3.5 },
  drop: { pace0: 7, pace1: 8.5, spin: -0.8, clearance: 0.25 },
  smash: { pace0: 28, pace1: 34, spin: 0.1, clearance: 0.2 },
  volley: { pace0: 16, pace1: 16, spin: -0.2, clearance: 0.25 },
};
export type ServeKind = "kick" | "slice" | "flat";
export const SERVE: Record<ServeKind, { speed: number; spin: number; side: number }> = {
  kick: { speed: 38, spin: 0.85, side: 0.25 },
  slice: { speed: 43, spin: -0.3, side: 0.9 },
  flat: { speed: 50, spin: 0.1, side: 0 },
};

// Input bits. Directions are in the player's own frame: UP = toward the net.
export const IN = {
  UP: 1,
  DOWN: 2,
  LEFT: 4,
  RIGHT: 8,
  J: 16,
  K: 32,
  L: 64,
  I: 128,
  SHIFT: 256,
} as const;
export const SHOT_KEYS = IN.J | IN.K | IN.L | IN.I;
