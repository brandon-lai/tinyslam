// A queue population simulation for the Phase 4 gate ("median queue under 60 s at peak").
// Real peak traffic can't exist before launch, so synthetic players arrive at random with a
// spread of ratings and regions, and the real pairing code (net/matchmaker.ts) pairs them
// once a second, as the Matchmaker Durable Object does. After a match, a player may queue
// again. Seeded, so a run is repeatable.
import { rngGauss, rngNext, type Rng } from "../sim/math";
import { ACCEPT_WINDOW_MS, DECLINE_TIMEOUT_MS, pairQueue, type Seeker } from "./matchmaker";

export interface PopulationOpts {
  players: number; // distinct players
  windowMs: number; // first arrivals spread uniformly over this window
  matchMs: [number, number]; // match length range (ranked: 8–12 min)
  requeue: number; // chance a player queues again after a match
  decline: number; // chance a found match is declined by one side
  ratingSd: number; // ratings ~ N(1200, sd)
  regions: [string, number][]; // region weights
  seed: number;
}

export const PEAK: PopulationOpts = {
  players: 200,
  windowMs: 15 * 60_000,
  matchMs: [8 * 60_000, 12 * 60_000],
  requeue: 0.6,
  decline: 0.05,
  ratingSd: 200,
  regions: [["NA-E", 0.4], ["NA-W", 0.25], ["EU", 0.35]],
  seed: 7,
};

export interface PopulationResult {
  waits: number[]; // ms, every queue entry that found an accepted match
  median: number;
  p90: number;
  unmatched: number; // still waiting at the end
  crossRegion: number;
  gaps: number[]; // rating gap of each accepted pair
  maxGapOverBand: number; // > 0 means a pair broke the band rule
  pairOverLimit: number; // pairs that met more than twice in an hour
}

export function simulatePopulation(o: PopulationOpts): PopulationResult {
  const rng: Rng = { s: o.seed >>> 0 } as Rng;
  const pick = () => {
    let x = rngNext(rng);
    for (const [r, w] of o.regions) if ((x -= w) <= 0) return r;
    return o.regions[0][0];
  };
  const players = Array.from({ length: o.players }, (_, i) => ({ id: `p${i}`, rating: 1200 + rngGauss(rng) * o.ratingSd, region: pick() }));
  // event times: when each player next enters the queue
  const nextAt = new Map<string, number>(players.map((p) => [p.id, Math.floor(rngNext(rng) * o.windowMs)]));
  const queue = new Map<string, Seeker>();
  const meetings: { a: string; b: string; at: number }[] = [];
  const met = (now: number) => (a: string, b: string) => meetings.filter((m) => m.at > now - 3600_000 && ((m.a === a && m.b === b) || (m.a === b && m.b === a))).length;
  const waits: number[] = [];
  const gaps: number[] = [];
  let crossRegion = 0;
  let maxGapOverBand = 0;
  let pairOverLimit = 0;
  const end = o.windowMs + 30 * 60_000;
  for (let now = 0; now <= end; now += 1000) {
    for (const p of players) {
      const t = nextAt.get(p.id);
      if (t != null && t <= now) {
        nextAt.delete(p.id);
        queue.set(p.id, { id: p.id, rating: p.rating, region: p.region, ranked: true, since: now });
      }
    }
    const pairs = pairQueue([...queue.values()], now, met(now));
    for (const { a, b, crossRegion: cr } of pairs) {
      queue.delete(a.id);
      queue.delete(b.id);
      // The accept window: a decline puts the decliner on a 2 minute timeout, the other
      // player back in the queue with their place kept.
      if (rngNext(rng) < o.decline) {
        const [dec, keep] = rngNext(rng) < 0.5 ? [a, b] : [b, a];
        nextAt.set(dec.id, now + ACCEPT_WINDOW_MS + DECLINE_TIMEOUT_MS);
        queue.set(keep.id, keep);
        continue;
      }
      const wait = Math.max(now - a.since, now - b.since);
      const band = Math.min(400, 100 + 50 * Math.floor(wait / 10_000));
      maxGapOverBand = Math.max(maxGapOverBand, Math.abs(a.rating - b.rating) - band);
      if (met(now)(a.id, b.id) >= 2) pairOverLimit++;
      meetings.push({ a: a.id, b: b.id, at: now });
      waits.push(now - a.since, now - b.since);
      gaps.push(Math.abs(a.rating - b.rating));
      if (cr) crossRegion++;
      const len = o.matchMs[0] + rngNext(rng) * (o.matchMs[1] - o.matchMs[0]);
      for (const s of [a, b]) if (now + len < o.windowMs + 15 * 60_000 && rngNext(rng) < o.requeue) nextAt.set(s.id, now + len + 5000);
    }
  }
  const sorted = [...waits].sort((x, y) => x - y);
  return {
    waits,
    median: sorted[sorted.length >> 1] ?? NaN,
    p90: sorted[Math.floor(sorted.length * 0.9)] ?? NaN,
    unmatched: queue.size,
    crossRegion,
    gaps,
    maxGapOverBand,
    pairOverLimit,
  };
}
