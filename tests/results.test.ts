// The ranked write against a real D1 (Miniflare's local SQLite, the same engine wrangler
// dev runs): one transaction, exactly once, safe under a race, forfeits counted as losses.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getPlatformProxy } from "wrangler";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { recordMatch, type MatchResult } from "../server/src/results";
import type { RoomInit } from "../server/src/room";
import type { Env } from "../server/src/env";
import { quitCooldownMs, cleanAccountName } from "../server/src/auth";

let dispose: (() => Promise<void>) | undefined;
const dir = mkdtempSync(join(tmpdir(), "tinyslam-d1-"));
let db: D1Database;
const env = () => ({ DB: db }) as unknown as Env;

beforeAll(async () => {
  // The Worker's own config, with a throwaway persistence folder.
  const p = await getPlatformProxy<{ DB: D1Database }>({ configPath: new URL("../server/wrangler.jsonc", import.meta.url).pathname, persist: { path: dir } });
  dispose = p.dispose;
  db = p.env.DB;
  const sql = readFileSync(new URL("../server/migrations/0001_init.sql", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n")
    .replace(/--[^\n]*/g, "");
  for (const stmt of sql.split(";").map((x) => x.trim()).filter(Boolean)) await db.prepare(stmt).run();
});
afterAll(async () => {
  await dispose?.();
  rmSync(dir, { recursive: true, force: true });
});

let n = 0;
async function account(rating = 1200, matches = 0): Promise<string> {
  const id = `acct${++n}`;
  await db.prepare(`INSERT INTO accounts (id, name, name_key, created_ms, rating, matches) VALUES (?, ?, ?, ?, ?, ?)`).bind(id, `P${n}`, `p${n}`, 0, rating, matches).run();
  return id;
}
const init: RoomInit = { mode: "ranked", format: "ranked", surface: "clay", time: "day", weather: "rain", seed: 7, createdMs: 0 };
const stats = { points: 30, aces: 2, doubleFaults: 1, winners: 5, unforced: 3, shots: 40, lunges: 2, grades: { perfect: 12, good: 20, early: 4, late: 3, miss: 1 }, fastestServe: 171.4, firstServes: 20, firstServesIn: 13 };
const result = (winner: number, reason: "played" | "forfeit" = "played", endedMs = Date.now()): MatchResult => ({ winner, reason, score: { sets: [[4, 2]] }, ticks: 1000, cfg: {}, log: { inputs: [1, 2, 3] }, flags: [false, false], stats: [stats, stats] as never, endedMs });
const seats = (a: string, b: string) => [
  { token: "x", name: "A", accountId: a },
  { token: "y", name: "B", accountId: b },
];
const acct = (id: string) => db.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(id).first<{ rating: number; matches: number; wins: number; losses: number; quits: number }>();

describe("ranked results in D1", () => {
  it("writes the match, both ratings and both history rows together", async () => {
    const [a, b] = [await account(), await account()];
    const r = await recordMatch(env(), "m1", init, seats(a, b), result(0));
    expect(r!.before).toEqual([1200, 1200]);
    expect(r!.after[0]).toBeGreaterThan(1300); // a new player moves fast (RD 350)
    expect(r!.after[1]).toBeLessThan(1100);
    expect(r!.matches).toEqual([1, 1]);
    expect((await acct(a))!.wins).toBe(1);
    expect((await acct(b))!.losses).toBe(1);
    const m = await db.prepare(`SELECT seed, log FROM matches WHERE id = 'm1'`).first<{ seed: number; log: string }>();
    expect(m!.seed).toBe(7);
    expect(JSON.parse(m!.log)).toEqual({ inputs: [1, 2, 3] }); // replayable later
    const hist = await db.prepare(`SELECT COUNT(*) AS n FROM match_players WHERE match_id = 'm1'`).first<{ n: number }>();
    expect(hist!.n).toBe(2);
  });

  it("counts a replayed result once and reports the first write", async () => {
    const [a, b] = [await account(), await account()];
    const first = await recordMatch(env(), "m2", init, seats(a, b), result(1));
    const again = await recordMatch(env(), "m2", init, seats(a, b), result(0)); // even a different winner
    expect(again).toEqual(first);
    expect((await acct(a))!.matches).toBe(1);
    expect((await acct(b))!.wins).toBe(1);
  });

  it("serialises two results racing for the same account", async () => {
    const [a, b, c] = [await account(), await account(), await account()];
    const [r1, r2] = await Promise.all([recordMatch(env(), "m3", init, seats(a, b), result(0)), recordMatch(env(), "m4", init, seats(a, c), result(0))]);
    const A = (await acct(a))!;
    expect(A.matches).toBe(2);
    expect(A.wins).toBe(2);
    // The second write started from the first one's rating, not from 1200 again.
    const [first, second] = r1!.before[0] === 1200 ? [r1!, r2!] : [r2!, r1!];
    expect(first.before[0]).toBe(1200);
    expect(second.before[0]).toBe(first.after[0]);
    expect(A.rating).toBe(second.after[0]);
    expect(second.matches[0]).toBe(2);
  });

  it("rolls everything back if any part fails", async () => {
    const [a, b] = [await account(), await account()];
    // Occupy b's next history slot so the batch's last insert fails.
    await db.prepare(`INSERT INTO matches (id, mode, format, surface, time_of_day, weather, seed, a_name, b_name, winner, reason, score, ticks, log, flags, ended_ms) VALUES ('blk', 'ranked', 'ranked', 'hard', 'day', 'dry', 1, '', '', 0, 'played', '{}', 0, '[]', '[]', 0)`).run();
    await db.prepare(`INSERT INTO match_players (match_id, seat, account_id, opponent_id, won, rating_before, rating_after, rd_before, rd_after, matches_after, surface, stats, ended_ms) VALUES ('blk', 0, ?, 'z', 0, 0, 0, 0, 0, 1, 'hard', '{}', 0)`).bind(b).run();
    await expect(recordMatch(env(), "m5", init, seats(a, b), result(0))).rejects.toThrow();
    expect(await db.prepare(`SELECT id FROM matches WHERE id = 'm5'`).first()).toBeNull();
    const A = (await acct(a))!;
    expect([A.rating, A.matches]).toEqual([1200, 0]);
  });

  it("scores a forfeit as a full loss and counts the quit", async () => {
    const [a, b, c, d] = [await account(), await account(), await account(), await account()];
    const played = await recordMatch(env(), "m6", init, seats(a, b), result(0, "played"));
    const forfeit = await recordMatch(env(), "m7", init, seats(c, d), result(0, "forfeit"));
    expect(forfeit!.after[1] - forfeit!.before[1]).toBeCloseTo(played!.after[1] - played!.before[1], 6);
    expect((await acct(d))!.quits).toBe(1);
    expect((await acct(b))!.quits).toBe(0);
  });

  it("writes casual and private matches with no rating change", async () => {
    const r = await recordMatch(env(), "m8", { ...init, mode: "casual" }, [{ token: "a", name: "G1" }, { token: "b", name: "G2" }], result(1));
    expect(r).toBeUndefined();
    expect(await db.prepare(`SELECT mode FROM matches WHERE id = 'm8'`).first()).toEqual({ mode: "casual" });
  });
});

describe("account rules", () => {
  it("gives repeat quitters growing cooldowns inside 24 hours", () => {
    const now = 10 * 86_400_000;
    expect(quitCooldownMs(1, now, now)).toBe(0);
    expect(quitCooldownMs(2, now, now)).toBe(60_000);
    expect(quitCooldownMs(3, now, now)).toBe(120_000);
    expect(quitCooldownMs(4, now, now)).toBe(240_000);
    expect(quitCooldownMs(4, now - 300_000, now)).toBe(0);
    expect(quitCooldownMs(9, now - 86_400_001, now)).toBe(0);
  });
  it("accepts plain names and refuses reserved or odd ones", () => {
    expect(cleanAccountName("  Ana  Lob ")).toBe("Ana Lob");
    expect(cleanAccountName("ab")).toBeNull();
    expect(cleanAccountName("You")).toBeNull();
    expect(cleanAccountName("<script>")).toBeNull();
    expect(cleanAccountName("x".repeat(17))).toBeNull();
  });
});
