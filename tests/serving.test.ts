import { describe, expect, it } from "vitest";
import { IN, SERVE_CLOCK_S, TICK_HZ, TICK_MS } from "../sim/constants";
import { newMatch, tossApexMs, type MatchState, type SimEvent } from "../sim/match";
import { cfgOf } from "./harness";
import { collect, swingAt } from "./setup";

function serveMatch(seed = 11): MatchState {
  return newMatch(cfgOf(seed, "ranked", "hard", { firstServer: 0 }));
}

// Toss now and release `dt` ms from the apex; returns the serve event and what followed.
function serveAt(s: MatchState, dt: number, key: number = IN.J, extra = 0) {
  const t = (s.tick + 1) * TICK_MS + tossApexMs() + dt;
  const evs = swingAt(s, 0, key, t, extra, 0, -1, 150);
  const sv = evs.find((e) => e.t === "serve") as Extract<SimEvent, { t: "serve" }> | undefined;
  return { sv, evs };
}

describe("serving (PRD: vertical meter, sweet band at the peak)", () => {
  it("a release at the peak is Perfect and the scoreboard gets km/h", () => {
    const s = serveMatch();
    const { sv } = serveAt(s, 0);
    expect(sv?.grade).toBe("perfect");
    expect(sv!.kmh).toBeGreaterThan(110);
    expect(s.lastServeKmh).toBe(sv!.kmh);
  });

  it("releasing early (still rising) loses pace", () => {
    const peak = serveAt(serveMatch(), 0).sv!.kmh;
    const early = serveAt(serveMatch(), -220).sv!.kmh;
    expect(early).toBeLessThan(peak * 0.85);
  });

  it("releasing while the ball falls raises the fault chance", () => {
    const faults = (dt: number) => {
      let n = 0;
      for (let seed = 0; seed < 80; seed++) {
        const { evs } = serveAt(serveMatch(seed), dt);
        if (evs.some((e) => e.t === "fault")) n++;
      }
      return n;
    };
    const atPeak = faults(0);
    const falling = faults(260);
    expect(falling).toBeGreaterThan(atPeak + 15);
  });

  it("the second-serve kick band is 50% wider; slice and first serves are not", () => {
    const grade = (serveNum: number, key: number, dt: number) => {
      const s = serveMatch();
      s.serveNum = serveNum;
      return serveAt(s, dt, key).sv!.grade;
    };
    expect(grade(1, IN.J, 70)).toBe("good");
    expect(grade(2, IN.J, 70)).toBe("perfect"); // 55 ms × 1.5 = 82.5 ms
    expect(grade(2, IN.J, 90)).toBe("good");
    expect(grade(2, IN.K, 70)).toBe("good");
  });

  it("Shift + J is the flat serve and K the slice serve", () => {
    expect(serveAt(serveMatch(), 0, IN.J, IN.SHIFT).sv!.kind).toBe("flat");
    expect(serveAt(serveMatch(), 0, IN.K).sv!.kind).toBe("slice");
    expect(serveAt(serveMatch(), 0, IN.J).sv!.kind).toBe("kick");
  });

  it("the 15 s serve clock warns first, then faults, then double-faults", () => {
    const s = serveMatch();
    const clock = SERVE_CLOCK_S * TICK_HZ;
    let evs = collect(s, clock + 2);
    expect(evs.filter((e) => e.t === "clockWarning")).toHaveLength(1);
    expect(evs.some((e) => e.t === "fault")).toBe(false);
    evs = collect(s, clock + 2);
    const f = evs.find((e) => e.t === "fault");
    expect(f && f.t === "fault" && f.reason === "serve clock" && !f.double).toBe(true);
    evs = collect(s, clock + 200);
    const f2 = evs.find((e) => e.t === "fault");
    expect(f2 && f2.t === "fault" && f2.double).toBe(true);
    const pt = evs.find((e) => e.t === "point");
    expect(pt && pt.t === "point" && pt.w === 1 && pt.reason === "double fault").toBe(true);
  });

  it("a serve that clips the net cord and lands in the box is a let, replayed as the same serve", () => {
    const s = serveMatch();
    s.phase = "rally";
    s.rally = 1;
    s.lastHitter = 0;
    s.serveNum = 2;
    // Receiver (side +1) deuce box is their right: court x < 0.
    s.ball = { x: -1.2, y: -0.08, z: 0.93, vx: 0, vy: 14, vz: 0, spin: 0, side: 0, bounces: 0, netTouch: false, stopped: false };
    s.ballVersion++;
    const evs = collect(s, 160);
    expect(evs.some((e) => e.t === "net" && e.cord)).toBe(true);
    expect(evs.some((e) => e.t === "let")).toBe(true);
    expect(evs.some((e) => e.t === "point")).toBe(false);
    expect(s.serveNum).toBe(2); // a let replays the serve it interrupted
    expect(s.phase).toBe("serve");
  });

  it("a net serve is a fault, then the second serve", () => {
    const s = serveMatch();
    s.phase = "rally";
    s.rally = 1;
    s.lastHitter = 0;
    s.ball = { x: 1, y: -0.08, z: 0.5, vx: 0, vy: 14, vz: 0, spin: 0, side: 0, bounces: 0, netTouch: false, stopped: false };
    const evs = collect(s, 90);
    const f = evs.find((e) => e.t === "fault");
    expect(f && f.t === "fault" && f.reason === "net" && !f.double).toBe(true);
    expect(s.serveNum).toBe(2);
  });
});
