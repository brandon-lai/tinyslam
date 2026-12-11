// The matchmaker: one Durable Object holding the queue in its own SQLite storage (this
// replaces the Redis rating-band queue in the PRD's architecture figure). Pairing rules
// live in net/matchmaker.ts so the population simulation tests the same code.
import { DurableObject } from "cloudflare:workers";
import { ACCEPT_WINDOW_MS, DECLINE_TIMEOUT_MS, pairQueue, type Seeker } from "../../net/matchmaker";
import { SURFACES } from "../../sim/constants";
import type { Env } from "./env";
import { sanitizeName, type RoomInit } from "./room";

interface Offer {
  id: string;
  room: string;
  seekers: [Seeker, Seeker];
  names: [string, string];
  accepted: Set<string>;
  deadline: number;
  crossRegion: boolean;
  init: RoomInit;
}

type MmText =
  | { t: "queued"; since: number; ranked: boolean }
  | { t: "found"; opp: { name: string; rating?: number; placement?: boolean }; surface: string; crossRegion: boolean; acceptMs: number }
  | { t: "go"; room: string }
  | { t: "requeued" }
  | { t: "cooldown"; ms: number; reason: string }
  | { t: "error"; message: string };

export function randomId(bytes = 8): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map((x) => x.toString(32).padStart(2, "0")).join("").slice(0, bytes * 2);
}

function randomInt(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] | 0;
}

export class Matchmaker extends DurableObject<Env> {
  private sockets = new Map<string, WebSocket>();
  private names = new Map<string, string>();
  // Ranked accounts still in placement show "Placement" instead of a number (PRD).
  private placed = new Map<string, boolean>();
  private offers = new Map<string, Offer>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private stats = { queued: 0, paired: 0, accepted: 0, declined: 0 };

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    sql.exec(`CREATE TABLE IF NOT EXISTS queue (id TEXT PRIMARY KEY, rating REAL NOT NULL, region TEXT NOT NULL, ranked INTEGER NOT NULL, since INTEGER NOT NULL)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS meetings (a TEXT NOT NULL, b TEXT NOT NULL, at INTEGER NOT NULL)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS cooldowns (id TEXT PRIMARY KEY, until INTEGER NOT NULL, reason TEXT NOT NULL)`);
    // Sockets don't survive an eviction, so neither does a queue entry.
    sql.exec(`DELETE FROM queue`);
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.endsWith("/health")) {
      const n = this.ctx.storage.sql.exec(`SELECT COUNT(*) AS n FROM queue`).one().n;
      return Response.json({ queue: n, offers: this.offers.size, sockets: this.sockets.size, ...this.stats });
    }
    if (req.headers.get("Upgrade") !== "websocket") return new Response("expected websocket", { status: 426 });
    const token = url.searchParams.get("token") ?? "";
    if (!/^[a-f0-9]{32}$/.test(token)) return Response.json({ error: "bad token" }, { status: 400 });
    const ranked = url.searchParams.get("ranked") === "1";
    const accountId = req.headers.get("x-ts-account"); // set by the Worker after checking the session
    const rating = Number(req.headers.get("x-ts-rating") ?? "1200");
    if (ranked && !accountId) return Response.json({ error: "ranked needs a signed-in account" }, { status: 401 });
    const id = ranked ? `a:${accountId}` : `g:${token}`;
    const name = ranked ? decodeURIComponent(req.headers.get("x-ts-name") ?? "Player") : sanitizeName(url.searchParams.get("name"));
    const quitMs = Number(req.headers.get("x-ts-cooldown-ms") ?? "0");
    const region = (req.headers.get("x-ts-region") ?? "XX").slice(0, 8);
    const pair = new WebSocketPair();
    const ws = pair[1];
    ws.accept();
    (ws as unknown as { binaryType: string }).binaryType = "arraybuffer";
    const now = Date.now();
    const cd = this.ctx.storage.sql.exec<{ until: number; reason: string }>(`SELECT until, reason FROM cooldowns WHERE id = ?`, id).toArray()[0];
    if (quitMs > 0) {
      this.say(ws, { t: "cooldown", ms: quitMs, reason: "left ranked matches early" });
      ws.close(1000, "cooldown");
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    if (cd && cd.until > now) {
      this.say(ws, { t: "cooldown", ms: cd.until - now, reason: cd.reason });
      ws.close(1000, "cooldown");
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    const prev = this.sockets.get(id);
    if (prev) {
      try {
        prev.close(4000, "queued from another tab");
      } catch {}
    }
    this.sockets.set(id, ws);
    this.names.set(id, name);
    this.placed.set(id, ranked && req.headers.get("x-ts-placed") === "1");
    (ws as unknown as { token: string }).token = token;
    this.ctx.storage.sql.exec(`INSERT OR REPLACE INTO queue (id, rating, region, ranked, since) VALUES (?, ?, ?, ?, ?)`, id, rating, region, ranked ? 1 : 0, now);
    this.stats.queued++;
    ws.addEventListener("message", (ev) => this.onMessage(id, ws, ev.data));
    ws.addEventListener("close", () => this.onClose(id, ws));
    ws.addEventListener("error", () => this.onClose(id, ws));
    this.say(ws, { t: "queued", since: now, ranked });
    if (!this.timer) this.timer = setInterval(() => void this.tick(), 1000);
    void this.tick();
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  private say(ws: WebSocket | undefined, m: MmText): void {
    try {
      ws?.send(JSON.stringify(m));
    } catch {}
  }

  private seekers(): Seeker[] {
    return this.ctx.storage.sql
      .exec<{ id: string; rating: number; region: string; ranked: number; since: number }>(`SELECT id, rating, region, ranked, since FROM queue`)
      .toArray()
      .map((r) => ({ id: r.id, rating: r.rating, region: r.region, ranked: r.ranked === 1, since: r.since }));
  }

  private meetings = (a: string, b: string): number => {
    const since = Date.now() - 3600_000;
    const [x, y] = a < b ? [a, b] : [b, a];
    return this.ctx.storage.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM meetings WHERE a = ? AND b = ? AND at > ?`, x, y, since).one().n;
  };

  private async tick(): Promise<void> {
    const now = Date.now();
    const sql = this.ctx.storage.sql;
    sql.exec(`DELETE FROM meetings WHERE at < ?`, now - 3600_000);
    sql.exec(`DELETE FROM cooldowns WHERE until < ?`, now);
    for (const o of [...this.offers.values()]) if (now > o.deadline) this.resolve(o, o.seekers.map((s) => s.id).filter((x) => !o.accepted.has(x)));
    for (const { a, b, crossRegion } of pairQueue(this.seekers(), now, this.meetings)) {
      sql.exec(`DELETE FROM queue WHERE id IN (?, ?)`, a.id, b.id);
      this.stats.paired++;
      const seed = randomInt();
      const ranked = a.ranked;
      const init: RoomInit = {
        mode: ranked ? "ranked" : "casual",
        format: ranked ? "ranked" : "short",
        surface: SURFACES[(seed >>> 3) % 3],
        time: (["day", "day", "dusk", "night"] as const)[(seed >>> 7) & 3],
        weather: ((seed >>> 11) & 7) < 2 ? "rain" : "dry",
        seed,
        createdMs: now,
      };
      const o: Offer = { id: randomId(), room: randomId(), seekers: [a, b], names: [this.names.get(a.id) ?? "Player", this.names.get(b.id) ?? "Player"], accepted: new Set(), deadline: now + ACCEPT_WINDOW_MS, crossRegion, init };
      this.offers.set(o.id, o);
      for (const k of [0, 1]) {
        const opp = o.seekers[1 - k];
        this.say(this.sockets.get(o.seekers[k].id), { t: "found", opp: { name: o.names[1 - k], rating: ranked && this.placed.get(opp.id) ? Math.round(opp.rating) : undefined, placement: ranked && !this.placed.get(opp.id) }, surface: init.surface, crossRegion, acceptMs: ACCEPT_WINDOW_MS });
      }
    }
    if (this.sockets.size === 0 && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private offerOf(id: string): Offer | undefined {
    for (const o of this.offers.values()) if (o.seekers.some((s) => s.id === id)) return o;
    return undefined;
  }

  private onMessage(id: string, ws: WebSocket, data: unknown): void {
    if (this.sockets.get(id) !== ws || typeof data !== "string" || data.length > 200) return;
    let m: { t?: string };
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    const o = this.offerOf(id);
    if (!o) return;
    if (m.t === "accept") {
      o.accepted.add(id);
      if (o.accepted.size === 2) void this.go(o);
    } else if (m.t === "decline") this.resolve(o, [id]);
  }

  private resolve(o: Offer, decliners: string[]): void {
    this.offers.delete(o.id);
    const now = Date.now();
    for (const s of o.seekers) {
      const ws = this.sockets.get(s.id);
      if (decliners.includes(s.id)) {
        this.stats.declined++;
        this.ctx.storage.sql.exec(`INSERT OR REPLACE INTO cooldowns (id, until, reason) VALUES (?, ?, ?)`, s.id, now + DECLINE_TIMEOUT_MS, "declined a match");
        this.say(ws, { t: "cooldown", ms: DECLINE_TIMEOUT_MS, reason: "declined a match" });
        try {
          ws?.close(1000, "declined");
        } catch {}
        this.sockets.delete(s.id);
      } else if (ws) {
        // The other player keeps their place in the queue.
        this.ctx.storage.sql.exec(`INSERT OR REPLACE INTO queue (id, rating, region, ranked, since) VALUES (?, ?, ?, ?, ?)`, s.id, s.rating, s.region, s.ranked ? 1 : 0, s.since);
        this.say(ws, { t: "requeued" });
      }
    }
  }

  private async go(o: Offer): Promise<void> {
    this.offers.delete(o.id);
    this.stats.accepted++;
    const [a, b] = o.seekers;
    const tok = (s: Seeker) => ((this.sockets.get(s.id) as unknown as { token?: string }) ?? {}).token ?? "";
    const init: RoomInit = {
      ...o.init,
      seats: [
        { token: tok(a), name: o.names[0], accountId: a.ranked ? a.id.slice(2) : undefined, rating: a.ranked && this.placed.get(a.id) ? Math.round(a.rating) : undefined },
        { token: tok(b), name: o.names[1], accountId: b.ranked ? b.id.slice(2) : undefined, rating: b.ranked && this.placed.get(b.id) ? Math.round(b.rating) : undefined },
      ],
    };
    const stub = this.env.ROOM.get(this.env.ROOM.idFromName(o.room));
    const r = await stub.fetch(`https://room/room/${o.room}/init`, { method: "POST", body: JSON.stringify(init) });
    if (!r.ok) {
      for (const s of o.seekers) this.say(this.sockets.get(s.id), { t: "error", message: "Couldn't open a court. Try again." });
      return;
    }
    const [x, y] = a.id < b.id ? [a.id, b.id] : [b.id, a.id];
    this.ctx.storage.sql.exec(`INSERT INTO meetings (a, b, at) VALUES (?, ?, ?)`, x, y, Date.now());
    for (const s of o.seekers) {
      const ws = this.sockets.get(s.id);
      this.say(ws, { t: "go", room: o.room });
      this.sockets.delete(s.id);
      try {
        ws?.close(1000, "match found");
      } catch {}
    }
  }

  private onClose(id: string, ws: WebSocket): void {
    if (this.sockets.get(id) !== ws) return;
    this.sockets.delete(id);
    this.ctx.storage.sql.exec(`DELETE FROM queue WHERE id = ?`, id);
    const o = this.offerOf(id);
    // Leaving after a match is found counts as declining it.
    if (o) this.resolve(o, [id]);
  }
}
