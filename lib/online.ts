// Where the match server lives and how a browser talks to it. Without
// NEXT_PUBLIC_SERVER_URL every online mode says it is unavailable and the club still plays.
import { NetClient, type NetHooks } from "@/net/client";
import type { ArchetypeId } from "@/sim/constants";

export const SERVER_URL = (process.env.NEXT_PUBLIC_SERVER_URL ?? "").replace(/\/$/, "");
export const hasServer = SERVER_URL !== "";

export function newToken(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export function wsUrl(path: string, q: Record<string, string>): string {
  const u = new URL(SERVER_URL + path);
  u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
  for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
  return u.toString();
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(SERVER_URL + path, { ...init, credentials: "include", headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const body = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(body.error ?? `The server answered ${r.status}.`);
  return body;
}

// The seat token for a room lives in sessionStorage, so a reload or a dropped connection
// rejoins the same seat inside the 30 s window.
const seatKey = (room: string) => `tinyslam.seat.${room}`;
export function seatToken(room: string): string | null {
  try {
    return sessionStorage.getItem(seatKey(room));
  } catch {
    return null;
  }
}
export function saveSeatToken(room: string, token: string): void {
  try {
    sessionStorage.setItem(seatKey(room), token);
  } catch {}
}

export interface Loadout {
  name: string;
  archetype: ArchetypeId;
  lefty: boolean;
}

const LOADOUT_KEY = "tinyslam.loadout.v1";
export function loadLoadout(): Loadout {
  const d: Loadout = { name: "", archetype: "baseliner", lefty: false };
  try {
    const v = JSON.parse(localStorage.getItem(LOADOUT_KEY) ?? "null") as Partial<Loadout> | null;
    return { ...d, ...(v ?? {}) };
  } catch {
    return d;
  }
}
export function saveLoadout(l: Loadout): void {
  try {
    localStorage.setItem(LOADOUT_KEY, JSON.stringify(l));
  } catch {}
}

export interface RoomInfo {
  mode: "private" | "casual" | "ranked";
  format: "ranked" | "short" | "full";
  surface: "clay" | "hard" | "grass";
  time: "day" | "dusk" | "night";
  weather: "dry" | "rain";
  players: { name: string; rating?: number; connected: boolean }[];
  started: boolean;
  ended: boolean;
}

// One connection to a room that survives socket drops: the NetClient keeps its state and
// a fresh welcome on reconnect rebuilds the settled state.
export class RoomLink {
  net: NetClient;
  ws: WebSocket | null = null;
  closed = false;
  onStatus: (s: "open" | "retrying" | "gone", why?: string) => void = () => {};
  private retries = 0;

  constructor(
    public room: string,
    private token: string,
    private loadout: Loadout,
    hooks: NetHooks,
  ) {
    this.net = new NetClient((d) => {
      if (this.ws?.readyState === 1) this.ws.send(d);
    }, hooks);
  }

  connect(): void {
    if (this.closed) return;
    const ws = new WebSocket(wsUrl(`/room/${this.room}/ws`, { token: this.token, name: this.loadout.name || "Player", archetype: this.loadout.archetype, lefty: this.loadout.lefty ? "1" : "0" }));
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    ws.onopen = () => {
      this.retries = 0;
      this.onStatus("open");
    };
    ws.onmessage = (ev) => this.net.onMessage(ev.data as ArrayBuffer | string, performance.now());
    ws.onclose = (ev) => {
      if (this.ws !== ws || this.closed) return;
      if (this.net.ended) return;
      // 4000: this seat opened in another tab. 1008/4403: refused.
      if (ev.code === 4000) return this.onStatus("gone", "This match is open in another tab.");
      if (this.retries++ > 12) return this.onStatus("gone", "Lost the connection to the match server.");
      this.onStatus("retrying");
      window.setTimeout(() => this.connect(), Math.min(4000, 400 * this.retries));
    };
  }

  close(): void {
    this.closed = true;
    try {
      this.ws?.close(1000, "left");
    } catch {}
  }
}
