// The player-style bot roster: 20 legends and the ATP and WTA top 20 as of the ranking date.
// Each bot is a 100-point stat line plus a style (sim/style.ts) that rides on a CPU level.
// Names can be swapped for fictional fallbacks everywhere at once (useFallbackNames) or
// per bot (useFallback), without touching anything else.

import data from "../data/roster.json";
import { ARCHETYPES, ARCHETYPE_IDS, type ArchetypeId, type Stats } from "../sim/constants";
import { CPU_LEVELS, type CpuProfile } from "../sim/cpu";
import type { PlayerConfig } from "../sim/match";
import type { BotStyle, Depth, ServePlace, Sig } from "../sim/style";

export interface Bot {
  id: string;
  name: string;
  fallbackName: string;
  useFallback: boolean;
  era: "legend" | "current";
  tour: "ATP" | "WTA";
  country: string;
  hand: "R" | "L";
  stats: number[]; // serve, power, spin, speed, touch
  serveMix: number[];
  servePlace: ServePlace;
  shotMix: number[];
  net: number;
  depth: Depth;
  patience: number;
  risk: number;
  defence: number;
  dash: number;
  surface: string;
  style: string;
  patterns: string[];
  sigs: Sig[];
  source: string;
  balance?: number[];
  look: { accent: string; hair: string; hairStyle: "short" | "pony" | "bun" };
}

interface Roster {
  rankingDate: string;
  useFallbackNames: boolean;
  groups: { legends: string[]; men: { rank: number; id: string }[]; women: { rank: number; id: string }[] };
  bots: Bot[];
}

export const ROSTER = data as unknown as Roster;
export const BOTS: Bot[] = ROSTER.bots;
const BY_ID = new Map(BOTS.map((b) => [b.id, b]));

export function botById(id: string | null | undefined): Bot | null {
  return (id && BY_ID.get(id)) || null;
}

export function botName(b: Bot): string {
  return ROSTER.useFallbackNames || b.useFallback ? b.fallbackName : b.name;
}

// The one-line style for display. The data's later sentences explain the stat mapping and
// stay out of the product.
export function styleLine(b: Bot): string {
  return (b.style.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? b.style).trim();
}

// "No. 4, ATP, 7 Dec 2026" for a current player; null for a legend.
export function rankLabel(b: Bot): string | null {
  const g = b.tour === "WTA" ? ROSTER.groups.women : ROSTER.groups.men;
  const r = g.find((x) => x.id === b.id);
  if (!r) return null;
  const d = new Date(ROSTER.rankingDate + "T12:00:00Z");
  const date = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return `No. ${r.rank}, ${b.tour}, ${date}`;
}

export function statsOf(b: Bot): Stats {
  const [serve, power, spin, speed, touch] = b.stats;
  return { serve, power, spin, speed, touch };
}

// The archetype whose stat line is closest: it picks the body the renderer draws.
export function nearestArchetype(st: Stats): ArchetypeId {
  let best: ArchetypeId = "baseliner";
  let bd = 1e9;
  for (const id of ARCHETYPE_IDS) {
    const a = ARCHETYPES[id].stats;
    const d = (a.serve - st.serve) ** 2 + (a.power - st.power) ** 2 + (a.spin - st.spin) ** 2 + (a.speed - st.speed) ** 2 + (a.touch - st.touch) ** 2;
    if (d < bd) {
      bd = d;
      best = id;
    }
  }
  return best;
}

export function styleOf(b: Bot): BotStyle {
  return {
    serveMix: b.serveMix,
    servePlace: b.servePlace,
    shotMix: b.shotMix,
    net: b.net,
    depth: b.depth,
    patience: b.patience,
    risk: b.risk,
    defence: b.defence,
    dash: b.dash,
    sigs: b.sigs,
    balance: b.balance,
  };
}

export function botProfile(level: number, style: BotStyle): CpuProfile {
  const lv = Math.min(5, Math.max(1, level));
  const base = CPU_LEVELS[lv - 1];
  const k = style.balance?.[lv - 1] ?? 1;
  return { ...base, timingSd: base.timingSd * k, lapse: base.lapse * k, posSd: base.posSd * k, serveSd: base.serveSd * k, style };
}

export function botPlayer(b: Bot): PlayerConfig {
  const stats = statsOf(b);
  return { name: botName(b), archetype: nearestArchetype(stats), lefty: b.hand === "L", stats };
}

function mean(xs: number[][]): number[] {
  return xs[0].map((_, k) => xs.reduce((a, x) => a + x[k], 0) / xs.length);
}

// The neutral opponent the fingerprint tests measure every bot against: an even stat line
// and the roster's mean tendencies, with no signature habits.
export const NEUTRAL: BotStyle = {
  serveMix: mean(BOTS.map((b) => b.serveMix)),
  servePlace: "mix",
  shotMix: mean(BOTS.map((b) => b.shotMix)),
  net: mean(BOTS.map((b) => [b.net]))[0],
  depth: "line",
  patience: mean(BOTS.map((b) => [b.patience]))[0],
  risk: mean(BOTS.map((b) => [b.risk]))[0],
  defence: mean(BOTS.map((b) => [b.defence]))[0],
  dash: mean(BOTS.map((b) => [b.dash]))[0],
  sigs: [],
};
export const NEUTRAL_PLAYER: PlayerConfig = { name: "Neutral", archetype: "baseliner", lefty: false, stats: { serve: 20, power: 20, spin: 20, speed: 20, touch: 20 } };

export const SIG_LABEL: Record<Sig, string> = {
  serveVolley: "Serve and volley",
  chipCharge: "Chip and charge",
  sliceApproach: "Slice approach to the net",
  attackShort: "Punishes short balls",
  insideOut: "Inside-out forehand",
  servePlus1: "Serve, then forehand",
  crossFh: "Forehand crosscourt",
  redirect: "Changes direction early",
  angle: "Sharp angles",
  slice: "Low backhand slice",
  dropShot: "Drop shot",
  dropVolley: "Drop volley",
  moonball: "Lob defence",
  lobPass: "Lobs the net rusher",
  passing: "Passing shots",
  standIn: "Takes the return early",
  standDeep: "Returns from far back",
  returnMiddle: "Deep returns through the middle",
  retriever: "Chases everything",
  grassNet: "Comes in on grass",
};
