// Read-only views of the ratings: the club ladder in the match rail, the leaderboards and
// public profiles. Nothing here writes.
import { INACTIVE_DAYS, PLACEMENT_MATCHES, shownRating, tierOf } from "../../net/rating";
import { sessionAccount, type AccountRow } from "./auth";
import type { Env } from "./env";
import { fail, json } from "./util";

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;

interface LadderRow {
  rank: number | null;
  name: string;
  rating: number | null;
  placement: string | null;
  wins: number;
  losses: number;
  you?: boolean;
}

const row = (a: AccountRow, rank: number | null, you = false): LadderRow => {
  const s = shownRating(a.rating, a.matches);
  return { rank, name: a.name, rating: s.rating, placement: s.placement, wins: a.wins, losses: a.losses, ...(you ? { you } : {}) };
};

// Listed = placed and played ranked in the last 14 days (the PRD's leaderboard rule).
const LISTED = `matches >= ${PLACEMENT_MATCHES} AND last_ranked_ms > ?`;

async function ladder(req: Request, env: Env): Promise<Response> {
  const db = env.DB!;
  const now = Date.now();
  const cut = now - INACTIVE_DAYS * DAY_MS;
  const me = await sessionAccount(req, env);
  if (!me) {
    const top = (await db.prepare(`SELECT * FROM accounts WHERE ${LISTED} ORDER BY rating DESC, id LIMIT 5`).bind(cut).all<AccountRow>()).results;
    return json({ rows: top.map((a, i) => row(a, i + 1)), you: null });
  }
  // You with the two players above and the two below you on the ladder.
  const above = (await db.prepare(`SELECT * FROM accounts WHERE ${LISTED} AND id <> ? AND rating > ? ORDER BY rating ASC, id LIMIT 2`).bind(cut, me.id, me.rating).all<AccountRow>()).results.reverse();
  const below = (await db.prepare(`SELECT * FROM accounts WHERE ${LISTED} AND id <> ? AND rating <= ? ORDER BY rating DESC, id LIMIT 2`).bind(cut, me.id, me.rating).all<AccountRow>()).results;
  const higher = (await db.prepare(`SELECT COUNT(*) AS n FROM accounts WHERE ${LISTED} AND id <> ? AND rating > ?`).bind(cut, me.id, me.rating).first<{ n: number }>())?.n ?? 0;
  const listed = me.matches >= PLACEMENT_MATCHES && (me.last_ranked_ms ?? 0) > cut;
  const rows: LadderRow[] = [
    ...above.map((a, i) => row(a, higher - above.length + i + 1)),
    row(me, listed ? higher + 1 : null, true),
    ...below.map((a, i) => row(a, higher + (listed ? 2 : 1) + i)),
  ];
  return json({ rows, you: me.name });
}

async function leaderboard(req: Request, url: URL, env: Env): Promise<Response> {
  const db = env.DB!;
  const now = Date.now();
  const cut = now - INACTIVE_DAYS * DAY_MS;
  const scope = url.searchParams.get("scope") ?? "global";
  if (scope === "movers") {
    // Biggest rating gains this week, counting only matches after placement.
    const rs = (
      await db
        .prepare(
          `SELECT a.name AS name, a.rating AS rating, a.matches AS matches, SUM(m.rating_after - m.rating_before) AS gain, COUNT(*) AS played
           FROM match_players m JOIN accounts a ON a.id = m.account_id
           WHERE m.ended_ms > ? AND m.matches_after > ?
           GROUP BY a.id, a.name, a.rating, a.matches ORDER BY gain DESC LIMIT 20`,
        )
        .bind(now - WEEK_MS, PLACEMENT_MATCHES)
        .all<{ name: string; rating: number; matches: number; gain: number; played: number }>()
    ).results;
    return json({ scope, rows: rs.map((r, i) => ({ rank: i + 1, name: r.name, rating: Math.round(r.rating), gain: Math.round(r.gain), played: r.played })) });
  }
  // Region = the continent Cloudflare reports, as the matchmaker uses; default to the asker's.
  const asked = (url.searchParams.get("region") ?? "").toUpperCase();
  const here = (req as Request & { cf?: { continent?: string } }).cf?.continent ?? "XX";
  const region = scope === "region" ? (/^[A-Z]{2}$/.test(asked) ? asked : here) : null;
  const q = region ? db.prepare(`SELECT * FROM accounts WHERE ${LISTED} AND region = ? ORDER BY rating DESC, id LIMIT 50`).bind(cut, region) : db.prepare(`SELECT * FROM accounts WHERE ${LISTED} ORDER BY rating DESC, id LIMIT 50`).bind(cut);
  const rs = (await q.all<AccountRow>()).results;
  return json({ scope: region ? "region" : "global", region, rows: rs.map((a, i) => ({ ...row(a, i + 1), tier: tierOf(a.rating) })) });
}

interface StatsJson {
  aces: number;
  winners: number;
  unforced: number;
  shots: number;
  grades: Record<string, number>;
  fastestServe: number;
  doubleFaults: number;
}

async function profile(name: string, env: Env): Promise<Response> {
  const db = env.DB!;
  const a = await db.prepare(`SELECT * FROM accounts WHERE name_key = ?`).bind(name.toLowerCase()).first<AccountRow>();
  if (!a) return fail(404, "No player by that name.");
  const now = Date.now();
  const hist = (
    await db
      .prepare(
        `SELECT m.ended_ms AS at, m.rating_after AS rating, m.won AS won, m.surface AS surface, m.matches_after AS n, m.stats AS stats, o.name AS opponent
         FROM match_players m JOIN accounts o ON o.id = m.opponent_id
         WHERE m.account_id = ? ORDER BY m.matches_after DESC LIMIT 200`,
      )
      .bind(a.id)
      .all<{ at: number; rating: number; won: number; surface: string; n: number; stats: string; opponent: string }>()
  ).results;
  const bySurface: Record<string, { wins: number; losses: number }> = { clay: { wins: 0, losses: 0 }, hard: { wins: 0, losses: 0 }, grass: { wins: 0, losses: 0 } };
  const tot = { aces: 0, winners: 0, unforced: 0, shots: 0, perfect: 0, fastestServe: 0, doubleFaults: 0 };
  for (const h of hist) {
    const s = bySurface[h.surface];
    if (s) s[h.won ? "wins" : "losses"]++;
    const st = JSON.parse(h.stats) as StatsJson;
    tot.aces += st.aces ?? 0;
    tot.winners += st.winners ?? 0;
    tot.unforced += st.unforced ?? 0;
    tot.shots += st.shots ?? 0;
    tot.perfect += st.grades?.perfect ?? 0;
    tot.doubleFaults += st.doubleFaults ?? 0;
    tot.fastestServe = Math.max(tot.fastestServe, st.fastestServe ?? 0);
  }
  const shown = shownRating(a.rating, a.matches);
  return json({
    name: a.name,
    since: a.created_ms,
    rating: shown.rating,
    placement: shown.placement,
    tier: a.matches >= PLACEMENT_MATCHES ? tierOf(a.rating) : null,
    matches: a.matches,
    wins: a.wins,
    losses: a.losses,
    listed: a.matches >= PLACEMENT_MATCHES && (a.last_ranked_ms ?? 0) > now - INACTIVE_DAYS * DAY_MS,
    // The chart starts once placement is over, so it never shows a number placement hides.
    history: hist
      .filter((h) => h.n >= PLACEMENT_MATCHES)
      .reverse()
      .map((h) => ({ at: h.at, rating: Math.round(h.rating), won: !!h.won, opponent: h.opponent, surface: h.surface })),
    recent: hist.slice(0, 10).map((h) => ({ at: h.at, won: !!h.won, opponent: h.opponent, surface: h.surface })),
    bySurface,
    stats: {
      matches: hist.length,
      aces: tot.aces,
      winners: tot.winners,
      unforced: tot.unforced,
      doubleFaults: tot.doubleFaults,
      perfectRate: tot.shots ? tot.perfect / tot.shots : null,
      fastestServe: tot.fastestServe ? Math.round(tot.fastestServe) : null,
    },
  });
}

export async function readRoute(req: Request, env: Env, url: URL): Promise<Response | null> {
  const p = url.pathname;
  if (req.method !== "GET" && (p === "/api/ladder" || p === "/api/leaderboard" || p.startsWith("/api/profile/"))) return fail(405, "method not allowed");
  if (p === "/api/ladder") return ladder(req, env);
  if (p === "/api/leaderboard") return leaderboard(req, url, env);
  const m = p.match(/^\/api\/profile\/([^/]{1,64})$/);
  if (m) return profile(decodeURIComponent(m[1]), env);
  return null;
}
