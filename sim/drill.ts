// Rally practice: no score, a cooperative feeder, and a re-feed after every miss. The sim
// runs it (match.ts hooks on cfg.drill) so the partner's feeds are seeded and testable in
// Node like everything else; only the offline client uses it.
import type { ShotType } from "./constants";

export type DrillFeeder = "partner" | "machine";
export type DrillPace = "gentle" | "steady" | "brisk";
export type DrillSide = "fh" | "bh" | "mixed";
export type DrillDepth = "short" | "mid" | "deep";
export type DrillFocus = "any" | "topspin" | "slice" | "lob" | "drop" | "volley" | "serve";

export interface DrillConfig {
  feeder: DrillFeeder;
  pace: DrillPace;
  side: DrillSide;
  depth: DrillDepth;
  focus: DrillFocus;
  stamina: boolean; // drain stamina as in a match (off by default)
}

export const DEFAULT_DRILL: DrillConfig = { feeder: "partner", pace: "steady", side: "mixed", depth: "mid", focus: "any", stamina: false };

// feed: m/s of a feed (machine, and the partner's first ball of a rally).
// scale: the partner's rally shots are its normal shot pace times this.
// rhythm: seconds between machine balls.
export const DRILL_PACE: Record<DrillPace, { feed: number; scale: number; rhythm: number }> = {
  gentle: { feed: 12, scale: 0.6, rhythm: 3.2 },
  steady: { feed: 16, scale: 0.75, rhythm: 2.6 },
  brisk: { feed: 21, scale: 0.92, rhythm: 2.1 },
};

// Landing depth, metres from the net on your side.
export const DRILL_DEPTH: Record<DrillDepth, number> = { short: 5.6, mid: 8.2, deep: 10.3 };

export const DRILL_REFEED_S = 1.0; // a missed ball re-feeds after this
export const DRILL_FIRST_S = 1.2; // the first ball after the court appears
export const DRILL_VOLLEY_D = 3.4; // where you stand for volleys, metres from the net
export const DRILL_NET_D = 3.0; // where the partner stands to feed lobs

export type DrillShot = ShotType | "serve";

export interface DrillState {
  count: number; // the rally in progress: shots that landed in (machine: your returns in a row)
  best: number; // best this session
  last: number; // length of the rally that just ended
  rallies: number;
  sum: number; // sum of finished rally lengths, for the average
  feeds: number;
  lastFeed: number; // tick
  nextFeed: number; // tick of the next feed while the ball is dead
  box: number; // serve focus: 0 deuce, 1 ad
  grades: { perfect: number; good: number; early: number; late: number; miss: number };
  shots: Partial<Record<DrillShot, number>>;
  ended: string; // why the last rally ended
}

export function newDrillState(): DrillState {
  return {
    count: 0,
    best: 0,
    last: 0,
    rallies: 0,
    sum: 0,
    feeds: 0,
    lastFeed: -9999,
    nextFeed: 0,
    box: 0,
    grades: { perfect: 0, good: 0, early: 0, late: 0, miss: 0 },
    shots: {},
    ended: "",
  };
}

const PACES = new Set(["gentle", "steady", "brisk"]);
const SIDES = new Set(["fh", "bh", "mixed"]);
const DEPTHS = new Set(["short", "mid", "deep"]);
const FOCI = new Set(["any", "topspin", "slice", "lob", "drop", "volley", "serve"]);

export function drillFromParams(p: URLSearchParams): DrillConfig {
  const g = (k: string, set: Set<string>, d: string) => (set.has(p.get(k) ?? "") ? p.get(k)! : d);
  return {
    feeder: p.get("feeder") === "machine" ? "machine" : "partner",
    pace: g("pace", PACES, DEFAULT_DRILL.pace) as DrillPace,
    side: g("side", SIDES, DEFAULT_DRILL.side) as DrillSide,
    depth: g("depth", DEPTHS, DEFAULT_DRILL.depth) as DrillDepth,
    focus: g("focus", FOCI, DEFAULT_DRILL.focus) as DrillFocus,
    stamina: p.get("stamina") === "1",
  };
}

export function drillToQuery(d: DrillConfig): URLSearchParams {
  const q = new URLSearchParams({ feeder: d.feeder, pace: d.pace, side: d.side, depth: d.depth, focus: d.focus });
  if (d.stamina) q.set("stamina", "1");
  return q;
}
