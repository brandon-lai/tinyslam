import { describe, expect, it } from "vitest";
import { stepBall, type Ball, type BallEvent } from "../sim/ball";
import { IN, SURFACES, type Surface } from "../sim/constants";
import { newMatch, step, type Input } from "../sim/match";
import { cfgOf } from "./harness";
import { incoming, swingAt } from "./setup";

// Drop a ball onto the surface and measure horizontal speed kept and the next apex.
function bounce(surface: Surface, spin = 0, rain = false) {
  const b: Ball = { x: 0, y: 2, z: 0.5, vx: 0, vy: 20, vz: -4, spin, side: 0, bounces: 0, netTouch: false, stopped: false };
  const cond = { surface, rainAffects: rain };
  let before = 0;
  for (let k = 0; k < 120; k++) {
    const v0 = b.vy;
    const evs: BallEvent[] = [];
    stepBall(b, cond, evs);
    if (evs.some((e) => e.kind === "bounce")) {
      before = v0;
      break;
    }
  }
  const after = b.vy;
  let apex = 0;
  for (let k = 0; k < 120 && b.vz > -0.01; k++) {
    stepBall(b, cond, null);
    apex = Math.max(apex, b.z);
  }
  return { keep: after / before, apex };
}

describe("surfaces (PRD: speed kept after the bounce, bounce height)", () => {
  it("keeps 80% on clay, 88% on hard, 94% on grass", () => {
    // One tick of air drag on either side of the bounce costs well under 1%.
    expect(bounce("clay").keep).toBeCloseTo(0.8, 2);
    expect(bounce("hard").keep).toBeCloseTo(0.88, 2);
    expect(bounce("grass").keep).toBeCloseTo(0.94, 2);
  });

  it("bounces high on clay, medium on hard, low on grass", () => {
    const [c, h, g] = SURFACES.map((x) => bounce(x).apex);
    expect(c).toBeGreaterThan(h * 1.08);
    expect(h).toBeGreaterThan(g * 1.08);
  });

  it("grass skids slice: a sliced ball keeps more speed there, and only there", () => {
    expect(bounce("grass", -0.6).keep).toBeGreaterThan(bounce("grass", 0).keep + 0.01);
    expect(bounce("clay", -0.6).keep).toBeCloseTo(bounce("clay", 0).keep, 3);
    expect(bounce("grass", -0.6).apex).toBeLessThan(bounce("grass", 0).apex);
  });

  it("clay marks the bounce; hard and grass do not", () => {
    for (const surface of SURFACES) {
      const s = incoming({ cfg: { surface } });
      swingAt(s, 0, IN.J, 0, 0, 0, -1, 0);
      for (let k = 0; k < 200 && s.phase === "rally"; k++) step(s, [{ b: 0, r: 0 }, { b: 0, r: 0 }]);
      expect(s.marks.length > 0).toBe(surface === "clay");
    }
  });

  it("clay slides: reversing direction carries a player further on clay than on hard", () => {
    const run = (surface: Surface) => {
      const s = newMatch(cfgOf(3, "ranked", surface));
      s.phase = "rally";
      const p = s.players[0];
      for (let k = 0; k < 40; k++) step(s, [{ b: IN.RIGHT, r: 0 } as Input, { b: 0, r: 0 }]);
      const start = p.x;
      let far = 0;
      for (let k = 0; k < 30; k++) {
        step(s, [{ b: IN.LEFT, r: 0 }, { b: 0, r: 0 }]);
        far = Math.max(far, Math.abs(p.x - start) * (Math.sign(p.x - start) === Math.sign(start) ? 1 : 0));
      }
      return far; // distance carried on past the reversal point
    };
    expect(run("clay")).toBeGreaterThan(run("hard") * 1.5);
  });

  it("rain changes the bounce in casual and private, never in ranked", () => {
    const wet = (mode: "casual" | "private" | "ranked") => newMatch(cfgOf(1, "ranked", "hard", { weather: "rain", mode })).cond.rainAffects;
    expect(wet("casual")).toBe(true);
    expect(wet("private")).toBe(true);
    expect(wet("ranked")).toBe(false);
    const dry = bounce("hard");
    const rain = bounce("hard", 0, true);
    expect(rain.apex).toBeLessThan(dry.apex);
    expect(rain.keep).toBeGreaterThan(dry.keep);
  });
});
