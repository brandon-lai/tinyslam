// Match results. Every online match is written to D1 with its seed and input log (a few
// KB), so Phase 5 can replay it. A ranked match also updates both ratings, and all of it
// (match, both accounts, both history rows) is one D1 batch, which D1 runs as a single
// transaction: it all lands or none of it does.
//
// Exactly once: the match id is the room's id and the primary key, so a second write of the
// same match fails the batch. Concurrency: each account's Nth ranked match can be written
// once (unique index on match_players (account_id, matches_after)), so two results racing
// from the same starting rating can't both commit; the loser retries with fresh reads.
// Only this code changes a rating, and nothing a client sends reaches it.
import { rateMatch, type RatedPlayer } from "../../net/rating";
import type { PlayerStats } from "../../sim/match";
import type { AccountRow } from "./auth";
import type { Env } from "./env";
import type { RoomInit, SeatInit } from "./room";

export interface MatchResult {
  winner: number;
  reason: "played" | "forfeit";
  score: unknown;
  ticks: number;
  cfg: unknown;
  log: unknown;
  flags: boolean[];
  stats: PlayerStats[];
  endedMs: number;
}

export interface RatingChange {
  before: [number, number];
  after: [number, number];
  matches: [number, number]; // ranked matches played after this one (placement shows under 10)
}

const QUIT_WINDOW_MS = 86_400_000;

const rated = (a: AccountRow): RatedPlayer => ({ rating: a.rating, rd: a.rd, vol: a.vol, matches: a.matches, lastMs: a.last_ranked_ms });

async function existing(db: D1Database, matchId: string): Promise<RatingChange | undefined> {
  const rows = (await db.prepare(`SELECT seat, rating_before, rating_after, matches_after FROM match_players WHERE match_id = ? ORDER BY seat`).bind(matchId).all<{ seat: number; rating_before: number; rating_after: number; matches_after: number }>()).results;
  if (rows.length !== 2) return undefined;
  return { before: [rows[0].rating_before, rows[1].rating_before], after: [rows[0].rating_after, rows[1].rating_after], matches: [rows[0].matches_after, rows[1].matches_after] };
}

export async function recordMatch(env: Env, matchId: string, init: RoomInit, seats: SeatInit[], res: MatchResult): Promise<RatingChange | undefined> {
  const db = env.DB;
  if (!db) return undefined;
  const ids = [seats[0]?.accountId, seats[1]?.accountId];
  const matchRow = db
    .prepare(`INSERT INTO matches (id, mode, format, surface, time_of_day, weather, seed, a_id, b_id, a_name, b_name, winner, reason, score, ticks, log, flags, ended_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(matchId, init.mode, init.format, init.surface, init.time, init.weather, init.seed, ids[0] ?? null, ids[1] ?? null, seats[0]?.name ?? "", seats[1]?.name ?? "", res.winner, res.reason, JSON.stringify(res.score), res.ticks, JSON.stringify(res.log), JSON.stringify(res.flags), res.endedMs);

  const ranked = init.mode === "ranked" && ids[0] && ids[1] && ids[0] !== ids[1];
  if (!ranked) {
    try {
      await matchRow.run();
    } catch (e) {
      if (!/UNIQUE|PRIMARY/i.test(String(e))) throw e;
    }
    return undefined;
  }

  for (let attempt = 0; attempt < 4; attempt++) {
    const accts = (await db.prepare(`SELECT * FROM accounts WHERE id IN (?, ?)`).bind(ids[0], ids[1]).all<AccountRow>()).results;
    const a = accts.find((x) => x.id === ids[0]);
    const b = accts.find((x) => x.id === ids[1]);
    if (!a || !b) return undefined;
    const now = res.endedMs;
    const w = res.winner as 0 | 1;
    const [na, nb] = rateMatch(rated(a), rated(b), w, now);
    const stmts: D1PreparedStatement[] = [matchRow];
    [a, b].forEach((acc, k) => {
      const n = k === 0 ? na : nb;
      const won = k === w;
      const quit = res.reason === "forfeit" && !won;
      const quits = quit ? (acc.last_quit_ms && now - acc.last_quit_ms < QUIT_WINDOW_MS ? acc.quits + 1 : 1) : acc.quits;
      stmts.push(
        db
          .prepare(`UPDATE accounts SET rating = ?, rd = ?, vol = ?, matches = matches + 1, wins = wins + ?, losses = losses + ?, last_ranked_ms = ?, quits = ?, last_quit_ms = ? WHERE id = ? AND matches = ?`)
          .bind(n.rating, n.rd, n.vol, won ? 1 : 0, won ? 0 : 1, now, quits, quit ? now : acc.last_quit_ms, acc.id, acc.matches),
      );
    });
    [a, b].forEach((acc, k) => {
      const n = k === 0 ? na : nb;
      stmts.push(
        db
          .prepare(`INSERT INTO match_players (match_id, seat, account_id, opponent_id, won, rating_before, rating_after, rd_before, rd_after, matches_after, surface, stats, ended_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .bind(matchId, k, acc.id, (k === 0 ? b : a).id, k === w ? 1 : 0, acc.rating, n.rating, acc.rd, n.rd, acc.matches + 1, init.surface, JSON.stringify({ ...res.stats[k], flagged: res.flags[k] }), now),
      );
    });
    try {
      await db.batch(stmts);
      return { before: [a.rating, b.rating], after: [na.rating, nb.rating], matches: [a.matches + 1, b.matches + 1] };
    } catch (e) {
      const msg = String(e);
      if (/matches\.id/.test(msg)) return existing(db, matchId); // already written: report what was
      if (!/match_players/.test(msg)) throw e;
      // Another result for one of these accounts committed first: read again and retry.
    }
  }
  throw new Error("rating update kept colliding");
}
