import { describe, expect, it } from "vitest";
import { AIM_LINE_MS, CHARGE_S, IN, LUNGE_PACE, PERFECT_PACE, TICK_MS } from "../sim/constants";
import { chargeFraction, contactFor, scatterSigma, step, toCourtX } from "../sim/match";
import { hitOf, incoming, NONE, swingAt } from "./setup";

function gradeAt(dt: number, key: number = IN.J, opts: Parameters<typeof incoming>[0] = {}) {
  const s = incoming(opts);
  const c = contactFor(s, 0)!;
  expect(c).not.toBeNull();
  const h = hitOf(swingAt(s, 0, key, c.tc + dt));
  return { h, s, c };
}

describe("timing grades (PRD: release vs ideal contact)", () => {
  it.each([
    [0, "perfect"],
    [-28, "perfect"],
    [28, "perfect"],
    [-33, "good"],
    [33, "good"],
    [-68, "good"],
    [68, "good"],
    [-73, "early"],
    [-148, "early"],
    [73, "late"],
    [95, "late"],
    [-153, "miss"],
    [-300, "miss"],
  ])("release %i ms from ideal → %s", (dt, grade) => {
    const { h } = gradeAt(dt);
    expect(h?.grade).toBe(grade);
  });

  it("holding too long auto-releases 100 ms late as Late", () => {
    const { h } = gradeAt(400);
    expect(h?.grade).toBe("late");
    expect(h?.ms).toBe(100);
  });

  it("a Miss is a frame shot that usually loses the point", () => {
    let lost = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const s = incoming({ cfg: { seed } });
      const c = contactFor(s, 0)!;
      const evs = swingAt(s, 0, IN.J, c.tc - 200, 0, 0, -1, 200);
      const pt = evs.find((e) => e.t === "point");
      if (pt && pt.t === "point" && pt.w === 1) lost++;
    }
    expect(lost / 40).toBeGreaterThan(0.7);
  });

  it("Perfect adds 10% pace over Good at the same charge", () => {
    const p = gradeAt(0);
    const g = gradeAt(50);
    expect(p.h?.grade).toBe("perfect");
    expect(g.h?.grade).toBe("good");
    expect(p.s.lastPace / g.s.lastPace).toBeCloseTo(PERFECT_PACE, 2);
  });
});

describe("charge and movement", () => {
  it("the meter fills in 0.6 s", () => {
    const s = incoming();
    const n = Math.round((CHARGE_S * 1000) / TICK_MS);
    step(s, [{ b: IN.J, r: 0 }, NONE]);
    for (let k = 0; k < n / 2; k++) step(s, [{ b: IN.J, r: 0 }, NONE]);
    expect(chargeFraction(s, 0)).toBeCloseTo(0.5, 1);
    for (let k = 0; k < n / 2; k++) step(s, [{ b: IN.J, r: 0 }, NONE]);
    expect(chargeFraction(s, 0)).toBe(1);
  });

  it("you run at 70% while charging", () => {
    const top = (charge: boolean) => {
      const s = incoming();
      for (let k = 0; k < 30; k++) step(s, [{ b: IN.RIGHT | (charge ? IN.J : 0), r: 0 }, NONE]);
      return Math.abs(s.players[0].vx);
    };
    expect(top(true) / top(false)).toBeCloseTo(0.7, 2);
  });
});

describe("lunges, volleys and returns", () => {
  it("a lunge caps at Good and cuts pace 30%", () => {
    const l = gradeAt(0, IN.J, { lateral: 1.7 });
    const n = gradeAt(45, IN.J, { lateral: 0.6 });
    expect(l.h?.lunge).toBe(true);
    expect(l.h?.grade).toBe("good");
    expect(n.h?.grade).toBe("good");
    expect(l.s.lastPace / n.s.lastPace).toBeCloseTo(LUNGE_PACE, 1);
  });

  it("volleys: no charge, Perfect widens to 50 ms", () => {
    const v = gradeAt(45, IN.J, { toY: 4.5, land: 12, pace: 26, spin: 0.7 });
    expect(v.h?.shot).toBe("volley");
    expect(v.h?.grade).toBe("perfect");
    const quick = gradeAt(45, IN.J, { toY: 4.5, land: 12, pace: 26, spin: 0.7 });
    const g = gradeAt(55, IN.J, { toY: 4.5, land: 12, pace: 26, spin: 0.7 });
    expect(g.h?.grade).toBe("good");
    expect(quick.s.lastPace).toBeGreaterThan(0);
  });

  it("K returns of serve get a 20% wider window than J", () => {
    const serve = { rally: 1, land: 5.6, z0: 2.8, pace: 30, spin: 0.3 };
    const j = gradeAt(34, IN.J, serve);
    const k = gradeAt(34, IN.K, serve);
    expect(j.h?.grade).toBe("good");
    expect(k.h?.grade).toBe("perfect");
    expect(gradeAt(-160, IN.K, serve).h?.grade).toBe("early"); // 150 × 1.2 = 180
  });
});

describe("aim (PRD: direction held at release; 300 ms pushes to the line)", () => {
  function meanX(aim: number, holdMs: number) {
    let sum = 0;
    const n = 16;
    for (let seed = 1; seed <= n; seed++) {
      const s = incoming({ cfg: { seed }, lateral: 0.3 });
      const c = contactFor(s, 0)!;
      const h = hitOf(swingAt(s, 0, IN.J, c.tc, 0, aim, c.tc - holdMs));
      expect(h?.grade).toBe("perfect");
      sum += -s.players[0].side * h!.tx; // hitter's frame X: + = their right
    }
    return sum / n;
  }
  it("a tap aims a safe angle, holding 300 ms or more pushes toward the line", () => {
    const tap = meanX(IN.RIGHT, 100);
    const line = meanX(IN.RIGHT, AIM_LINE_MS + 50);
    const left = meanX(IN.LEFT, 100);
    const none = meanX(0, 0);
    expect(tap).toBeGreaterThan(1.6);
    expect(tap).toBeLessThan(2.8);
    expect(line).toBeGreaterThan(3.0);
    expect(line).toBeLessThan(4.0);
    expect(left).toBeLessThan(-1.6);
    expect(Math.abs(none)).toBeLessThan(0.6);
  });

  it("early pulls crosscourt, late pushes the other way, more with pace", () => {
    // Ball on the forehand (right) side: crosscourt is to the hitter's left.
    const x = (dt: number) => {
      let sum = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const s = incoming({ cfg: { seed }, lateral: 0.6 });
        const c = contactFor(s, 0)!;
        sum += -s.players[0].side * hitOf(swingAt(s, 0, IN.J, c.tc + dt))!.tx;
      }
      return sum / 12;
    };
    expect(x(-120)).toBeLessThan(x(0) - 0.6);
    expect(x(90)).toBeGreaterThan(x(0) + 0.6);
  });

  it("scatter grows with pace, power, low stamina, poor timing and lunges; shrinks with Perfect and Touch", () => {
    const base = scatterSigma(0.5, false, false, false, "good", 20, "topspin");
    expect(scatterSigma(0.9, false, false, false, "good", 20, "topspin")).toBeGreaterThan(base);
    expect(scatterSigma(0.5, true, false, false, "good", 20, "topspin")).toBeGreaterThan(base);
    expect(scatterSigma(0.5, false, true, false, "good", 20, "topspin")).toBeGreaterThan(base);
    expect(scatterSigma(0.5, false, false, true, "good", 20, "topspin")).toBeGreaterThan(base);
    expect(scatterSigma(0.5, false, false, false, "early", 20, "topspin")).toBeGreaterThan(base);
    expect(scatterSigma(0.5, false, false, false, "perfect", 20, "topspin")).toBeLessThan(base);
    expect(scatterSigma(0.5, false, false, false, "good", 26, "topspin")).toBeLessThan(base);
  });

  it("measured landing spread: Perfect is tighter than Good", () => {
    const spread = (dt: number) => {
      const xs: number[] = [];
      for (let seed = 1; seed <= 30; seed++) {
        const s = incoming({ cfg: { seed } });
        const c = contactFor(s, 0)!;
        const evs = swingAt(s, 0, IN.J, c.tc + dt, 0, 0, -1, 120);
        const b = evs.slice(evs.findIndex((e) => e.t === "hit")).find((e) => e.t === "bounce");
        if (b && b.t === "bounce") xs.push(b.x);
      }
      const m = xs.reduce((a, b) => a + b, 0) / xs.length;
      return Math.sqrt(xs.reduce((a, b) => a + (b - m) * (b - m), 0) / xs.length);
    };
    expect(spread(0)).toBeLessThan(spread(50) * 0.75);
  });
});

void toCourtX;

describe("power latch (settles the PRD's four-key chord against its three-key rule)", () => {
  it("tapping Shift before the shot makes it a power shot with only three keys ever held", () => {
    const s = incoming();
    const c = contactFor(s, 0)!;
    step(s, [{ b: IN.SHIFT, r: 0 }, NONE]);
    step(s, [{ b: 0, r: 0 }, NONE]);
    expect(s.players[0].powerArmed).toBe(true);
    const h = hitOf(swingAt(s, 0, IN.J, c.tc));
    expect(h?.power).toBe(true);
    expect(s.players[0].powerArmed).toBe(false);
  });

  it("a second tap disarms it, and the held chord still works", () => {
    const s = incoming();
    const c = contactFor(s, 0)!;
    for (const b of [IN.SHIFT, 0, IN.SHIFT, 0]) step(s, [{ b, r: 0 }, NONE]);
    expect(s.players[0].powerArmed).toBe(false);
    expect(hitOf(swingAt(s, 0, IN.J, c.tc))?.power).toBe(false);
    const s2 = incoming();
    const c2 = contactFor(s2, 0)!;
    expect(hitOf(swingAt(s2, 0, IN.J, c2.tc, IN.SHIFT))?.power).toBe(true);
  });
});
