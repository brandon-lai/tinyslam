// Local-only demo data for the ladder, leaderboard and profile captures: 40 invented players
// play 400 ranked matches over the last 12 days, rated by the real net/rating.ts. Writes SQL
// for `wrangler d1 execute tinyslam-db --local --file`. Never run against --remote.
//   npx tsx scripts/seed-local-ladder.ts > /tmp/seed.sql
import { rateMatch, START_RATING, START_RD, START_VOL, type RatedPlayer } from "../net/rating";

let s = 20261211;
const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const FIRST = ["Fern", "Juno", "Wren", "Moss", "Pip", "Rook", "Sable", "Tansy", "Bram", "Clove", "Dune", "Elm", "Flint", "Gale", "Hazel", "Iris", "Jory", "Kit", "Lark", "Marl"];
const LAST = ["Hollow", "Brook", "Reed", "Stone", "Vale"];
const SURF = ["clay", "hard", "grass"];
const now = Date.now();
const players = Array.from({ length: 40 }, (_, i) => ({
  id: `seed${String(i).padStart(4, "0")}`,
  name: `${FIRST[i % 20]} ${LAST[Math.floor(i / 8) % 5]}`,
  skill: 900 + rnd() * 800,
  region: i % 4 === 3 ? "EU" : "NA",
  p: { rating: START_RATING, rd: START_RD, vol: START_VOL, matches: 0, lastMs: null } as RatedPlayer,
  wins: 0,
  losses: 0,
}));
const q = (v: string) => `'${v.replace(/'/g, "''")}'`;
const out: string[] = ["DELETE FROM match_players WHERE account_id LIKE 'seed%';", "DELETE FROM matches WHERE id LIKE 'seedm%';", "DELETE FROM accounts WHERE id LIKE 'seed%';"];
for (const p of players) out.push(`INSERT INTO accounts (id, name, name_key, created_ms) VALUES (${q(p.id)}, ${q(p.name)}, ${q(p.name.toLowerCase())}, ${now - 13 * 86400_000});`);
const N = 400;
for (let k = 0; k < N; k++) {
  const t = now - 12 * 86400_000 + Math.floor((k / N) * 12 * 86400_000);
  const a = players[Math.floor(rnd() * 40)];
  // a nearby opponent, as the matchmaker would find
  const cands = players.filter((o) => o !== a).sort((x, y) => Math.abs(x.p.rating - a.p.rating) - Math.abs(y.p.rating - a.p.rating));
  const b = cands[Math.floor(rnd() * 6)];
  const pa = 1 / (1 + 10 ** ((b.skill - a.skill) / 400));
  const w: 0 | 1 = rnd() < pa ? 0 : 1;
  const [na, nb] = rateMatch(a.p, b.p, w, t);
  const surface = SURF[Math.floor(rnd() * 3)];
  const id = `seedm${k}`;
  out.push(`INSERT INTO matches (id, mode, format, surface, time_of_day, weather, seed, a_id, b_id, a_name, b_name, winner, reason, score, ticks, log, flags, ended_ms) VALUES (${q(id)}, 'ranked', 'ranked', ${q(surface)}, 'day', 'dry', ${k}, ${q(a.id)}, ${q(b.id)}, ${q(a.name)}, ${q(b.name)}, ${w}, 'played', '[]', 36000, '', '{}', ${t});`);
  for (const [seat, me, op, np] of [[0, a, b, na], [1, b, a, nb]] as const) {
    const won = (seat === w) ? 1 : 0;
    const shots = 120 + Math.floor(rnd() * 80);
    const stats = JSON.stringify({ aces: Math.floor(rnd() * 5), winners: Math.floor(rnd() * 14), unforced: Math.floor(rnd() * 16), shots, grades: { perfect: Math.floor(shots * (0.2 + rnd() * 0.15)) }, fastestServe: 150 + Math.floor(rnd() * 45), doubleFaults: Math.floor(rnd() * 3) });
    out.push(`INSERT INTO match_players (match_id, seat, account_id, opponent_id, won, rating_before, rating_after, rd_before, rd_after, matches_after, surface, stats, ended_ms) VALUES (${q(id)}, ${seat}, ${q(me.id)}, ${q(op.id)}, ${won}, ${me.p.rating}, ${np.rating}, ${me.p.rd}, ${np.rd}, ${me.p.matches + 1}, ${q(surface)}, ${q(stats)}, ${t});`);
    me.p = { ...np, matches: me.p.matches + 1, lastMs: t };
    if (won) me.wins++;
    else me.losses++;
  }
}
for (const p of players) out.push(`UPDATE accounts SET rating = ${p.p.rating}, rd = ${p.p.rd}, vol = ${p.p.vol}, matches = ${p.p.matches}, wins = ${p.wins}, losses = ${p.losses}, last_ranked_ms = ${p.p.lastMs ?? "NULL"}, region = ${q(p.region)} WHERE id = ${q(p.id)};`);
console.log(out.join("\n"));
