// Engine-independent arithmetic. The sim uses only + - * /, comparisons, Math.floor/abs/
// min/max/imul and Math.sqrt. IEEE 754 requires sqrt to be correctly rounded and every
// engine compiles it to the hardware instruction, so it is bit-identical everywhere; the
// transcendental functions (sin, exp, pow, atan2…) are only "implementation-approximated"
// in ECMA-262 and differ between V8, SpiderMonkey and JavaScriptCore, so none appear here.
// tests/determinism.test.ts and scripts/xengine.mjs check this across engines.

export const fsqrt = Math.sqrt;

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// mulberry32 on a uint32 state stored in the sim state, so it serialises and hashes.
export interface Rng {
  s: number;
}
export function rngNext(r: Rng): number {
  r.s = (r.s + 0x6d2b79f5) | 0;
  let t = r.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
// Approximate unit Gaussian: Irwin–Hall with 4 uniforms, scaled to σ = 1.
export function rngGauss(r: Rng): number {
  return (rngNext(r) + rngNext(r) + rngNext(r) + rngNext(r) - 2) * 1.7320508075688772;
}
export function rngInt(r: Rng, n: number): number {
  return Math.floor(rngNext(r) * n);
}

// FNV-1a over the exact bits of float64 values.
const f64 = new Float64Array(1);
const u32 = new Uint32Array(f64.buffer);
export class Hasher {
  h = 0x811c9dc5;
  num(v: number): this {
    f64[0] = v;
    this.word(u32[0]);
    this.word(u32[1]);
    return this;
  }
  word(w: number): void {
    for (let i = 0; i < 4; i++) {
      this.h ^= (w >>> (i * 8)) & 0xff;
      this.h = Math.imul(this.h, 0x01000193);
    }
  }
  str(s: string): this {
    for (let i = 0; i < s.length; i++) this.word(s.charCodeAt(i));
    return this;
  }
  hex(): string {
    return (this.h >>> 0).toString(16).padStart(8, "0");
  }
}

export function seedFrom(text: string): number {
  return new Hasher().str(text).h >>> 0;
}
