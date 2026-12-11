// The offline club: five invented members, one per CPU level. Names are made up for
// Tinyslam; none belong to a real player.
import type { ArchetypeId, Surface } from "@/sim/constants";
import type { FormatId } from "@/sim/rules";
import type { MatchConfig, Mode, TimeOfDay, Weather } from "@/sim/match";
import { drillFromParams, drillToQuery, type DrillConfig } from "@/sim/drill";
import { botById, botName, botPlayer, botProfile, rankLabel, SIG_LABEL, styleLine, styleOf } from "@/lib/roster";
import type { CpuProfile } from "@/sim/cpu";

export interface Member {
  level: number;
  name: string;
  archetype: ArchetypeId;
  lefty: boolean;
  blurb: string;
}

export const CLUB: Member[] = [
  { level: 1, name: "Pip", archetype: "baseliner", lefty: false, blurb: "Plays every ball down the middle. A kind first opponent." },
  { level: 2, name: "Wren", archetype: "counterpuncher", lefty: true, blurb: "Left-handed, quick, and happy to wait for your mistake." },
  { level: 3, name: "Hollis", archetype: "serveVolley", lefty: false, blurb: "Serves and follows it in. Lob over the top." },
  { level: 4, name: "Sable", archetype: "bigServer", lefty: false, blurb: "Flat first serves and short points." },
  { level: 5, name: "Kestrel", archetype: "baseliner", lefty: true, blurb: "Hits the lines on purpose. The club champion." },
];

export interface Setup {
  level: number;
  archetype: ArchetypeId;
  lefty: boolean;
  surface: Surface;
  time: TimeOfDay;
  weather: Weather;
  format: FormatId;
  name: string;
  bot?: string; // a player-style bot's id; the level still comes from `level`
}

export const DEFAULT_SETUP: Setup = { level: 2, archetype: "baseliner", lefty: false, surface: "hard", time: "day", weather: "dry", format: "short", name: "You" };

const ARCH = new Set(["baseliner", "serveVolley", "counterpuncher", "bigServer"]);
const SURF = new Set(["clay", "hard", "grass"]);
const TIME = new Set(["day", "dusk", "night"]);
const FMT = new Set(["ranked", "short", "full"]);

export function setupFromParams(p: URLSearchParams): Setup {
  const g = (k: string) => p.get(k) ?? "";
  const level = Math.min(5, Math.max(1, parseInt(g("cpu") || "2", 10) || 2));
  return {
    level,
    archetype: (ARCH.has(g("arch")) ? g("arch") : DEFAULT_SETUP.archetype) as ArchetypeId,
    lefty: g("lefty") === "1",
    surface: (SURF.has(g("surface")) ? g("surface") : DEFAULT_SETUP.surface) as Surface,
    time: (TIME.has(g("time")) ? g("time") : DEFAULT_SETUP.time) as TimeOfDay,
    weather: g("weather") === "rain" ? "rain" : "dry",
    format: (FMT.has(g("format")) ? g("format") : DEFAULT_SETUP.format) as FormatId,
    name: (g("name") || "You").slice(0, 16),
    bot: botById(g("bot"))?.id,
  };
}

export function setupToQuery(s: Setup): string {
  const q = new URLSearchParams({ cpu: String(s.level), arch: s.archetype, surface: s.surface, time: s.time, weather: s.weather, format: s.format });
  if (s.lefty) q.set("lefty", "1");
  if (s.bot) q.set("bot", s.bot);
  return q.toString();
}

// Who you're playing: a club member (one per level) or a player-style bot at any level.
export interface Opponent {
  name: string;
  level: number;
  accent: number | null;
  cpu: number | CpuProfile;
  bot?: { style: string; rank: string | null; sigs: string[] };
}

export function opponentOf(s: Setup): Opponent {
  const b = botById(s.bot);
  if (b) return { name: botName(b), level: s.level, accent: parseInt(b.look.accent.slice(1), 16), cpu: botProfile(s.level, styleOf(b)), bot: { style: styleLine(b), rank: rankLabel(b), sigs: b.sigs.map((g) => SIG_LABEL[g]) } };
  return { name: CLUB[s.level - 1].name, level: s.level, accent: null, cpu: s.level };
}

export function matchConfig(s: Setup, seed: number, mode: Mode = "practice"): MatchConfig {
  const m = CLUB[s.level - 1];
  const b = botById(s.bot);
  return {
    seed,
    format: s.format,
    surface: s.surface,
    time: s.time,
    weather: s.weather,
    mode,
    players: [
      { name: s.name, archetype: s.archetype, lefty: s.lefty },
      b ? botPlayer(b) : { name: m.name, archetype: m.archetype, lefty: m.lefty },
    ],
    firstServer: seed & 1,
  };
}

// Rally practice: your setup (style, hand, court, time, weather) plus the drill.
export interface Practice {
  setup: Setup;
  drill: DrillConfig;
}

export function practiceFromParams(p: URLSearchParams): Practice {
  return { setup: setupFromParams(p), drill: drillFromParams(p) };
}

export function practiceToQuery(s: Setup, d: DrillConfig): string {
  const q = new URLSearchParams({ arch: s.archetype, surface: s.surface, time: s.time, weather: s.weather });
  if (s.lefty) q.set("lefty", "1");
  for (const [k, v] of drillToQuery(d)) q.set(k, v);
  return q.toString();
}

// The partner plays as an invented club coach; the machine has no name worth printing.
export const PARTNER_NAME = "Coach Moss";

export function drillMatchConfig(p: Practice, seed: number): MatchConfig {
  return {
    seed,
    format: "full",
    surface: p.setup.surface,
    time: p.setup.time,
    weather: p.setup.weather,
    mode: "drill",
    drill: p.drill,
    players: [
      { name: p.setup.name, archetype: p.setup.archetype, lefty: p.setup.lefty },
      { name: p.drill.feeder === "machine" ? "Ball machine" : PARTNER_NAME, archetype: "baseliner", lefty: false },
    ],
    firstServer: 0,
  };
}
