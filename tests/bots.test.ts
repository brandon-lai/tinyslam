// Player-style bots: the roster's shape, a few signatures measured against the neutral bot,
// pairs the research says must differ, and the per-level balance. The full gate (every bot,
// every pair, round robins at every level) is scripts/bots-gate.ts.

import { describe, expect, it } from "vitest";
import { BOTS, NEUTRAL, NEUTRAL_PLAYER, ROSTER, botById, botName, botPlayer, botProfile, rankLabel, styleOf } from "../lib/roster";
import { cpuInput, newCpu } from "../sim/cpu";
import { newMatch, step } from "../sim/match";
import { SIGS } from "../sim/style";
import { fingerprint, meanFp, SURFACES, type Side } from "./fingerprint";

const neutral: Side = { player: NEUTRAL_PLAYER, style: NEUTRAL };
const side = (id: string): Side => {
  const b = botById(id)!;
  return { player: botPlayer(b), style: styleOf(b) };
};
const fps = (s: Side, n: number, seed = 500) => meanFp(Array.from({ length: n }, (_, k) => fingerprint(s, neutral, seed + k, { surface: SURFACES[k % 3] })));

describe("roster", () => {
  it("holds 20 legends and the top 20 of each tour, each on the same stat budget", () => {
    expect(ROSTER.groups.legends).toHaveLength(20);
    expect(ROSTER.groups.men).toHaveLength(20);
    expect(ROSTER.groups.women).toHaveLength(20);
    expect(BOTS).toHaveLength(58); // Alcaraz and Djokovic are legends and current
    for (const b of BOTS) {
      expect(b.stats.reduce((a, x) => a + x, 0), b.id).toBe(100);
      expect(b.sigs.length, b.id).toBeGreaterThanOrEqual(2);
      expect(b.sigs.length, b.id).toBeLessThanOrEqual(4);
      for (const s of b.sigs) expect(SIGS).toContain(s);
      expect(b.balance, b.id).toHaveLength(5);
    }
    for (const g of [...ROSTER.groups.men, ...ROSTER.groups.women]) expect(botById(g.id), g.id).not.toBeNull();
  });

  it("labels rankings with their date and swaps to the fallback name with one switch", () => {
    const sinner = botById("jannik-sinner")!;
    expect(rankLabel(sinner)).toMatch(/^No\. \d+, ATP, 7 Dec 2026$/);
    expect(rankLabel(botById("steffi-graf")!)).toBeNull();
    expect(botName(sinner)).toBe("Jannik Sinner");
    expect(botName({ ...sinner, useFallback: true })).toBe(sinner.fallbackName);
  });
});

describe("signatures move the fingerprint away from the neutral bot", () => {
  const base = fps(neutral, 6);
  it("a serve-and-volleyer comes in and serves flat", () => {
    const f = fps(side("pete-sampras"), 6);
    expect(f.net).toBeGreaterThan(base.net + 0.2);
    expect(f.sv).toBeGreaterThan(base.sv + 0.3);
    expect(f.fsFlat).toBeGreaterThan(base.fsFlat + 0.04); // configured 65% against the roster mean of about 57%
  });
  it("a moonballing retriever lobs and stays back", () => {
    const f = fps(side("andy-murray"), 6);
    expect(f.lob).toBeGreaterThan(base.lob);
    expect(f.net).toBeLessThan(base.net + 0.03);
  });
  it("a touch player drops", () => {
    expect(fps(side("martina-hingis"), 6).drop).toBeGreaterThan(base.drop + 0.02);
  });
});

describe("pairs the research separates", () => {
  it("Rybakina serves wide more, Osaka at the T more", () => {
    const r = fps(side("elena-rybakina"), 6);
    const o = fps(side("naomi-osaka"), 6);
    expect(r.placeWide).toBeGreaterThan(o.placeWide);
    expect(o.placeT).toBeGreaterThan(r.placeT);
  });
  it("Medvedev returns from deeper than de Minaur", () => {
    expect(fps(side("daniil-medvedev"), 4).stance).toBeGreaterThan(fps(side("alex-de-minaur"), 4).stance + 1);
  });
  it("Nadal's forehand is left-handed, Borg's right", () => {
    expect(fps(side("rafael-nadal"), 2).hand).toBeLessThan(0);
    expect(fps(side("bjorn-borg"), 2).hand).toBeGreaterThan(0);
  });
});

describe("balance keeps style from deciding strength", () => {
  // The roster's most and least handicapped bots at level 4; without balance this pairing
  // was lopsided.
  const play = (a: string, b: string, level: number, n: number, withBalance: boolean) => {
    let wins = 0;
    for (let k = 0; k < n; k++) {
      const A = botById(a)!;
      const B = botById(b)!;
      const sa = withBalance ? styleOf(A) : { ...styleOf(A), balance: undefined };
      const sb = withBalance ? styleOf(B) : { ...styleOf(B), balance: undefined };
      const seed = 9_000 + k;
      const s = newMatch({ seed, format: "short", surface: SURFACES[k % 3], time: "day", weather: "dry", mode: "practice", players: [botPlayer(A), botPlayer(B)], firstServer: k & 1 });
      const ca = newCpu(botProfile(level, sa), seed ^ 0x1234);
      const cb = newCpu(botProfile(level, sb), seed ^ 0x9876);
      while (s.phase !== "over" && s.tick < 60 * 3600) step(s, [cpuInput(s, 0, ca), cpuInput(s, 1, cb)]);
      if (s.score.winner === 0) wins++;
    }
    return wins / n;
  };
  it("Hingis against Osaka at level 4 is close with balance and lopsided without", () => {
    const fair = play("martina-hingis", "naomi-osaka", 4, 40, true);
    const raw = play("martina-hingis", "naomi-osaka", 4, 40, false);
    expect(fair).toBeGreaterThanOrEqual(0.3);
    expect(fair).toBeLessThanOrEqual(0.7);
    expect(raw).toBeGreaterThan(fair + 0.15);
  });
});

describe("playing a bot", () => {
  it("reads the bot from the URL, drops unknown ids, and builds the match from its stats and style", async () => {
    const { matchConfig, opponentOf, setupFromParams, setupToQuery } = await import("../lib/club");
    const s = setupFromParams(new URLSearchParams("cpu=2&bot=pete-sampras"));
    expect(s.bot).toBe("pete-sampras");
    expect(setupFromParams(new URLSearchParams(setupToQuery(s))).bot).toBe("pete-sampras");
    expect(setupFromParams(new URLSearchParams("bot=nobody")).bot).toBeUndefined();
    const b = botById("pete-sampras")!;
    expect(matchConfig(s, 1, "practice").players[1]).toEqual(botPlayer(b));
    const o = opponentOf(s);
    expect(o.name).toBe(botName(b));
    expect(o.cpu).toEqual(botProfile(2, styleOf(b)));
    expect(opponentOf({ ...s, bot: undefined }).cpu).toBe(2);
  });
});
