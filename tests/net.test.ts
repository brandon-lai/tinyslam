import { describe, expect, it } from "vitest";
import { cfgOf } from "./harness";
import { runNetMatch } from "./net-harness";
import { RoomCore } from "../net/room";
import { decodeClient, decodeServer, encodeBatch, encodeHit, encodeInput, encodePing } from "../net/protocol";
import { IN } from "../sim/constants";

// PRD Phase 3 gate: "fair at 120 ms ping, under 1 desync per 100 points".
describe("netcode at 120 ms round trip", () => {
  it("plays 300+ points between two clients with jitter and no desync", () => {
    let points = 0;
    let checks = 0;
    let desyncs = 0;
    let hitChecks = 0;
    let hitMismatches = 0;
    let ownHits = 0;
    let gradeMismatches = 0;
    let seed = 900;
    while (points < 300) {
      const r = runNetMatch(cfgOf(seed, "ranked"), [{ oneWayMs: 60, jitterMs: 20 }, { oneWayMs: 60, jitterMs: 20 }], { seed });
      expect(r.scoreAgrees).toBe(true);
      expect(r.winner).toBeGreaterThanOrEqual(0);
      points += r.points;
      checks += r.hashChecks;
      desyncs += r.desyncs;
      hitChecks += r.hitChecks;
      hitMismatches += r.hitMismatches;
      ownHits += r.ownHits;
      gradeMismatches += r.gradeMismatches;
      seed++;
    }
    console.log(`net gate: ${points} points, ${checks} hash checks, ${desyncs} desyncs, ${hitChecks} hit checks, ${hitMismatches} mismatched, ${ownHits} own hits, ${gradeMismatches} graded differently`);
    expect(points).toBeGreaterThanOrEqual(300);
    expect(desyncs).toBe(0);
    expect(hitMismatches).toBe(0);
    expect(hitChecks).toBeGreaterThan(points);
    // Timing is judged on what each player saw: every own hit graded as predicted.
    expect(gradeMismatches).toBe(0);
  }, 240_000);

  it("judges each player on what they saw when the links differ (10 ms vs 100 ms one way)", () => {
    const r = runNetMatch(cfgOf(41, "short"), [{ oneWayMs: 10, jitterMs: 5 }, { oneWayMs: 100, jitterMs: 10 }], { seed: 41 });
    expect(r.desyncs).toBe(0);
    expect(r.lateInputs).toBe(0);
    expect(r.gradeMismatches).toBe(0);
  }, 120_000);

  it("counts inputs older than the 150 ms rewind against the late player, and stays in sync", () => {
    const r = runNetMatch(cfgOf(42, "short"), [{ oneWayMs: 20, jitterMs: 5 }, { oneWayMs: 220, jitterMs: 10 }], { seed: 42, maxMs: 6 * 60 * 1000 });
    expect(r.desyncs).toBe(0);
    expect(r.lateInputs).toBeGreaterThan(0);
  }, 120_000);
});

describe("match room", () => {
  const sink = () => {
    const sent: (ArrayBuffer | string)[] = [];
    return { sent, out: { send: (_s: number, d: ArrayBuffer | string) => void sent.push(d) } };
  };

  it("refuses malformed input: bad bits, out-of-range release offset, far-future ticks", () => {
    const { out } = sink();
    const room = new RoomCore(cfgOf(1, "short"), out);
    room.setConnected(0, true, 0);
    room.setConnected(1, true, 0);
    const t0 = 3000 + 100; // after the countdown
    room.onInput(0, 5, { b: 1 << 12, r: 0 }, t0);
    room.onInput(0, 5, { b: IN.J, r: 40 }, t0);
    room.onInput(0, 5000, { b: 0, r: 0 }, t0);
    room.onInput(0, 5, { b: IN.UP, r: 0 }, t0);
    expect(room.stats[0].received).toBe(4);
    expect(room.stats[0].rejected).toBe(3);
  });

  it("forfeits a player who stays away 30 s, and pauses the clock while they are away", () => {
    let end: { w: number; why: string } | null = null;
    const room = new RoomCore(cfgOf(2, "short"), { send() {}, onEnd: (w, why) => void (end = { w, why }) });
    room.setConnected(0, true, 0);
    room.setConnected(1, true, 0);
    room.advance(5000);
    const tick = room.s.tick;
    room.setConnected(1, false, 5000);
    room.advance(20_000);
    expect(room.s.tick).toBe(tick);
    expect(end).toBeNull();
    room.advance(35_001);
    expect(end).toEqual({ w: 0, why: "forfeit" });
  });

  it("resumes where it stopped when the player comes back inside 30 s", () => {
    const room = new RoomCore(cfgOf(3, "short"), { send() {} });
    room.setConnected(0, true, 0);
    room.setConnected(1, true, 0);
    room.advance(5000);
    const tick = room.s.tick;
    room.setConnected(0, false, 5000);
    room.setConnected(0, true, 25_000);
    room.advance(25_000);
    expect(room.s.tick).toBe(tick);
    expect(room.ended).toBeNull();
  });

  it("round-trips every wire message", () => {
    const i = decodeClient(encodeInput(123456, { b: IN.J | IN.SHIFT | IN.LEFT, r: -17 }));
    expect(i).toEqual({ t: "input", tick: 123456, inp: { b: IN.J | IN.SHIFT | IN.LEFT, r: -17 } });
    expect(decodeClient(encodePing(1234.5))).toEqual({ t: "ping", clientT: 1234.5 });
    const b = { serverTick: 99, from: 97, inputs: [[{ b: 1, r: 0 }, { b: 2, r: 3 }]] as [{ b: number; r: number }, { b: number; r: number }][], pos: [1.5, -2.25, 0.5, 11] as [number, number, number, number], hash: 0xdeadbeef };
    const db = decodeServer(encodeBatch(b));
    expect(db?.t).toBe("batch");
    if (db?.t === "batch") {
      expect(db.b.inputs).toEqual(b.inputs);
      expect(db.b.hash).toBe(0xdeadbeef);
      expect(db.b.from).toBe(97);
    }
    const h = { tick: 7, p: 1, ball: { x: 0.1, y: -11.3, z: 1.0000001, vx: 3, vy: 22.5, vz: 4, spin: -0.7 }, seed: -12345 };
    expect(decodeServer(encodeHit(h))).toEqual({ t: "hit", h });
    expect(decodeClient(new ArrayBuffer(3))).toBeNull();
  });
});
