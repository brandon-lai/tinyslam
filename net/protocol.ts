// Wire format between a match client and its room. Binary frames for the 60 Hz traffic,
// JSON text for the rare messages. Shared by the browser, the Worker and Node.
import type { Input, MatchConfig } from "../sim/match";
import type { InputLog } from "../sim/log";

export const PROTOCOL = 1;
// The server judges a release against the tick the client stamped it with, if it arrives
// within this window (PRD: "rewinds up to 150 ms"). Later than that, it lands on the first
// tick the server hasn't settled, which counts against the late player.
export const REWIND_TICKS = 9; // 150 ms at 60 Hz
export const BATCH_TICKS = 3; // snapshots down at 20 Hz
export const RECONNECT_S = 30;
export const START_DELAY_TICKS = 180; // 3 s from both players present to the first tick

// client → server
export const C_INPUT = 1; // u8 type, u32 tick, u16 b, i8 r
export const C_PING = 2; // u8 type, f64 client time
// server → client
export const S_BATCH = 10;
export const S_HIT = 11;
export const S_PONG = 12;

export function encodeInput(tick: number, inp: Input): ArrayBuffer {
  const buf = new ArrayBuffer(8);
  const v = new DataView(buf);
  v.setUint8(0, C_INPUT);
  v.setUint32(1, tick, true);
  v.setUint16(5, inp.b, true);
  v.setInt8(7, Math.max(-128, Math.min(127, inp.r | 0)));
  return buf;
}

export function encodePing(t: number): ArrayBuffer {
  const buf = new ArrayBuffer(9);
  const v = new DataView(buf);
  v.setUint8(0, C_PING);
  v.setFloat64(1, t, true);
  return buf;
}

export interface Batch {
  serverTick: number; // the server's wall-clock tick when sent
  from: number; // first settled tick in this batch
  inputs: [Input, Input][]; // one pair per settled tick, from `from` on
  pos: [number, number, number, number]; // both players' x, y at the last settled tick
  hash: number; // state hash at the last settled tick (FNV-1a, 32 bits)
}

export function encodeBatch(b: Batch): ArrayBuffer {
  const n = b.inputs.length;
  const buf = new ArrayBuffer(1 + 4 + 4 + 1 + n * 6 + 16 + 4);
  const v = new DataView(buf);
  v.setUint8(0, S_BATCH);
  v.setUint32(1, b.serverTick, true);
  v.setUint32(5, b.from, true);
  v.setUint8(9, n);
  let o = 10;
  for (const [a, c] of b.inputs) {
    v.setUint16(o, a.b, true);
    v.setInt8(o + 2, a.r);
    v.setUint16(o + 3, c.b, true);
    v.setInt8(o + 5, c.r);
    o += 6;
  }
  for (const p of b.pos) {
    v.setFloat32(o, p, true);
    o += 4;
  }
  v.setUint32(o, b.hash >>> 0, true);
  return buf;
}

export interface HitMsg {
  tick: number; // the settled tick the hit happened on
  p: number;
  ball: { x: number; y: number; z: number; vx: number; vy: number; vz: number; spin: number };
  seed: number; // the sim's random state after the hit
}

export function encodeHit(h: HitMsg): ArrayBuffer {
  const buf = new ArrayBuffer(1 + 4 + 1 + 7 * 8 + 4);
  const v = new DataView(buf);
  v.setUint8(0, S_HIT);
  v.setUint32(1, h.tick, true);
  v.setUint8(5, h.p);
  const b = h.ball;
  [b.x, b.y, b.z, b.vx, b.vy, b.vz, b.spin].forEach((x, i) => v.setFloat64(6 + i * 8, x, true));
  v.setInt32(62, h.seed | 0, true);
  return buf;
}

export function encodePong(clientT: number, serverMs: number): ArrayBuffer {
  const buf = new ArrayBuffer(1 + 8 + 8);
  const v = new DataView(buf);
  v.setUint8(0, S_PONG);
  v.setFloat64(1, clientT, true);
  v.setFloat64(9, serverMs, true);
  return buf;
}

export type ServerBinary = { t: "batch"; b: Batch } | { t: "hit"; h: HitMsg } | { t: "pong"; clientT: number; serverMs: number };

export function decodeServer(buf: ArrayBuffer): ServerBinary | null {
  if (buf.byteLength < 1) return null;
  const v = new DataView(buf);
  const type = v.getUint8(0);
  if (type === S_BATCH) {
    const serverTick = v.getUint32(1, true);
    const from = v.getUint32(5, true);
    const n = v.getUint8(9);
    let o = 10;
    const inputs: [Input, Input][] = [];
    for (let i = 0; i < n; i++) {
      inputs.push([
        { b: v.getUint16(o, true), r: v.getInt8(o + 2) },
        { b: v.getUint16(o + 3, true), r: v.getInt8(o + 5) },
      ]);
      o += 6;
    }
    const pos = [0, 1, 2, 3].map((i) => v.getFloat32(o + i * 4, true)) as Batch["pos"];
    o += 16;
    return { t: "batch", b: { serverTick, from, inputs, pos, hash: v.getUint32(o, true) } };
  }
  if (type === S_HIT) {
    const f = (i: number) => v.getFloat64(6 + i * 8, true);
    return { t: "hit", h: { tick: v.getUint32(1, true), p: v.getUint8(5), ball: { x: f(0), y: f(1), z: f(2), vx: f(3), vy: f(4), vz: f(5), spin: f(6) }, seed: v.getInt32(62, true) } };
  }
  if (type === S_PONG) return { t: "pong", clientT: v.getFloat64(1, true), serverMs: v.getFloat64(9, true) };
  return null;
}

export type ClientBinary = { t: "input"; tick: number; inp: Input } | { t: "ping"; clientT: number };

export function decodeClient(buf: ArrayBuffer): ClientBinary | null {
  if (buf.byteLength < 1) return null;
  const v = new DataView(buf);
  const type = v.getUint8(0);
  if (type === C_INPUT && buf.byteLength === 8) return { t: "input", tick: v.getUint32(1, true), inp: { b: v.getUint16(5, true), r: v.getInt8(7) } };
  if (type === C_PING && buf.byteLength === 9) return { t: "ping", clientT: v.getFloat64(1, true) };
  return null;
}

export interface PlayerInfo {
  name: string;
  rating?: number;
  connected: boolean;
}

// JSON text messages.
export type ServerText =
  // On join and on every reconnect: the config and every settled input so far, so the
  // client rebuilds the settled state by replay (a few KB at most). `serverMs` is the
  // room's match clock (ms since tick 0; negative before the start).
  | { t: "welcome"; v: number; seat: number; cfg: MatchConfig; log: InputLog; serverMs: number; players: [PlayerInfo, PlayerInfo]; ranked: boolean }
  | { t: "presence"; players: [PlayerInfo, PlayerInfo]; reconnectBy: number | null; startsAtMs: number | null }
  | { t: "end"; winner: number; reason: "played" | "forfeit"; ratings?: { before: [number, number]; after: [number, number]; matches: [number, number] } }
  | { t: "error"; message: string };
