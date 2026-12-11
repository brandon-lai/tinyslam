import { describe, expect, it } from "vitest";
import { hashState } from "../sim/match";
import { replay } from "../sim/log";
import { cfgOf, runMatch } from "./harness";
import { GOLDEN } from "./golden";

describe("determinism (one seed + one input log → one state hash)", () => {
  it("replaying a recorded match reproduces the final state hash", () => {
    const r = runMatch(cfgOf(4242, "short", "clay", { weather: "rain", mode: "casual" }), 3, 4);
    const s2 = replay(JSON.parse(JSON.stringify(r.rec.log())));
    expect(s2.tick).toBe(r.s.tick);
    expect(hashState(s2)).toBe(hashState(r.s));
    expect(s2.score).toEqual(r.s.score);
  });

  it("the input log for a whole match is a few KB", () => {
    const r = runMatch(cfgOf(77, "ranked"), 3, 3);
    const bytes = JSON.stringify(r.rec.log()).length;
    // Size follows match length (this seed runs about 16 min), so bound the rate:
    // under 1.5 KB a minute keeps a typical 12-minute ranked match under 18 KB.
    expect(bytes / r.minutes).toBeLessThan(1.5 * 1024);
    expect(bytes).toBeLessThan(24 * 1024);
  });

  it("matches the golden hash every engine is checked against", () => {
    // The same log replays in the Worker, Chrome, Firefox and WebKit: scripts/engines.ts,
    // evidence in docs/evidence/raw/engines.json.
    const r = runMatch(GOLDEN.cfg, GOLDEN.a, GOLDEN.b, 4);
    expect(hashState(r.s)).toBe(GOLDEN.hash);
  });
});
