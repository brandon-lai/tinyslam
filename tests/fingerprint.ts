// Fingerprints of a bot's play, measured from the sim's events and positions only: what a
// viewer could tally from the stands. Used by tests/bots.test.ts and scripts/bots-gate.ts.

import { cpuInput, newCpu } from "../sim/cpu";
import { COURT_HALF_L, type Surface } from "../sim/constants";
import { newMatch, step, type MatchConfig, type PlayerConfig } from "../sim/match";
import { atNet } from "../sim/cpu";
import { IN } from "../sim/constants";
import { deuceSide } from "../sim/rules";
import type { BotStyle } from "../sim/style";
import { botProfile } from "../lib/roster";
import type { FormatId } from "../sim/rules";

export const FP_KEYS = [
  "fsFlat", // first serves: flat, kick, slice share
  "fsKick",
  "fsSlice",
  "placeT", // first-serve placement share: T, wide, body
  "placeWide",
  "placeBody",
  "top", // groundstrokes (returns included, volleys and smashes not): shares by type
  "slice",
  "flat",
  "lob",
  "drop",
  "net", // share of points with the bot at the net or coming in as the opponent hits (cpu.ts atNet), or volleying
  "stance", // return position, metres behind the baseline at the opponent's first-serve toss
  "recover", // metres behind the baseline as the opponent hits, when not at the net
  "dash", // dashes per point
  "rally", // mean shots per point
  "fh", // forehand share of groundstrokes
  "dtl", // down-the-line share of groundstrokes hit from a side of the court
  "aces", // aces per 100 service points
  "kmh", // mean groundstroke speed
  "serveKmh", // mean first-serve speed
  "hand", // 1 right-handed, -1 left-handed (visible)
  "earlyDtl", // down-the-line share of groundstrokes hit from a side within the point's first six shots (returns excluded)
  "plus1Flat", // flat share of the server's first groundstroke after its serve
  "adWide", // share of ad-court first serves aimed wide
  "sv", // share of its own service points where it is at the net as the return is struck
  "shortFlat", // flat share of groundstrokes hit from more than 1 m inside the baseline
  "shortIn", // share of those short balls it follows to the net
  "earlyFlat", // flat share of groundstrokes within the point's first six shots (returns excluded)
  "win", // share of points won
] as const;
export type FpKey = (typeof FP_KEYS)[number];
export type Fingerprint = Record<FpKey, number>;

export interface Side {
  player: PlayerConfig;
  style: BotStyle;
}

export function fingerprint(bot: Side, opp: Side, seed: number, opts: { level?: number; surface?: Surface; format?: FormatId; oppLevel?: number } = {}): Fingerprint {
  const level = opts.level ?? 4;
  const cfg: MatchConfig = {
    seed,
    format: opts.format ?? "ranked",
    surface: opts.surface ?? "hard",
    time: "day",
    weather: "dry",
    mode: "practice",
    players: [bot.player, opp.player],
    firstServer: seed & 1,
  };
  const s = newMatch(cfg);
  const ca = newCpu(botProfile(level, bot.style), seed ^ 0x1234);
  const cb = newCpu(botProfile(opts.oppLevel ?? level, opp.style), seed ^ 0x9876);
  const x = { early: 0, earlyDtl: 0, earlyN: 0, earlyFlat: 0, p1: 0, p1Flat: 0, ad: 0, adW: 0, svPts: 0, sv: 0, short: 0, shortFlat: 0, shortIn: 0 };
  let pendingShort = false;
  const n = { fs: 0, fsFlat: 0, fsKick: 0, fsSlice: 0, T: 0, W: 0, B: 0, gs: 0, top: 0, slice: 0, flat: 0, lob: 0, drop: 0, fh: 0, side: 0, dtl: 0, kmh: 0, sKmh: 0 };
  let points = 0;
  let netPts = 0;
  let netPt = false;
  let stance = 0;
  let stanceN = 0;
  let rec = 0;
  let recN = 0;
  let dashes = 0;
  let rally = 0;
  let won = 0;
  let tossSeen = false;
  const max = 90 * 3600;
  while (s.phase !== "over" && s.tick < max) {
    const ia = cpuInput(s, 0, ca);
    const ib = cpuInput(s, 1, cb);
    const deuce = deuceSide(s.score);
    step(s, [ia, ib]);
    const me = s.players[0];
    const myD = me.side * me.y;
    if (s.phase === "serve" && s.score.server === 1 && s.serveNum === 1 && s.tossing && !tossSeen) {
      tossSeen = true;
      stance += myD - COURT_HALF_L;
      stanceN++;
    }
    for (const e of s.events) {
      if (e.t === "serve" && e.p === 0 && s.serveNum === 1) {
        n.fs++;
        if (e.kind === "flat") n.fsFlat++;
        else if (e.kind === "kick") n.fsKick++;
        else n.fsSlice++;
        // Attempted placement, from the direction held at release (server's frame:
        // deuce court LEFT is wide, ad court RIGHT is wide; no direction is a body serve).
        const d = ia.b & (IN.LEFT | IN.RIGHT);
        if (!d) n.B++;
        else if ((d === IN.LEFT) === deuce) n.W++;
        else n.T++;
        if (!deuce) {
          x.ad++;
          if (d && (d === IN.LEFT) === deuce) x.adW++;
        }
        n.sKmh += e.kmh;
      } else if (e.t === "hit") {
        if (e.p === 0) {
          if (e.shot === "volley" || e.shot === "smash") netPt = true;
          else {
            n.gs++;
            n[e.shot === "topspin" ? "top" : (e.shot as "slice" | "flat" | "lob" | "drop")]++;
            if (e.fh) n.fh++;
            n.kmh += e.kmh;
            const cx = s.hitBall.x;
            const flat = e.shot === "flat" ? 1 : 0;
            const dtl = cx * e.tx > 0 ? 1 : 0;
            if (cx > 1 || cx < -1) {
              n.side++;
              n.dtl += dtl;
            }
            if (s.rally >= 3 && s.rally <= 6) {
              x.earlyN++;
              x.earlyFlat += flat;
              if (cx > 1 || cx < -1) {
                x.early++;
                x.earlyDtl += dtl;
              }
            }
            if (s.rally === 3 && s.score.server === 0) {
              x.p1++;
              x.p1Flat += flat;
            }
            const hy = s.hitBall.y;
            if ((hy < 0 ? -hy : hy) < COURT_HALF_L - 1) {
              x.short++;
              x.shortFlat += flat;
              pendingShort = true;
            }
          }
        } else {
          if (atNet(s, 0)) netPt = true;
          if (pendingShort && atNet(s, 0)) x.shortIn++;
          pendingShort = false;
          if (s.rally === 2 && s.score.server === 0) {
            x.svPts++;
            if (atNet(s, 0)) x.sv++;
          }
          else {
            rec += myD - COURT_HALF_L;
            recN++;
          }
        }
      } else if (e.t === "dash" && e.p === 0) dashes++;
      else if (e.t === "point") {
        points++;
        if (netPt) netPts++;
        netPt = false;
        pendingShort = false;
        tossSeen = false;
        rally += e.rally;
        if (e.w === 0) won++;
      }
    }
  }
  const gs = Math.max(1, n.gs);
  const fs = Math.max(1, n.fs);
  return {
    fsFlat: n.fsFlat / fs,
    fsKick: n.fsKick / fs,
    fsSlice: n.fsSlice / fs,
    placeT: n.T / fs,
    placeWide: n.W / fs,
    placeBody: n.B / fs,
    top: n.top / gs,
    slice: n.slice / gs,
    flat: n.flat / gs,
    lob: n.lob / gs,
    drop: n.drop / gs,
    net: netPts / Math.max(1, points),
    stance: stance / Math.max(1, stanceN),
    recover: rec / Math.max(1, recN),
    dash: dashes / Math.max(1, points),
    rally: rally / Math.max(1, points),
    fh: n.fh / gs,
    dtl: n.dtl / Math.max(1, n.side),
    aces: (100 * s.stats[0].aces) / fs,
    kmh: n.kmh / gs,
    serveKmh: n.sKmh / fs,
    hand: bot.player.lefty ? -1 : 1,
    earlyDtl: x.earlyDtl / Math.max(1, x.early),
    plus1Flat: x.p1Flat / Math.max(1, x.p1),
    adWide: x.adW / Math.max(1, x.ad),
    sv: x.sv / Math.max(1, x.svPts),
    shortFlat: x.shortFlat / Math.max(1, x.short),
    shortIn: x.shortIn / Math.max(1, x.short),
    earlyFlat: x.earlyFlat / Math.max(1, x.earlyN),
    win: won / Math.max(1, points),
  };
}

export function meanFp(fps: Fingerprint[]): Fingerprint {
  const o = {} as Fingerprint;
  for (const k of FP_KEYS) o[k] = fps.reduce((a, f) => a + f[k], 0) / fps.length;
  return o;
}

export const SURFACES: Surface[] = ["hard", "clay", "grass"];
