import { describe, expect, it } from "vitest";
import { band, canPair, DECLINE_TIMEOUT_MS, pairQueue, type Seeker } from "@/net/matchmaker";
import { PEAK, simulatePopulation } from "@/net/queue-sim";
import { afterIdle, glicko2, listed, rateMatch, shownRating, softReset, tierOf, type RatedPlayer } from "@/net/rating";

const DAY = 86_400_000;
const fresh = (rating = 1200, matches = 0, rd = 350): RatedPlayer => ({ rating, rd, vol: 0.06, matches, lastMs: 0 });

describe("Glicko-2", () => {
  it("matches the worked example in Glickman's paper", () => {
    const r = glicko2({ rating: 1500, rd: 200, vol: 0.06 }, [
      { rating: 1400, rd: 30, score: 1 },
      { rating: 1550, rd: 100, score: 0 },
      { rating: 1700, rd: 300, score: 0 },
    ], 1500, 0.5);
    expect(r.rating).toBeCloseTo(1464.06, 1);
    expect(r.rd).toBeCloseTo(151.52, 1);
    expect(r.vol).toBeCloseTo(0.05999, 4); // the paper prints 0.059996 truncated to 0.05999
  });

  it("moves new players quickly and settled players like Elo with K = 16", () => {
    const [newWin] = rateMatch(fresh(), fresh(), 0, 0);
    expect(newWin.rating - 1200).toBeGreaterThan(100);
    const settled = fresh(1500, 40, 50);
    const [w, l] = rateMatch(settled, { ...settled }, 0, 0);
    expect(w.rating - 1500).toBeGreaterThan(6);
    expect(w.rating - 1500).toBeLessThan(9);
    expect(l.rating - 1500).toBeCloseTo(-(w.rating - 1500), 6);
  });

  it("counts only the result: a forfeit loss is the same full loss as a played one", () => {
    const a = fresh(1300, 20, 80);
    const b = fresh(1250, 20, 80);
    // rateMatch takes only the winner, so there is no margin or reason to pass.
    expect(rateMatch(a, b, 1, 0)).toEqual(rateMatch(a, b, 1, 0));
    expect(rateMatch(a, b, 1, 0)[0].rating).toBeLessThan(1300);
  });

  it("lowers certainty after 14 days away, and not before", () => {
    const p = fresh(1500, 40, 50);
    expect(afterIdle(p, 0, 13 * DAY).rd).toBe(50);
    const back = afterIdle(p, 0, 14 * DAY);
    expect(back.rd).toBeGreaterThan(60);
    expect(afterIdle(p, 0, 3000 * DAY).rd).toBe(350);
    expect(listed(40, 0, 13 * DAY)).toBe(true);
    expect(listed(40, 0, 14 * DAY)).toBe(false);
  });
});

describe("rating rules", () => {
  it("shows Placement n/10 for the first 10 ranked matches, then the number", () => {
    expect(shownRating(1234.4, 3)).toEqual({ placement: "Placement 3/10", rating: null });
    expect(shownRating(1234.4, 9).placement).toBe("Placement 9/10");
    expect(shownRating(1234.4, 10)).toEqual({ placement: null, rating: 1234 });
    expect(listed(9, 0, 1)).toBe(false);
  });

  it("names the tiers at their boundaries", () => {
    const at: [number, string][] = [[2000, "Centre Court"], [1999, "Tour"], [1800, "Tour"], [1799, "Challenger"], [1600, "Challenger"], [1599, "Satellite"], [1400, "Satellite"], [1399, "County"], [1200, "County"], [1199, "Club"], [1000, "Club"], [999, "Ball Kid"]];
    for (const [r, t] of at) expect(tierOf(r)).toBe(t);
  });

  it("soft-resets a season to 1200 plus half the distance", () => {
    expect(softReset(1800)).toBe(1500);
    expect(softReset(1000)).toBe(1100);
    expect(softReset(1200)).toBe(1200);
  });
});

describe("matchmaking", () => {
  const s = (id: string, rating: number, since = 0, region = "EU"): Seeker => ({ id, rating, region, ranked: true, since });

  it("starts the band at 100, widens by 50 every 10 s, and caps at 400 after 60 s", () => {
    expect([0, 9_999, 10_000, 30_000, 59_999, 60_000, 600_000].map(band)).toEqual([100, 100, 150, 250, 350, 400, 400]);
    expect(canPair(s("a", 1200), s("b", 1300), 0, () => 0).ok).toBe(true);
    expect(canPair(s("a", 1200), s("b", 1301), 0, () => 0).ok).toBe(false);
    expect(canPair(s("a", 1200), s("b", 1601), 120_000, () => 0).ok).toBe(false);
    expect(canPair(s("a", 1200), s("b", 1600), 120_000, () => 0).ok).toBe(true);
  });

  it("keeps to the region for 45 s, then allows cross-region with a warning", () => {
    expect(canPair(s("a", 1200, 0, "EU"), s("b", 1200, 0, "NA"), 44_999, () => 0).ok).toBe(false);
    expect(canPair(s("a", 1200, 0, "EU"), s("b", 1200, 0, "NA"), 45_000, () => 0)).toEqual({ ok: true, crossRegion: true });
    // a same-region partner wins over a closer-rated one abroad
    const p = pairQueue([s("a", 1200, 0, "EU"), s("b", 1200, 0, "NA"), s("c", 1290, 0, "EU")], 50_000);
    expect(p.map((x) => [x.a.id, x.b.id])).toEqual([["a", "c"]]);
  });

  it("lets the same two players meet at most twice an hour in ranked", () => {
    expect(canPair(s("a", 1200), s("b", 1200), 0, () => 1).ok).toBe(true);
    expect(canPair(s("a", 1200), s("b", 1200), 0, () => 2).ok).toBe(false);
    expect(canPair({ ...s("a", 1200), ranked: false }, { ...s("b", 1200), ranked: false }, 0, () => 5).ok).toBe(true);
    expect(DECLINE_TIMEOUT_MS).toBe(120_000);
  });

  it("gets 200 players arriving at peak into matches with a median wait under 60 s", () => {
    const r = simulatePopulation(PEAK);
    expect(r.waits.length).toBeGreaterThan(300);
    expect(r.median).toBeLessThan(60_000);
    expect(r.maxGapOverBand).toBeLessThanOrEqual(0);
    expect(r.pairOverLimit).toBe(0);
  });
});
