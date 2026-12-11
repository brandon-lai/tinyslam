// Phase 1 gate evidence the sim can produce on its own. The real gate ("8 of 10
// playtesters ask for another match") is Brandon's playtest.
import { describe, expect, it } from "vitest";
import { HUMAN } from "../sim/cpu";
import { IN, TICK_MS } from "../sim/constants";
import { contactFor } from "../sim/match";
import type { FormatId } from "../sim/rules";
import { cfgOf, runMatch } from "./harness";
import { incoming, NONE } from "./setup";
import { step } from "../sim/match";

describe("Phase 1 gate", () => {
  it("a scripted player with human reaction noise lands Perfect on 20–40% of hits", () => {
    let perfect = 0;
    let total = 0;
    for (let k = 0; k < 6; k++) {
      const r = runMatch(cfgOf(31000 + k, "short"), HUMAN, 2 + (k % 2));
      const g = r.hitGrades[0];
      perfect += g.perfect;
      total += g.perfect + g.good + g.early + g.late + g.miss;
    }
    const rate = perfect / total;
    console.log(`human Perfect rate ${(rate * 100).toFixed(1)}% of ${total} hits`);
    expect(total).toBeGreaterThan(200);
    expect(rate).toBeGreaterThanOrEqual(0.2);
    expect(rate).toBeLessThanOrEqual(0.4);
  });

  it("every CPU level plays a full match, and each level beats the one below", () => {
    const N = 24;
    for (let lv = 2; lv <= 5; lv++) {
      let wins = 0;
      let pts = 0;
      let all = 0;
      for (let k = 0; k < N; k++) {
        const cfg = cfgOf(52000 + lv * 1000 + k, "short");
        // alternate ends so neither side gets the first serve every time
        const hi = k % 2;
        const r = runMatch(cfg, hi === 0 ? lv : lv - 1, hi === 0 ? lv - 1 : lv);
        expect(r.s.phase).toBe("over");
        if (r.s.score.winner === hi) wins++;
        pts += r.s.stats[hi].points;
        all += r.s.stats[0].points + r.s.stats[1].points;
      }
      console.log(`level ${lv} v ${lv - 1}: ${wins}/${N} matches, ${((pts / all) * 100).toFixed(1)}% of points`);
      expect(wins).toBeGreaterThan(N * 0.6);
      expect(pts / all).toBeGreaterThan(0.52);
    }
  });

  it("match lengths sit inside the PRD's estimates (ranked 8–12 min, short 4–6 min)", () => {
    const median = (fmt: FormatId) => {
      const m: number[] = [];
      for (const [a, b] of [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [HUMAN, 2], [HUMAN, 3]] as const)
        for (let k = 0; k < 3; k++) m.push(runMatch(cfgOf(61000 + k * 17, fmt), a, b).minutes);
      m.sort((x, y) => x - y);
      return m[m.length >> 1];
    };
    const ranked = median("ranked");
    const short = median("short");
    const full = median("full");
    console.log(`median minutes: ranked ${ranked.toFixed(1)}, short ${short.toFixed(1)}, full set ${full.toFixed(1)} (PRD 12–18, see README)`);
    expect(ranked).toBeGreaterThanOrEqual(8);
    expect(ranked).toBeLessThanOrEqual(12);
    expect(short).toBeGreaterThanOrEqual(4);
    expect(short).toBeLessThanOrEqual(6);
  });

  it("a key release starts the swing on the same sim tick (input to swing within one frame)", () => {
    const s = incoming();
    const c = contactFor(s, 0)!;
    step(s, [{ b: IN.J, r: 0 }, NONE]);
    step(s, [{ b: IN.J, r: 0 }, NONE]);
    const before = s.tick;
    step(s, [{ b: 0, r: Math.round(c.tc - s.tick * TICK_MS) }, NONE]);
    expect(s.tick).toBe(before + 1);
    expect(s.events.some((e) => e.t === "swing" && e.p === 0)).toBe(true);
  });
});
