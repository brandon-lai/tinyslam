// Player-style bot tendencies. A style rides on top of a CPU level (1–5): the level sets how
// well the bot times, reads and places the ball; the style sets what it chooses to do. The
// stat line (100 points, like the archetypes) goes in the PlayerConfig, not here.

// Signature patterns. Each is one CPU knob in cpu.ts.
export type Sig =
  | "serveVolley" // follows its own serve to the net
  | "chipCharge" // slices the return and comes in behind it
  | "sliceApproach" // a short ball becomes a slice approach and a volley
  | "attackShort" // a short ball becomes a flat drive, often followed in
  | "insideOut" // runs around the backhand to hit a forehand
  | "servePlus1" // serve, then a flat forehand on the next ball
  | "crossFh" // keeps the forehand crosscourt
  | "redirect" // changes direction down the line early in the rally
  | "angle" // short crosscourt angles and angled volleys
  | "slice" // the backhand is mostly a low slice
  | "dropShot" // drops, even from the baseline, then follows it in
  | "dropVolley" // drop volleys at the net
  | "moonball" // a high deep lob when stretched
  | "lobPass" // lobs the net rusher
  | "passing" // passes the net rusher low and flat
  | "standIn" // returns from inside the baseline and attacks second serves
  | "standDeep" // returns from far behind the baseline
  | "returnMiddle" // returns deep through the middle
  | "retriever" // dashes for everything
  | "grassNet"; // comes in far more on grass

export const SIGS: Sig[] = [
  "serveVolley",
  "chipCharge",
  "sliceApproach",
  "attackShort",
  "insideOut",
  "servePlus1",
  "crossFh",
  "redirect",
  "angle",
  "slice",
  "dropShot",
  "dropVolley",
  "moonball",
  "lobPass",
  "passing",
  "standIn",
  "standDeep",
  "returnMiddle",
  "retriever",
  "grassNet",
];

export type ServePlace = "T" | "wide" | "body" | "adWide" | "mix";
export type Depth = "deep" | "line" | "inside";

export interface BotStyle {
  serveMix: number[]; // first serves, percent: flat, kick, slice
  servePlace: ServePlace; // preferred first-serve placement ("adWide": wide on the ad court)
  shotMix: number[]; // groundstrokes, percent: topspin, slice, flat, lob, drop
  net: number; // 0–1 target share of points with a net approach
  depth: Depth; // where it recovers to between shots
  patience: number; // 0–1 willingness to wait before changing direction
  risk: number; // 0–1 how close to the lines it aims
  defence: number; // 0–1 preference for a safe defensive ball when stretched
  dash: number; // 0–1 dash use on balls it can't otherwise reach
  sigs: Sig[];
  // Execution multiplier on the level's timing, lapse, positioning and serve noise, one per
  // CPU level 1–5 (1 = the level as tabled). Calibrated per bot by scripts/bots-balance.ts so
  // that, at each level, every style wins about as often as any other: the style decides
  // what a bot tries, and this keeps "what it tries" from also deciding how strong it is.
  balance?: number[];
}

// Shot mix order.
export const MIX = ["topspin", "slice", "flat", "lob", "drop"] as const;
export const SERVE_MIX = ["flat", "kick", "slice"] as const;
