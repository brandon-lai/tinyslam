// Tinyslam match server: a Cloudflare Worker in front of two Durable Object classes,
// one Room per match and one Matchmaker.
import { ARCHETYPE_IDS, SURFACES, type Surface } from "../../sim/constants";
import type { TimeOfDay, Weather } from "../../sim/match";
import type { FormatId } from "../../sim/rules";
import { PLACEMENT_MATCHES } from "../../net/rating";
import { readRoute } from "./api";
import { authRoute, checkTicket, quitCooldownMs, type AccountRow } from "./auth";
import type { Env } from "./env";
import { Matchmaker, randomId } from "./matchmaker";
import { Room, type RoomInit } from "./room";

export { Matchmaker, Room };

const DEFAULT_ORIGINS = ["https://tinyslam.vercel.app", "http://localhost:5240", "http://127.0.0.1:5240"];

function allowedOrigin(req: Request, env: Env): string | null {
  const o = req.headers.get("Origin");
  if (!o) return null;
  const list = env.ORIGINS ? env.ORIGINS.split(",").map((s) => s.trim()) : DEFAULT_ORIGINS;
  // Preview deploys of this project only: the team slug is Vercel's, nobody else can take it.
  const preview = /^https:\/\/tinyslam-[a-z0-9-]+-brandon-lais-projects\.vercel\.app$/.test(o);
  return list.includes(o) || preview ? o : null;
}

function cors(res: Response, origin: string | null): Response {
  if (!origin) return res;
  const h = new Headers(res.headers);
  h.set("Access-Control-Allow-Origin", origin);
  h.set("Access-Control-Allow-Credentials", "true");
  h.set("Access-Control-Allow-Headers", "content-type, authorization");
  h.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  h.set("Vary", "Origin");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h, webSocket: (res as unknown as { webSocket?: WebSocket }).webSocket ?? null } as ResponseInit);
}

function pick<T extends string>(v: unknown, opts: readonly T[], dflt: T): T {
  return opts.includes(v as T) ? (v as T) : dflt;
}

const ROOM_ID = /^[a-z0-9]{8,24}$/;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const origin = allowedOrigin(req, env);
    const p = url.pathname;
    if (req.method === "OPTIONS") return cors(new Response(null, { status: origin ? 204 : 403 }), origin);

    if (p === "/version") return cors(Response.json({ sha: env.VERSION ?? "dev" }), origin);
    if (p === "/health") {
      const room = url.searchParams.get("room");
      if (room && ROOM_ID.test(room)) return cors(await env.ROOM.get(env.ROOM.idFromName(room)).fetch(`https://room/room/${room}/health`), origin);
      const mm = (await (await env.MM.get(env.MM.idFromName("global")).fetch("https://mm/health")).json()) as object;
      return cors(Response.json({ ok: true, sha: env.VERSION ?? "dev", matchmaker: mm, rooms: "per-room counters at /health?room=<id>" }), origin);
    }

    // Browsers send Origin on WebSocket upgrades and cross-site fetches; only the web app
    // may open rooms or sockets. (Headless bots set Origin explicitly.)
    const isWs = req.headers.get("Upgrade") === "websocket";
    if ((isWs || req.method === "POST") && !origin) return Response.json({ error: "origin not allowed" }, { status: 403 });

    if (p === "/api/rooms" && req.method === "POST") {
      let body: Record<string, unknown> = {};
      try {
        body = (await req.json()) as Record<string, unknown>;
      } catch {}
      const seed = crypto.getRandomValues(new Uint32Array(1))[0] | 0;
      const init: RoomInit = {
        mode: "private",
        format: pick<FormatId>(body.format, ["ranked", "short", "full"], "short"),
        surface: pick<Surface>(body.surface, SURFACES, "hard"),
        time: pick<TimeOfDay>(body.time, ["day", "dusk", "night"], "day"),
        weather: pick<Weather>(body.weather, ["dry", "rain"], "dry"),
        seed,
        createdMs: Date.now(),
      };
      const id = randomId(6);
      const r = await env.ROOM.get(env.ROOM.idFromName(id)).fetch(`https://room/room/${id}/init`, { method: "POST", body: JSON.stringify(init) });
      if (!r.ok) return cors(Response.json({ error: "couldn't create the room" }, { status: 500 }), origin);
      return cors(Response.json({ id, ...init, seed: undefined }), origin);
    }

    const m = p.match(/^\/(?:api\/)?rooms?\/([a-z0-9]+)(\/ws)?$/);
    if (m && ROOM_ID.test(m[1])) {
      const stub = env.ROOM.get(env.ROOM.idFromName(m[1]));
      if (m[2]) {
        if (!isWs) return new Response("expected websocket", { status: 426 });
        return stub.fetch(new Request(`https://room/room/${m[1]}/ws${url.search}`, req));
      }
      if (req.method !== "GET") return cors(Response.json({ error: "method not allowed" }, { status: 405 }), origin);
      return cors(await stub.fetch(`https://room/room/${m[1]}`), origin);
    }

    if (p === "/queue/ws") {
      if (!isWs) return new Response("expected websocket", { status: 426 });
      const h = new Headers();
      for (const [k, v] of req.headers) if (!k.toLowerCase().startsWith("x-ts-")) h.set(k, v);
      const cf = (req as unknown as { cf?: { continent?: string } }).cf;
      const region = cf?.continent ?? "XX";
      h.set("x-ts-region", region);
      // Ranked: the ticket (from POST /api/ticket with a session) names the account. The
      // Matchmaker trusts only these x-ts-* headers, and any a client sent are dropped above.
      if (url.searchParams.get("ranked") === "1") {
        const id = env.DB ? await checkTicket(env, url.searchParams.get("ticket")) : null;
        const a = id ? await env.DB!.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(id).first<AccountRow>() : null;
        if (a) {
          if (a.region !== region) await env.DB!.prepare(`UPDATE accounts SET region = ? WHERE id = ?`).bind(region, a.id).run();
          h.set("x-ts-account", a.id);
          h.set("x-ts-rating", String(a.rating));
          h.set("x-ts-placed", a.matches >= PLACEMENT_MATCHES ? "1" : "0");
          h.set("x-ts-name", encodeURIComponent(a.name));
          const cd = quitCooldownMs(a.quits, a.last_quit_ms, Date.now());
          if (cd > 0) h.set("x-ts-cooldown-ms", String(cd));
        }
      }
      const u = new URL(req.url);
      u.searchParams.delete("ticket");
      return env.MM.get(env.MM.idFromName("global")).fetch(new Request(u.toString(), { headers: h }));
    }

    // Clients only ever send inputs over a room socket. There is no route that accepts a
    // score, a line call or a rating from a client.
    if (/^\/api\/(matches|ratings|admin|scores?|calls?)/.test(p)) return cors(Response.json({ error: "not allowed" }, { status: 403 }), origin);

    if (p.startsWith("/api/")) {
      if (!env.DB || !env.TICKET_SECRET) return cors(Response.json({ error: "Accounts aren't set up on this server." }, { status: 503 }), origin);
      const r = (await authRoute(req, env, p, origin)) ?? (await readRoute(req, env, url));
      if (r) return cors(r, origin);
    }
    void ARCHETYPE_IDS;
    return cors(Response.json({ error: "not found" }, { status: 404 }), origin);
  },
} satisfies ExportedHandler<Env>;
