// Matchmaking rules from the PRD, as pure functions so the Durable Object and the
// population simulation run the same code.
//
// - Ranked search starts within 100 rating points, widens by 50 every 10 s, and caps at
//   400 after 60 s. A pair matches when their gap fits the band of whichever of the two
//   has waited longer (the PRD gives one band per search; taking the longer wait keeps
//   the queue moving without letting a newcomer pull a far-off match on arrival).
// - Same region first; after 45 s either player may be matched cross-region, with a ping
//   warning.
// - In ranked, the same two players meet at most twice per hour.
// - Declining a found match costs a 2 minute queue timeout. Casual ignores rating.

export const BAND_START = 100;
export const BAND_STEP = 50;
export const BAND_EVERY_MS = 10_000;
export const BAND_MAX = 400;
export const CROSS_REGION_MS = 45_000;
export const PAIR_LIMIT_PER_HOUR = 2;
export const DECLINE_TIMEOUT_MS = 120_000;
export const ACCEPT_WINDOW_MS = 15_000;

export interface Seeker {
  id: string; // session (guest) or account id
  rating: number;
  region: string;
  ranked: boolean;
  since: number; // ms
}

export function band(waitMs: number): number {
  return Math.min(BAND_MAX, BAND_START + BAND_STEP * Math.floor(Math.max(0, waitMs) / BAND_EVERY_MS));
}

export function canPair(a: Seeker, b: Seeker, now: number, meetingsLastHour: (a: string, b: string) => number): { ok: boolean; crossRegion: boolean } {
  if (a.id === b.id || a.ranked !== b.ranked) return { ok: false, crossRegion: false };
  const wait = Math.max(now - a.since, now - b.since);
  const crossRegion = a.region !== b.region;
  if (crossRegion && wait < CROSS_REGION_MS) return { ok: false, crossRegion };
  if (a.ranked) {
    if (Math.abs(a.rating - b.rating) > band(wait)) return { ok: false, crossRegion };
    if (meetingsLastHour(a.id, b.id) >= PAIR_LIMIT_PER_HOUR) return { ok: false, crossRegion };
  }
  return { ok: true, crossRegion };
}

// Pair the queue greedily, longest waiters first, each with the closest-rated partner it
// can take (same region before cross-region).
export function pairQueue(queue: Seeker[], now: number, meetingsLastHour: (a: string, b: string) => number = () => 0): { a: Seeker; b: Seeker; crossRegion: boolean }[] {
  const q = [...queue].sort((x, y) => x.since - y.since || (x.id < y.id ? -1 : 1));
  const used = new Set<string>();
  const out: { a: Seeker; b: Seeker; crossRegion: boolean }[] = [];
  for (const a of q) {
    if (used.has(a.id)) continue;
    let best: Seeker | null = null;
    let bestKey = Infinity;
    let bestCross = false;
    for (const b of q) {
      if (b === a || used.has(b.id)) continue;
      const r = canPair(a, b, now, meetingsLastHour);
      if (!r.ok) continue;
      const key = (r.crossRegion ? 10_000 : 0) + Math.abs(a.rating - b.rating);
      if (key < bestKey) {
        best = b;
        bestKey = key;
        bestCross = r.crossRegion;
      }
    }
    if (best) {
      used.add(a.id);
      used.add(best.id);
      out.push({ a, b: best, crossRegion: bestCross });
    }
  }
  return out;
}
