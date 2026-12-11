// Accounts by passkey (WebAuthn), with no password, email or third-party sign-in: the
// browser and the device keep the key, and the server stores only the public half. A
// signed-in browser holds a bearer session token (not a cookie: the API lives on another
// site, where third-party cookies are blocked); D1 stores only its SHA-256.
//
// Queue sockets can't carry headers, so ranked play asks for a ticket first: a 60 s HMAC
// over the account id. The session token never appears in a URL.
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { PLACEMENT_MATCHES, shownRating, tierOf } from "../../net/rating";
import type { Env } from "./env";
import { b64url, fail, fromB64url, hmac, hmacVerify, json, randomHex, sha256 } from "./util";

const SESSION_MS = 30 * 86_400_000;
const CHALLENGE_MS = 5 * 60_000;
const TICKET_MS = 60_000;
// Per caller per hour: new-account attempts and sign-in attempts.
const REGISTER_PER_HOUR = 6;
const LOGIN_PER_HOUR = 30;
const QUIT_BASE_MS = 60_000;
const QUIT_WINDOW_MS = 86_400_000;
const RESERVED = new Set(["you", "player", "cpu", "admin", "tinyslam", "umpire", "waiting", "guest", "partner", "machine"]);

export interface AccountRow {
  id: string;
  name: string;
  rating: number;
  rd: number;
  vol: number;
  matches: number;
  wins: number;
  losses: number;
  last_ranked_ms: number | null;
  region: string;
  quits: number;
  last_quit_ms: number | null;
  created_ms: number;
}

// Names: 3 to 16 letters, digits, spaces, dots, dashes or underscores, starting with a
// letter or digit, unique ignoring case.
export function cleanAccountName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.normalize("NFKC").replace(/\s+/g, " ").trim();
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]{2,15}$/u.test(s)) return null;
  if (RESERVED.has(s.toLowerCase())) return null;
  return s;
}

// Growing queue cooldowns for repeat quitters: 1 min after a second forfeit-by-leaving
// within 24 h, then 2, 4, 8… (the first one is free: connections drop).
export function quitCooldownMs(quits: number, lastQuitMs: number | null, now: number): number {
  if (!lastQuitMs || quits < 2 || now - lastQuitMs > QUIT_WINDOW_MS) return 0;
  const len = QUIT_BASE_MS * 2 ** Math.min(10, quits - 2);
  return Math.max(0, lastQuitMs + len - now);
}

function secret(env: Env): string {
  if (!env.TICKET_SECRET) throw new Error("TICKET_SECRET is not set");
  return env.TICKET_SECRET;
}

async function who(req: Request, env: Env): Promise<string> {
  const ip = req.headers.get("CF-Connecting-IP") ?? "local";
  return (await hmac(secret(env), `${ip}|${new Date().toISOString().slice(0, 10)}`)).slice(0, 22);
}

async function limited(env: Env, w: string, kind: string, perHour: number): Promise<boolean> {
  const row = await env.DB!.prepare(`SELECT COUNT(*) AS n FROM challenges WHERE who = ? AND kind = ? AND created_ms > ?`).bind(w, kind, Date.now() - 3600_000).first<{ n: number }>();
  return (row?.n ?? 0) >= perHour;
}

function rp(origin: string): { rpID: string; origin: string } {
  return { rpID: new URL(origin).hostname, origin };
}

async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json();
    return b && typeof b === "object" ? (b as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function newChallenge(env: Env, kind: string, challenge: string, data: unknown, w: string): Promise<string> {
  const id = randomHex(16);
  const now = Date.now();
  // Old challenges are kept an hour for the rate limit, then swept.
  await env.DB!.batch([
    env.DB!.prepare(`DELETE FROM challenges WHERE created_ms < ?`).bind(now - 3600_000),
    env.DB!.prepare(`INSERT INTO challenges (id, kind, challenge, data, who, created_ms, expires_ms) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(id, kind, challenge, JSON.stringify(data ?? null), w, now, now + CHALLENGE_MS),
  ]);
  return id;
}

// One use: the row's expiry is zeroed as it is read, so a replayed response fails.
async function takeChallenge(env: Env, id: unknown, kind: string): Promise<{ challenge: string; data: unknown } | null> {
  if (typeof id !== "string" || !/^[a-f0-9]{32}$/.test(id)) return null;
  const row = await env.DB!.prepare(`UPDATE challenges SET expires_ms = 0 WHERE id = ? AND kind = ? AND expires_ms > ? RETURNING challenge, data`).bind(id, kind, Date.now()).first<{ challenge: string; data: string }>();
  return row ? { challenge: row.challenge, data: JSON.parse(row.data) } : null;
}

async function newSession(env: Env, accountId: string): Promise<string> {
  const token = randomHex(32);
  const now = Date.now();
  await env.DB!.batch([
    env.DB!.prepare(`DELETE FROM sessions WHERE expires_ms < ?`).bind(now),
    env.DB!.prepare(`INSERT INTO sessions (token_hash, account_id, created_ms, expires_ms) VALUES (?, ?, ?, ?)`).bind(await sha256(token), accountId, now, now + SESSION_MS),
  ]);
  return token;
}

export async function sessionAccount(req: Request, env: Env): Promise<AccountRow | null> {
  const m = (req.headers.get("Authorization") ?? "").match(/^Bearer ([a-f0-9]{64})$/);
  if (!m || !env.DB) return null;
  return env.DB.prepare(`SELECT a.* FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token_hash = ? AND s.expires_ms > ?`).bind(await sha256(m[1]), Date.now()).first<AccountRow>();
}

export function publicAccount(a: AccountRow, now = Date.now()) {
  const shown = shownRating(a.rating, a.matches);
  return {
    name: a.name,
    rating: shown.rating,
    placement: shown.placement,
    tier: a.matches >= PLACEMENT_MATCHES ? tierOf(a.rating) : null,
    matches: a.matches,
    wins: a.wins,
    losses: a.losses,
    region: a.region,
    cooldownMs: quitCooldownMs(a.quits, a.last_quit_ms, now),
  };
}

export async function issueTicket(env: Env, accountId: string): Promise<string> {
  const p = b64url(new TextEncoder().encode(JSON.stringify({ a: accountId, x: Date.now() + TICKET_MS })));
  return `${p}.${await hmac(secret(env), `ticket|${p}`)}`;
}

export async function checkTicket(env: Env, ticket: string | null): Promise<string | null> {
  if (!ticket || !env.TICKET_SECRET) return null;
  const [p, sig] = ticket.split(".");
  if (!p || !sig || !(await hmacVerify(env.TICKET_SECRET, `ticket|${p}`, sig))) return null;
  try {
    const { a, x } = JSON.parse(new TextDecoder().decode(fromB64url(p))) as { a: string; x: number };
    return typeof a === "string" && x > Date.now() ? a : null;
  } catch {
    return null;
  }
}

// /api/auth/* and /api/me, /api/ticket. `origin` is already checked against the allowed list.
export async function authRoute(req: Request, env: Env, path: string, origin: string | null): Promise<Response | null> {
  if (path === "/api/me") {
    const a = await sessionAccount(req, env);
    return a ? json(publicAccount(a)) : fail(401, "not signed in");
  }
  if (path === "/api/ticket") {
    if (req.method !== "POST") return fail(405, "method not allowed");
    const a = await sessionAccount(req, env);
    return a ? json({ ticket: await issueTicket(env, a.id) }) : fail(401, "not signed in");
  }
  if (!path.startsWith("/api/auth/")) return null;
  if (req.method !== "POST") return fail(405, "method not allowed");
  if (!origin) return fail(403, "origin not allowed");
  const { rpID } = rp(origin);
  const b = await body(req);
  const db = env.DB!;
  const w = await who(req, env);

  switch (path) {
    case "/api/auth/register/options": {
      const name = cleanAccountName(b.name);
      if (!name) return fail(400, "Pick a name of 3 to 16 letters or digits. Spaces, dots and dashes are fine inside it.");
      if (await limited(env, w, "reg", REGISTER_PER_HOUR)) return fail(429, "Too many new accounts from here this hour. Try again later.");
      const taken = await db.prepare(`SELECT 1 AS x FROM accounts WHERE name_key = ?`).bind(name.toLowerCase()).first();
      if (taken) return fail(409, "That name is taken. Try another.");
      const userID = crypto.getRandomValues(new Uint8Array(16));
      const options = await generateRegistrationOptions({
        rpName: "Tinyslam",
        rpID,
        userName: name,
        userID,
        attestationType: "none",
        authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
        timeout: CHALLENGE_MS,
      });
      const cid = await newChallenge(env, "reg", options.challenge, { name, id: b64url(userID) }, w);
      return json({ cid, options });
    }
    case "/api/auth/register/verify": {
      const ch = await takeChallenge(env, b.cid, "reg");
      if (!ch) return fail(400, "That sign-up expired. Start again.");
      const { name, id } = ch.data as { name: string; id: string };
      let v;
      try {
        v = await verifyRegistrationResponse({ response: b.response as RegistrationResponseJSON, expectedChallenge: ch.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: false });
      } catch (e) {
        return fail(400, `The passkey didn't check out: ${(e as Error).message}`);
      }
      if (!v.verified) return fail(400, "The passkey didn't check out.");
      const c = v.registrationInfo.credential;
      const now = Date.now();
      try {
        await db.batch([
          db.prepare(`INSERT INTO accounts (id, name, name_key, created_ms) VALUES (?, ?, ?, ?)`).bind(id, name, name.toLowerCase(), now),
          db.prepare(`INSERT INTO passkeys (id, account_id, public_key, counter, transports, created_ms) VALUES (?, ?, ?, ?, ?, ?)`).bind(c.id, id, b64url(c.publicKey), c.counter, JSON.stringify(c.transports ?? []), now),
        ]);
      } catch {
        return fail(409, "That name was taken a moment ago. Try another.");
      }
      const a = (await db.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(id).first<AccountRow>())!;
      return json({ token: await newSession(env, id), account: publicAccount(a) });
    }
    case "/api/auth/login/options": {
      if (await limited(env, w, "login", LOGIN_PER_HOUR)) return fail(429, "Too many sign-in attempts from here this hour. Try again later.");
      // No allowCredentials: the device offers its own passkeys for this site (discoverable).
      const options = await generateAuthenticationOptions({ rpID, userVerification: "preferred", timeout: CHALLENGE_MS });
      const cid = await newChallenge(env, "login", options.challenge, null, w);
      return json({ cid, options });
    }
    case "/api/auth/login/verify": {
      const ch = await takeChallenge(env, b.cid, "login");
      if (!ch) return fail(400, "That sign-in expired. Try again.");
      const resp = b.response as AuthenticationResponseJSON;
      const key = typeof resp?.id === "string" ? await db.prepare(`SELECT * FROM passkeys WHERE id = ?`).bind(resp.id).first<{ id: string; account_id: string; public_key: string; counter: number; transports: string }>() : null;
      if (!key) return fail(400, "This passkey isn't known here. Make an account first.");
      let v;
      try {
        v = await verifyAuthenticationResponse({
          response: resp,
          expectedChallenge: ch.challenge,
          expectedOrigin: origin,
          expectedRPID: rpID,
          credential: { id: key.id, publicKey: fromB64url(key.public_key), counter: key.counter, transports: JSON.parse(key.transports ?? "[]") },
          requireUserVerification: false,
        });
      } catch (e) {
        return fail(400, `The passkey didn't check out: ${(e as Error).message}`);
      }
      if (!v.verified) return fail(400, "The passkey didn't check out.");
      await db.prepare(`UPDATE passkeys SET counter = ? WHERE id = ?`).bind(v.authenticationInfo.newCounter, key.id).run();
      const a = (await db.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(key.account_id).first<AccountRow>())!;
      return json({ token: await newSession(env, a.id), account: publicAccount(a) });
    }
    case "/api/auth/logout": {
      const m = (req.headers.get("Authorization") ?? "").match(/^Bearer ([a-f0-9]{64})$/);
      if (m) await db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(await sha256(m[1])).run();
      return json({ ok: true });
    }
  }
  return fail(404, "not found");
}
