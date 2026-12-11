// One Durable Object per match room. It owns the authoritative sim (RoomCore), scoring,
// line calls and the result; clients only send inputs.
import { DurableObject } from "cloudflare:workers";
import { RoomCore } from "../../net/room";
import { decodeClient, encodePong, PROTOCOL, RECONNECT_S, type PlayerInfo, type ServerText } from "../../net/protocol";
import { ARCHETYPE_IDS, SURFACES, type ArchetypeId, type Surface } from "../../sim/constants";
import type { MatchConfig, Mode, PlayerStats, TimeOfDay, Weather } from "../../sim/match";
import type { FormatId } from "../../sim/rules";
import type { Env } from "./env";
import { recordMatch } from "./results";

export interface RoomInit {
  mode: Extract<Mode, "casual" | "private" | "ranked">;
  format: FormatId;
  surface: Surface;
  time: TimeOfDay;
  weather: Weather;
  seed: number;
  // Seats bound in advance (queue matches); a private room fills seats as people join.
  seats?: [SeatInit, SeatInit];
  createdMs: number;
}

export interface SeatInit {
  token: string; // a secret the client holds; it is how a reconnect gets its seat back
  name: string;
  accountId?: string;
  rating?: number;
}

interface Seat extends SeatInit {
  archetype: ArchetypeId;
  lefty: boolean;
}

const MAX_MSGS_PER_S = 200; // inputs are 60/s and pings 2/s; anything above is abuse

export function sanitizeName(raw: string | null): string {
  const s = (raw ?? "").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 16);
  return s || "Player";
}

export class Room extends DurableObject<Env> {
  private init: RoomInit | null = null;
  private seats: (Seat | null)[] = [null, null];
  private sockets: (WebSocket | null)[] = [null, null];
  private core: RoomCore | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private rate = [
    { at: 0, n: 0 },
    { at: 0, n: 0 },
  ];
  private counters = { received: 0, rejected: 0, applied: 0, blobs: 0, connects: 0 };
  private result: unknown = null;

  private async load(): Promise<void> {
    if (this.init) return;
    this.init = (await this.ctx.storage.get<RoomInit>("init")) ?? null;
    this.result = (await this.ctx.storage.get("result")) ?? null;
    if (this.init?.seats) this.seats = this.init.seats.map((s) => ({ ...s, archetype: "baseliner" as ArchetypeId, lefty: false }));
  }

  async fetch(req: Request): Promise<Response> {
    await this.load();
    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/room\/[^/]+/, "");
    if (path === "/init" && req.method === "POST") {
      if (this.init) return Response.json({ error: "exists" }, { status: 409 });
      const init = (await req.json()) as RoomInit;
      this.init = init;
      await this.ctx.storage.put("init", init);
      if (init.seats) this.seats = init.seats.map((s) => ({ ...s, archetype: "baseliner" as ArchetypeId, lefty: false }));
      return Response.json({ ok: true });
    }
    if (!this.init) return Response.json({ error: "no such room" }, { status: 404 });
    if (path === "/health") return Response.json(this.health());
    if (path === "" || path === "/") return Response.json(this.publicInfo());
    if (path === "/ws") {
      if (req.headers.get("Upgrade") !== "websocket") return new Response("expected websocket", { status: 426 });
      return this.join(url);
    }
    return new Response("not found", { status: 404 });
  }

  private publicInfo() {
    const i = this.init!;
    return {
      mode: i.mode,
      format: i.format,
      surface: i.surface,
      time: i.time,
      weather: i.weather,
      players: this.players(),
      started: !!this.core,
      ended: this.result ? true : false,
    };
  }

  private players(): [PlayerInfo, PlayerInfo] {
    const p = (k: number): PlayerInfo => ({ name: this.seats[k]?.name ?? "Waiting…", rating: this.seats[k]?.rating, connected: !!this.sockets[k] });
    return [p(0), p(1)];
  }

  health() {
    return {
      room: this.ctx.id.toString().slice(0, 12),
      mode: this.init?.mode,
      connected: this.sockets.map((s) => !!s),
      packets: this.counters,
      core: this.core?.health() ?? null,
      ended: this.core?.ended ?? null,
    };
  }

  private join(url: URL): Response {
    const token = url.searchParams.get("token") ?? "";
    if (!/^[a-f0-9]{32}$/.test(token)) return Response.json({ error: "bad token" }, { status: 400 });
    if (this.result) return Response.json({ error: "this match is over" }, { status: 410 });
    let seat = this.seats.findIndex((s) => s?.token === token);
    const arche = url.searchParams.get("archetype") as ArchetypeId;
    const archetype = ARCHETYPE_IDS.includes(arche) ? arche : "baseliner";
    const lefty = url.searchParams.get("lefty") === "1";
    if (seat < 0) {
      if (this.init!.seats) return Response.json({ error: "this room is for two other players" }, { status: 403 });
      seat = this.seats.findIndex((s) => s === null);
      if (seat < 0) return Response.json({ error: "room full" }, { status: 403 });
      this.seats[seat] = { token, name: sanitizeName(url.searchParams.get("name")), archetype, lefty };
    } else if (!this.core) {
      // Loadout can still change until the match starts.
      this.seats[seat] = { ...this.seats[seat]!, archetype, lefty, name: this.init!.seats ? this.seats[seat]!.name : sanitizeName(url.searchParams.get("name")) };
    }
    const pair = new WebSocketPair();
    const ws = pair[1];
    ws.accept();
    // Newer compatibility dates deliver binary frames as Blob; ask for ArrayBuffer.
    (ws as unknown as { binaryType: string }).binaryType = "arraybuffer";
    const old = this.sockets[seat];
    this.sockets[seat] = ws;
    if (old) {
      try {
        old.close(4000, "replaced by a new connection");
      } catch {}
    }
    this.counters.connects++;
    const s = seat;
    ws.addEventListener("message", (ev) => void this.onMessage(s, ws, ev.data));
    ws.addEventListener("close", () => this.onClose(s, ws));
    ws.addEventListener("error", () => this.onClose(s, ws));
    this.onJoin(seat);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  private onJoin(seat: number): void {
    const now = Date.now();
    if (!this.core && this.seats[0] && this.seats[1] && this.sockets[0] && this.sockets[1]) this.start(now);
    if (this.core) {
      this.core.setConnected(seat, true, now);
      if (!this.timer) this.timer = setInterval(() => this.loop(), 16);
      // Everyone gets a fresh welcome so a reconnect and the start share one path.
      for (const k of [0, 1]) if (this.sockets[k] && (k === seat || this.core.s.tick === 0)) this.welcome(k);
    }
    this.presence();
  }

  private start(now: number): void {
    const i = this.init!;
    const cfg: MatchConfig = {
      seed: i.seed,
      format: i.format,
      surface: i.surface,
      time: i.time,
      weather: i.weather,
      mode: i.mode,
      players: [0, 1].map((k) => ({ name: this.seats[k]!.name, archetype: this.seats[k]!.archetype, lefty: this.seats[k]!.lefty })) as MatchConfig["players"],
      firstServer: i.seed & 1,
    };
    this.core = new RoomCore(cfg, {
      send: (seat, data) => this.send(seat, data),
      onEnd: (winner, reason, s, rec) => void this.end(winner, reason, s.score, rec.log(), s.stats),
    });
    this.core.setConnected(0, true, now);
    this.core.setConnected(1, true, now);
  }

  private welcome(seat: number): void {
    const c = this.core!;
    const m: ServerText = { t: "welcome", v: PROTOCOL, seat, cfg: c.cfg, log: c.rec.log(), serverMs: c.clockMs(Date.now()), players: this.players(), ranked: this.init!.mode === "ranked" };
    this.sockets[seat]?.send(JSON.stringify(m));
  }

  private presence(): void {
    const c = this.core;
    const now = Date.now();
    const m: ServerText = {
      t: "presence",
      players: this.players(),
      reconnectBy: c?.reconnectBy() != null ? c.reconnectBy()! - now : null, // ms from now
      startsAtMs: c ? -c.clockMs(now) : null,
    };
    this.send(-1, JSON.stringify(m));
  }

  private send(seat: number, data: ArrayBuffer | string): void {
    for (const k of seat < 0 ? [0, 1] : [seat]) {
      const ws = this.sockets[k];
      if (!ws) continue;
      try {
        ws.send(data);
      } catch {}
    }
  }

  private loop(): void {
    const c = this.core;
    if (!c) return;
    c.advance(Date.now());
    if (c.ended && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async onMessage(seat: number, ws: WebSocket, data: unknown): Promise<void> {
    if (this.sockets[seat] !== ws) return;
    this.counters.received++;
    const now = Date.now();
    const r = this.rate[seat];
    if (now - r.at >= 1000) {
      r.at = now;
      r.n = 0;
    }
    if (++r.n > MAX_MSGS_PER_S) {
      this.counters.rejected++;
      return;
    }
    let buf: ArrayBuffer | null = null;
    if (data instanceof ArrayBuffer) buf = data;
    else if (typeof Blob !== "undefined" && data instanceof Blob) {
      this.counters.blobs++;
      buf = await data.arrayBuffer();
    }
    if (!buf) {
      // Text frames carry nothing a client may say during a match.
      this.counters.rejected++;
      return;
    }
    const m = decodeClient(buf);
    if (!m || !this.core) {
      this.counters.rejected++;
      return;
    }
    if (m.t === "ping") {
      ws.send(encodePong(m.clientT, this.core.clockMs(Date.now())));
      return;
    }
    const before = this.core.stats[seat].rejected;
    this.core.onInput(seat, m.tick, m.inp, Date.now());
    if (this.core.stats[seat].rejected > before) this.counters.rejected++;
    else this.counters.applied++;
    this.core.advance(Date.now());
  }

  private onClose(seat: number, ws: WebSocket): void {
    if (this.sockets[seat] !== ws) return;
    this.sockets[seat] = null;
    const c = this.core;
    if (c && !c.ended) {
      c.setConnected(seat, false, Date.now());
      this.presence();
    } else if (!c && !this.init!.seats) {
      // Before the start a private seat frees up again.
      this.seats[seat] = null;
      this.presence();
    }
  }

  private async end(winner: number, reason: "played" | "forfeit", score: unknown, log: unknown, stats: PlayerStats[]): Promise<void> {
    if (this.result) return;
    const c = this.core!;
    const res = {
      winner,
      reason,
      score,
      ticks: c.s.tick,
      cfg: c.cfg,
      log, // the input log and seed: enough to replay the whole match later (Phase 5)
      flags: [c.suspicious(0), c.suspicious(1)],
      stats,
      endedMs: Date.now(),
    };
    this.result = res;
    await this.ctx.storage.put("result", res);
    let ratings: Extract<ServerText, { t: "end" }>["ratings"];
    try {
      ratings = await recordMatch(this.env, this.ctx.id.toString(), this.init!, this.seats as Seat[], res);
      if (ratings) {
        this.result = { ...res, ratings };
        await this.ctx.storage.put("result", this.result);
      }
    } catch (e) {
      console.error("recordMatch failed", e);
    }
    const m: ServerText = { t: "end", winner, reason, ratings };
    this.send(-1, JSON.stringify(m));
    // Leave the sockets open a moment for the post-match screen, then let the room rest.
    await this.ctx.storage.setAlarm(Date.now() + 60_000);
  }

  async alarm(): Promise<void> {
    for (const k of [0, 1]) {
      try {
        this.sockets[k]?.close(1000, "match over");
      } catch {}
      this.sockets[k] = null;
    }
  }
}

export const RECONNECT_MS = RECONNECT_S * 1000;
