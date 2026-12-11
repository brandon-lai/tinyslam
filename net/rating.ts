// Ratings: Glicko-2 behind one number called Rating that starts at 1200 and behaves like
// Elo to players (the PRD's "Rating and ranks"). Only the server runs this, once per ranked
// match, so it may use Math.exp and Math.log: it never touches the shared simulation.
//
// Method: Mark Glickman, "Example of the Glicko-2 system" (2013), steps 1–8. Each ranked
// match is one rating period, which is how online games usually run it, so a rating moves
// after every match instead of in batches.

export const START_RATING = 1200;
export const START_RD = 350;
export const START_VOL = 0.06;
export const TAU = 0.5;
// An RD floor of 50 keeps a settled player's even-match swing near 7–8 points, the size of
// plain Elo's K = 16. Without it RD drifts toward 30 and the rating stops moving.
export const MIN_RD = 50;
export const PLACEMENT_MATCHES = 10;
export const INACTIVE_DAYS = 14;
const DAY_MS = 86_400_000;
const SCALE = 173.7178;

export interface Glicko {
  rating: number;
  rd: number;
  vol: number;
}

export interface Game {
  rating: number;
  rd: number;
  score: number; // 1 win, 0 loss. Only the result counts: margin is ignored.
}

const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));

// One rating period. `center` is the scale's midpoint: 1500 in Glickman's paper, 1200 here.
export function glicko2(p: Glicko, games: Game[], center = START_RATING, tau = TAU): Glicko {
  const mu = (p.rating - center) / SCALE;
  const phi = p.rd / SCALE;
  const sigma = p.vol;
  if (games.length === 0) return { rating: p.rating, rd: Math.min(START_RD, Math.sqrt(phi * phi + sigma * sigma) * SCALE), vol: sigma };
  let vInv = 0;
  let sum = 0;
  for (const o of games) {
    const muJ = (o.rating - center) / SCALE;
    const gJ = g(o.rd / SCALE);
    const e = 1 / (1 + Math.exp(-gJ * (mu - muJ)));
    vInv += gJ * gJ * e * (1 - e);
    sum += gJ * (o.score - e);
  }
  const v = 1 / vInv;
  const delta = v * sum;
  // Step 5: the new volatility, by the Illinois algorithm.
  const a = Math.log(sigma * sigma);
  const f = (x: number) => {
    const ex = Math.exp(x);
    const d = phi * phi + v + ex;
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * d * d) - (x - a) / (tau * tau);
  };
  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v);
  else {
    let k = 1;
    while (f(a - k * tau) < 0) k++;
    B = a - k * tau;
  }
  let fA = f(A);
  let fB = f(B);
  for (let i = 0; i < 100 && Math.abs(B - A) > 1e-6; i++) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else fA /= 2;
    B = C;
    fB = fC;
  }
  const sigmaNew = Math.exp(A / 2);
  const phiStar = Math.sqrt(phi * phi + sigmaNew * sigmaNew);
  const phiNew = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muNew = mu + phiNew * phiNew * sum;
  return { rating: muNew * SCALE + center, rd: phiNew * SCALE, vol: sigmaNew };
}

// After 14 days without a ranked match, certainty drops: each idle day counts as one empty
// rating period (Glickman's rule for a period with no games), applied when you come back.
export function afterIdle(p: Glicko, lastMs: number | null, nowMs: number): Glicko {
  if (lastMs == null) return p;
  const days = Math.floor((nowMs - lastMs) / DAY_MS);
  if (days < INACTIVE_DAYS) return p;
  const phi = p.rd / SCALE;
  const rd = Math.min(START_RD, Math.sqrt(phi * phi + days * p.vol * p.vol) * SCALE);
  return { ...p, rd };
}

export interface RatedPlayer extends Glicko {
  matches: number; // ranked matches finished, forfeits included
  lastMs: number | null;
}

// The whole ranked update for one match. A forfeit is a loss with the full rating change.
export function rateMatch(a: RatedPlayer, b: RatedPlayer, winner: 0 | 1, nowMs: number): [Glicko, Glicko] {
  const pa = afterIdle(a, a.lastMs, nowMs);
  const pb = afterIdle(b, b.lastMs, nowMs);
  const na = glicko2(pa, [{ rating: pb.rating, rd: pb.rd, score: winner === 0 ? 1 : 0 }]);
  const nb = glicko2(pb, [{ rating: pa.rating, rd: pa.rd, score: winner === 1 ? 1 : 0 }]);
  return [floorRd(na), floorRd(nb)];
}

const floorRd = (p: Glicko): Glicko => ({ ...p, rd: Math.max(MIN_RD, p.rd) });

// "Placement 3/10" for the first 10 ranked matches, then the number.
export function shownRating(rating: number, matches: number): { placement: string | null; rating: number | null } {
  if (matches < PLACEMENT_MATCHES) return { placement: `Placement ${matches}/${PLACEMENT_MATCHES}`, rating: null };
  return { placement: null, rating: Math.round(rating) };
}

export const TIERS = [
  { name: "Centre Court", min: 2000 },
  { name: "Tour", min: 1800 },
  { name: "Challenger", min: 1600 },
  { name: "Satellite", min: 1400 },
  { name: "County", min: 1200 },
  { name: "Club", min: 1000 },
  { name: "Ball Kid", min: -Infinity },
] as const;

export function tierOf(rating: number): string {
  const r = Math.round(rating);
  return TIERS.find((t) => r >= t.min)!.name;
}

// On the public leaderboard: placed, and played ranked within the last 14 days.
export function listed(matches: number, lastMs: number | null, nowMs: number): boolean {
  return matches >= PLACEMENT_MATCHES && lastMs != null && nowMs - lastMs < INACTIVE_DAYS * DAY_MS;
}

// Season soft reset (seasons as a running system are Phase 5; the formula is here and tested).
export function softReset(rating: number): number {
  return START_RATING + (rating - START_RATING) / 2;
}
