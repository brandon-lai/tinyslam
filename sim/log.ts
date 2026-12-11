// Input log: every tick's two inputs, run-length encoded as varints and stored base64.
// With the match config (which holds the seed) it replays a whole match bit for bit,
// which is what Phase 5 replays need, and a ranked match comes to a few KB.
import { SHOT_KEYS } from "./constants";
import { newMatch, step, type Input, type MatchConfig, type MatchState } from "./match";

export interface InputLog {
  v: 2;
  cfg: MatchConfig;
  ticks: number;
  // A change stream, as varints, base64: for each change to one player's keys,
  // (ticks since the previous change << 1 | player), the new bitmask, and, only when a
  // held shot key went up, zigzag(r).
  data: string;
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function toB64(u: number[]): string {
  let out = "";
  for (let i = 0; i < u.length; i += 3) {
    const n = (u[i] << 16) | ((u[i + 1] ?? 0) << 8) | (u[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < u.length ? B64[(n >> 6) & 63] : "=") + (i + 2 < u.length ? B64[n & 63] : "=");
  }
  return out;
}

function fromB64(s: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < s.length; i += 4) {
    const c = [0, 1, 2, 3].map((k) => (s[i + k] === "=" ? -1 : B64.indexOf(s[i + k])));
    const n = (c[0] << 18) | (c[1] << 12) | ((c[2] < 0 ? 0 : c[2]) << 6) | (c[3] < 0 ? 0 : c[3]);
    out.push((n >> 16) & 255);
    if (c[2] >= 0) out.push((n >> 8) & 255);
    if (c[3] >= 0) out.push(n & 255);
  }
  return out;
}

function putVar(out: number[], v: number): void {
  while (v >= 128) {
    out.push((v & 127) | 128);
    v = Math.floor(v / 128);
  }
  out.push(v);
}

const zig = (r: number) => (r < 0 ? -2 * r - 1 : 2 * r);
const unzig = (z: number) => (z & 1 ? -(z + 1) / 2 : z / 2);

export class Recorder {
  private bytes: number[] = [];
  private prev = [0, 0];
  private last = 0;
  ticks = 0;
  constructor(public cfg: MatchConfig) {}
  push(a: Input, b: Input): void {
    const two = [a, b];
    for (let i = 0; i < 2; i++) {
      const inp = two[i];
      if (inp.b === this.prev[i]) continue;
      // The sim reads r only on a tick where a held shot key goes up.
      const released = (this.prev[i] & SHOT_KEYS & ~inp.b) !== 0;
      putVar(this.bytes, (this.ticks - this.last) * 2 + i);
      putVar(this.bytes, inp.b);
      if (released) putVar(this.bytes, zig(inp.r));
      this.prev[i] = inp.b;
      this.last = this.ticks;
    }
    this.ticks++;
  }
  log(): InputLog {
    return { v: 2, cfg: this.cfg, ticks: this.ticks, data: toB64(this.bytes) };
  }
}

export function* inputsOf(log: InputLog): Generator<[Input, Input]> {
  const u = fromB64(log.data);
  let i = 0;
  const get = () => {
    let v = 0;
    let m = 1;
    while (true) {
      const c = u[i++];
      v += (c & 127) * m;
      if (c < 128) return v;
      m *= 128;
    }
  };
  const cur: [Input, Input] = [
    { b: 0, r: 0 },
    { b: 0, r: 0 },
  ];
  let nextTick = -1;
  let who = 0;
  const readNext = (from: number) => {
    if (i >= u.length) {
      nextTick = -1;
      return;
    }
    const h = get();
    who = h & 1;
    nextTick = from + (h - who) / 2;
  };
  readNext(0);
  for (let t = 0; t < log.ticks; t++) {
    cur[0] = { b: cur[0].b, r: 0 };
    cur[1] = { b: cur[1].b, r: 0 };
    while (nextTick === t) {
      const p = cur[who];
      const nb = get();
      const released = (p.b & SHOT_KEYS & ~nb) !== 0;
      cur[who] = { b: nb, r: released ? unzig(get()) : 0 };
      readNext(t);
    }
    yield [cur[0], cur[1]];
  }
}

export function replay(log: InputLog, onTick?: (s: MatchState) => void): MatchState {
  const s = newMatch(log.cfg);
  for (const inp of inputsOf(log)) {
    step(s, inp);
    if (onTick) onTick(s);
  }
  return s;
}
