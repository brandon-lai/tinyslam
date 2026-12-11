/* eslint-disable @typescript-eslint/no-explicit-any -- it reads the JSON of the server under test loosely and checks it field by field */
// Phase 4 end to end against a running server (local wrangler dev or production):
//   ORIGIN=<web origin> npx tsx scripts/ranked-gate.ts <server-url> [play|forfeit]
// Checks every refusal, makes two accounts with software passkeys, signs one in again,
// queues both for ranked through the real matchmaker, plays the match (HUMAN-profile bots)
// or forfeits it (one player leaves), and reads the rating change back from the API.
import { playSeat } from "./bot-seat";
import { SoftPasskey } from "./soft-passkey";

const [base = "http://127.0.0.1:8790", mode = "forfeit"] = process.argv.slice(2);
const ORIGIN = process.env.ORIGIN ?? "http://localhost:5240";
const H = { Origin: ORIGIN, "content-type": "application/json" };
const out: Record<string, unknown> = { base, origin: ORIGIN, mode };
let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (!ok) failures++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail === undefined ? "" : ` ${JSON.stringify(detail)}`}`);
}

async function call(path: string, init: RequestInit & { token?: string } = {}) {
  const headers: Record<string, string> = { ...(init.method === "POST" ? H : { Origin: ORIGIN }), ...((init.headers as Record<string, string>) ?? {}) };
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  const r = await fetch(base + path, { ...init, headers });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> };
}
const post = (path: string, body: unknown, token?: string) => call(path, { method: "POST", body: JSON.stringify(body), token });

const hex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, "0")).join("");

async function register(name: string) {
  const pk = new SoftPasskey(ORIGIN);
  const o = await post("/api/auth/register/options", { name });
  if (o.status !== 200) throw new Error(`register options ${o.status} ${JSON.stringify(o.body)}`);
  const v = await post("/api/auth/register/verify", { cid: o.body.cid, response: pk.create(o.body.options) });
  if (v.status !== 200) throw new Error(`register verify ${v.status} ${JSON.stringify(v.body)}`);
  return { pk, name, token: v.body.token as string, account: v.body.account };
}

// Resolves to a socket-level outcome: the first message, or "refused" if it never opens.
function queueOnce(q: string): Promise<{ ws: WebSocket | null; first: any }> {
  return new Promise((resolve) => {
    const ws = new WebSocket(`${base.replace(/^http/, "ws")}/queue/ws?${q}`, { headers: { Origin: ORIGIN } } as unknown as string[]);
    let opened = false;
    ws.onopen = () => (opened = true);
    ws.onmessage = (e) => resolve({ ws, first: JSON.parse(String(e.data)) });
    ws.onerror = () => !opened && resolve({ ws: null, first: "refused" });
    ws.onclose = () => !opened && resolve({ ws: null, first: "refused" });
  });
}

// A queue socket that keeps every message, so a test can wait for a given type.
function watch(q: string) {
  const ws = new WebSocket(`${base.replace(/^http/, "ws")}/queue/ws?${q}`, { headers: { Origin: ORIGIN } } as unknown as string[]);
  const msgs: any[] = [];
  ws.onmessage = (e) => msgs.push(JSON.parse(String(e.data)));
  const next = (t: string, ms = 20_000) =>
    new Promise<any>((resolve, reject) => {
      const t0 = Date.now();
      const look = () => {
        const m = msgs.find((x) => x.t === t);
        if (m) return resolve(m);
        if (Date.now() - t0 > ms) return reject(new Error(`no "${t}" message; got ${JSON.stringify(msgs)}`));
        setTimeout(look, 50);
      };
      look();
    });
  return { ws, next };
}

function queueRanked(ticket: string, token: string): Promise<{ room: string; found: any }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${base.replace(/^http/, "ws")}/queue/ws?token=${token}&name=ignored&ranked=1&ticket=${encodeURIComponent(ticket)}`, { headers: { Origin: ORIGIN } } as unknown as string[]);
    let found: any = null;
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data));
      if (m.t === "found") {
        found = m;
        ws.send(JSON.stringify({ t: "accept" }));
      } else if (m.t === "go") resolve({ room: m.room, found });
      else if (m.t === "cooldown" || m.t === "error") reject(new Error(JSON.stringify(m)));
    };
    ws.onerror = () => reject(new Error("queue socket refused"));
  });
}

async function main() {
  // Refusals first: nothing that changes a rating or a result answers a client.
  check("GET /api/me without a session is 401", (await call("/api/me")).status === 401);
  check("POST /api/ticket without a session is 401", (await post("/api/ticket", {})).status === 401);
  check("POST /api/ticket with a made-up session is 401", (await post("/api/ticket", {}, "a".repeat(64))).status === 401);
  for (const p of ["/api/ratings", "/api/matches", "/api/admin", "/api/scores", "/api/calls", "/api/matches/x/result"]) {
    const r = await post(p, { rating: 3000, winner: 0 });
    check(`POST ${p} is refused`, r.status === 401 || r.status === 403, r.status);
  }
  const noOrigin = await fetch(base + "/api/auth/register/options", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Nobody Here" }) });
  check("sign-up without the web app's Origin is 403", noOrigin.status === 403, noOrigin.status);
  check("a reserved name is refused", (await post("/api/auth/register/options", { name: "admin" })).status === 400);
  const g1 = await queueOnce(`token=${hex(16)}&name=x&ranked=1`);
  check("ranked queue without a ticket is refused", g1.first === "refused", g1.first);
  const tampered = `${Buffer.from(JSON.stringify({ a: "someone", x: Date.now() + 60000 })).toString("base64url")}.${"A".repeat(43)}`;
  const g2 = await queueOnce(`token=${hex(16)}&name=x&ranked=1&ticket=${tampered}`);
  check("ranked queue with a forged ticket is refused", g2.first === "refused", g2.first);
  const g3 = await queueOnce(`token=${hex(16)}&name=x&ranked=0`);
  check("a guest can still queue casual", g3.first?.t === "queued", g3.first);
  g3.ws?.close();

  // Declining a found match: two minutes out of the queue, and the other player keeps their place.
  const dTok = hex(16);
  const d1 = watch(`token=${dTok}&name=x&ranked=0`);
  const d2 = watch(`token=${hex(16)}&name=y&ranked=0`);
  await Promise.all([d1.next("found"), d2.next("found")]);
  d1.ws.send(JSON.stringify({ t: "decline" }));
  const [cd1] = await Promise.all([d1.next("cooldown"), d2.next("requeued")]);
  check("declining a found match costs 2 minutes; the other player is requeued", cd1.ms === 120_000, cd1);
  const again = await queueOnce(`token=${dTok}&name=x&ranked=0`);
  check("the decliner can't queue again until the 2 minutes are up", again.first?.t === "cooldown" && again.first.ms > 110_000, again.first);
  d2.ws.close();
  again.ws?.close();

  // Two accounts, one signed in again with its passkey.
  const tag = hex(2);
  const A = await register(`Gate ${tag} A`);
  const B = await register(`Gate ${tag} B`);
  check("sign-up returns a session and placement 0/10", !!A.token && A.account.placement === "Placement 0/10", A.account);
  const dup = await post("/api/auth/register/options", { name: A.name.toUpperCase() });
  check("the same name can't be taken twice", dup.status === 409, dup.status);
  const lo = await post("/api/auth/login/options", {});
  const assertion = A.pk.get(lo.body.options);
  const lv = await post("/api/auth/login/verify", { cid: lo.body.cid, response: assertion });
  check("sign-in with the passkey works", lv.status === 200 && lv.body.account.name === A.name, lv.status);
  const replay = await post("/api/auth/login/verify", { cid: lo.body.cid, response: assertion });
  check("a replayed sign-in is refused", replay.status === 400, replay.status);
  const me = await call("/api/me", { token: lv.body.token });
  check("/api/me answers with the new session", me.status === 200 && me.body.name === A.name);

  // Ranked through the real matchmaker.
  const tA = (await post("/api/ticket", {}, A.token)).body.ticket as string;
  const tB = (await post("/api/ticket", {}, B.token)).body.ticket as string;
  const seatA = hex(16);
  const seatB = hex(16);
  const t0 = Date.now();
  const [qa, qb] = await Promise.all([queueRanked(tA, seatA), queueRanked(tB, seatB)]);
  check("both found each other and got the same court", qa.room === qb.room, { room: qa.room, waitMs: Date.now() - t0 });
  check("the found message shows the opponent's account name", qa.found.opp.name === B.name || qa.found.opp.name === A.name, qa.found.opp);
  const mk = (u: string) => new WebSocket(u, { headers: { Origin: ORIGIN } } as unknown as string[]);
  const t1 = Date.now();
  let resA: any;
  let resB: any = null;
  if (mode === "play") {
    [resA, resB] = await Promise.all([
      playSeat({ base, room: qa.room, token: seatA, name: A.name, cpuSeed: 11, oneWay: 60, jitter: 20, makeWs: mk }),
      playSeat({ base, room: qb.room, token: seatB, name: B.name, cpuSeed: 12, oneWay: 60, jitter: 20, makeWs: mk }),
    ]);
  } else {
    // B joins, then leaves for good; after the 30 s window A wins by forfeit.
    const wsB = mk(`${base.replace(/^http/, "ws")}/room/${qb.room}/ws?token=${seatB}&name=x&archetype=baseliner`);
    setTimeout(() => wsB.close(1000, "leaving"), 4000);
    resA = await playSeat({ base, room: qa.room, token: seatA, name: A.name, cpuSeed: 11, oneWay: 60, jitter: 20, makeWs: mk });
  }
  out.match = { ms: Date.now() - t1, points: resA.points, desyncs: resA.desyncs + (resB?.desyncs ?? 0), winner: resA.winner, reason: resA.reason, ratings: resA.ratings, seat: resA.seat };
  check(`the match ended (${resA.reason})`, mode === "play" ? resA.reason === "played" : resA.reason === "forfeit", out.match);
  check("the end message carries both rating changes", !!resA.ratings && resA.ratings.after.length === 2, resA.ratings);
  if (resB) check("both clients saw the same rating change", JSON.stringify(resA.ratings) === JSON.stringify(resB.ratings));
  const meA = (await call("/api/me", { token: A.token })).body;
  const meB = (await call("/api/me", { token: B.token })).body;
  out.after = { A: meA, B: meB };
  check("both accounts show placement 1/10", meA.placement === "Placement 1/10" && meB.placement === "Placement 1/10", [meA.placement, meB.placement]);
  check("wins and losses add up", meA.wins + meB.wins === 1 && meA.losses + meB.losses === 1);
  const prof = await call(`/api/profile/${encodeURIComponent(A.name)}`);
  check("the profile lists the match", prof.status === 200 && prof.body.recent.length === 1, prof.body.recent);
  check("the ladder answers for a signed-in player", (await call("/api/ladder", { token: A.token })).body.rows?.some((r: any) => r.you));
  check("the leaderboard answers", (await call("/api/leaderboard")).status === 200);
  if (mode === "forfeit") {
    const q = await post("/api/ticket", {}, B.token);
    check("one quit is free: the quitter can queue again", q.status === 200 && meB.cooldownMs === 0, meB.cooldownMs);
  }
  await post("/api/auth/logout", {}, A.token);
  check("signing out ends the session", (await call("/api/me", { token: A.token })).status === 401);
  out.failures = failures;
  console.log(JSON.stringify(out));
  process.exit(failures ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
