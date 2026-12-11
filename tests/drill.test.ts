import { describe, expect, it } from "vitest";
import { cpuInput, newCpu, HUMAN, PARTNER, type Cpu } from "../sim/cpu";
import { hashState, newMatch, NO_INPUT, step, type MatchState, type SimEvent } from "../sim/match";
import { DRILL_PACE, type DrillConfig, DEFAULT_DRILL } from "../sim/drill";
import { TICK_HZ } from "../sim/constants";
import { cfgOf } from "./harness";

// The scripted rally player: HUMAN timing noise (sd 60 ms, 5% lapses), no aim, a short
// wind-up, topspin and slice half and half.
const RALLY_PLAYER = { ...HUMAN, safe: true, aim: 0, power: 0, variety: 0 };

function drill(seed: number, d: Partial<DrillConfig>, mins: number, onEvent?: (e: SimEvent, s: MatchState, a: Cpu, b: Cpu) => void, idleYou = false) {
  const s = newMatch(cfgOf(seed, "short", "hard", { mode: "drill", drill: { ...DEFAULT_DRILL, ...d }, firstServer: 0 }));
  const a = newCpu(RALLY_PLAYER, seed ^ 0x1234);
  const b = newCpu(PARTNER, seed ^ 0x9876);
  while (s.tick < mins * 60 * TICK_HZ) {
    const ia = idleYou ? NO_INPUT : cpuInput(s, 0, a);
    step(s, [ia, cpuInput(s, 1, b)]);
    if (onEvent) for (const e of s.events) onEvent(e, s, a, b);
  }
  return s;
}

describe("rally practice", () => {
  it("a human-noise rally player sustains a median rally of 20+ at Steady, and the partner returns 95%+ of reachable balls", () => {
    const rallies: number[] = [];
    let reachable = 0;
    let returned = 0;
    for (let k = 1; k <= 30; k++) {
      let pending = -1;
      let reach = false;
      drill(1000 + k, { pace: "steady" }, 6, (e, s, _a, b) => {
        if (pending >= 0 && b.plannedFor === pending) reach = b.reach;
        if (e.t === "rallyEnd") {
          rallies.push(e.count);
          if (pending >= 0 && reach) reachable++;
          pending = -1;
        }
        // Your ball landed in: the partner now owes a return if it could reach it.
        if (e.t === "bounce" && e.n === 1 && !e.out && s.lastHitter === 0 && s.rally >= 3) {
          pending = s.ballVersion;
          reach = false;
        }
        if (e.t === "hit" && e.p === 1 && pending >= 0) {
          if (reach) {
            reachable++;
            returned++;
          }
          pending = -1;
        }
      });
    }
    rallies.sort((x, y) => x - y);
    const median = rallies[rallies.length >> 1];
    console.log(`drill steady: ${rallies.length} rallies, median ${median}, partner ${returned}/${reachable}`);
    expect(median).toBeGreaterThanOrEqual(20);
    expect(reachable).toBeGreaterThan(1000);
    expect(returned / reachable).toBeGreaterThanOrEqual(0.95);
  }, 120_000);

  it("the ball machine feeds at its rhythm, re-feeds a missed ball, and never moves", () => {
    for (const pace of ["gentle", "steady", "brisk"] as const) {
      const feeds: number[] = [];
      const s = drill(7, { feeder: "machine", pace }, 1, (e, st) => {
        if (e.t === "feed") feeds.push(st.tick);
        expect(st.players[1].x).toBe(0);
      }, true);
      const gaps = feeds.slice(1).map((t, i) => t - feeds[i]);
      expect(feeds.length).toBeGreaterThan(10);
      for (const g of gaps) expect(g).toBeGreaterThanOrEqual(Math.round(DRILL_PACE[pace].rhythm * TICK_HZ));
      // Nobody returns anything, so every rally ends at 0 and the drill keeps going.
      expect(s.drill!.rallies).toBeGreaterThanOrEqual(feeds.length - 1);
      expect(s.drill!.best).toBe(0);
    }
  });

  it("serve focus: every serve in counts and the next serve switches box", () => {
    let serves = 0;
    let lastBox = -1;
    let switches = 0;
    const s = drill(11, { focus: "serve" }, 3, (e, st) => {
      if (e.t === "serve" && e.p === 0) {
        serves++;
        const box = st.players[0].x * st.players[0].side > 0 ? 0 : 1;
        if (lastBox >= 0 && box !== lastBox) switches++;
        lastBox = box;
      }
    });
    expect(serves).toBeGreaterThan(20);
    expect(switches).toBeGreaterThan(5);
    expect(s.drill!.best).toBeGreaterThan(0);
    expect(s.drill!.shots.serve).toBeGreaterThan(0);
  });

  it("no stamina drain by default; the stamina option drains it", () => {
    let low = 100;
    drill(3, { pace: "brisk" }, 2, (_e, st) => (low = Math.min(low, st.players[0].stamina)));
    expect(low).toBe(100);
    low = 100;
    drill(3, { pace: "brisk", stamina: true }, 2, (_e, st) => (low = Math.min(low, st.players[0].stamina)));
    expect(low).toBeLessThan(100);
  });

  it("is deterministic: same seed, same state hash", () => {
    expect(hashState(drill(5, {}, 1))).toBe(hashState(drill(5, {}, 1)));
  });
});
