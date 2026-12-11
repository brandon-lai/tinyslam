import { describe, expect, it } from "vitest";
import { ARCHETYPES, ARCHETYPE_IDS, IN, STAMINA_PER_M, TICK_MS } from "../sim/constants";
import { chargeFraction, newMatch, scatterSigma, step, tossApexMs, type Input, type MatchState } from "../sim/match";
import { cfgOf } from "./harness";
import { collect, hitOf, incoming, swingAt } from "./setup";
import { contactFor, type PlayerConfig } from "../sim/match";

const lefty = (on: boolean) => ({ players: [{ name: "A", archetype: "baseliner" as const, lefty: on }, { name: "B", archetype: "baseliner" as const, lefty: false }] as [PlayerConfig, PlayerConfig] });

describe("archetypes (PRD table)", () => {
  it("each spends exactly 100 points, as tabled", () => {
    const want = {
      baseliner: [18, 22, 26, 18, 16],
      serveVolley: [24, 16, 14, 20, 26],
      counterpuncher: [14, 16, 20, 30, 20],
      bigServer: [30, 26, 14, 14, 16],
    };
    for (const id of ARCHETYPE_IDS) {
      const st = ARCHETYPES[id].stats;
      expect([st.serve, st.power, st.spin, st.speed, st.touch]).toEqual(want[id]);
      expect(st.serve + st.power + st.spin + st.speed + st.touch).toBe(100);
    }
  });

  it("Speed makes a counterpuncher faster than a big server", () => {
    const top = (arch: "counterpuncher" | "bigServer") => {
      const s = newMatch(cfgOf(1, "ranked", "hard", { players: [{ name: "A", archetype: arch, lefty: false }, { name: "B", archetype: "baseliner", lefty: false }] }));
      s.phase = "rally";
      for (let k = 0; k < 60; k++) step(s, [{ b: IN.RIGHT, r: 0 }, { b: 0, r: 0 }]);
      return Math.abs(s.players[0].vx);
    };
    expect(top("counterpuncher")).toBeGreaterThan(top("bigServer") * 1.15);
  });

  it("left-handed mirrors the slice serve curve", () => {
    const curve = (on: boolean) => {
      const s = newMatch(cfgOf(5, "ranked", "hard", { firstServer: 0, ...lefty(on) }));
      swingAt(s, 0, IN.K, (s.tick + 1) * TICK_MS + tossApexMs(), 0, 0, -1, 1);
      return s.hitBall.side;
    };
    expect(curve(false)).not.toBe(0);
    expect(curve(true)).toBe(-curve(false));
  });

  it("left-handed mirrors the forehand side", () => {
    const fh = (on: boolean) => {
      const s = incoming({ cfg: lefty(on), lateral: 0.6 });
      const c = contactFor(s, 0)!;
      return hitOf(swingAt(s, 0, IN.J, c.tc))!.fh;
    };
    expect(fh(false)).toBe(true);
    expect(fh(true)).toBe(false);
  });
});

describe("stamina (PRD: 100; power 6, lunge 4, a little per metre)", () => {
  const hitCost = (opts: Parameters<typeof incoming>[0], extra = 0) => {
    const s = incoming(opts);
    const c = contactFor(s, 0)!;
    swingAt(s, 0, IN.J, c.tc, extra, 0, -1, 0);
    return 100 - s.players[0].stamina;
  };

  it("a power shot costs 6 and a lunge 4; a plain shot costs nothing", () => {
    expect(hitCost({})).toBeCloseTo(0, 6);
    expect(hitCost({}, IN.SHIFT)).toBeCloseTo(6, 6);
    expect(hitCost({ lateral: 1.7 })).toBeCloseTo(4, 6);
  });

  it("running costs a little per metre, in rallies only", () => {
    const s = newMatch(cfgOf(1));
    s.phase = "rally";
    const p = s.players[0];
    const x0 = p.x;
    for (let k = 0; k < 60; k++) step(s, [{ b: IN.RIGHT, r: 0 }, { b: 0, r: 0 }]);
    const m = Math.abs(p.x - x0);
    expect(100 - p.stamina).toBeCloseTo(m * STAMINA_PER_M, 6);
    expect(m * STAMINA_PER_M).toBeLessThan(2); // a full second of running: about 1 point
  });

  function endPointWith(s: MatchState) {
    // Server's ball goes long: point to the receiver.
    s.phase = "rally";
    s.rally = 3;
    s.lastHitter = 0;
    s.ball = { x: 0, y: -10, z: 1, vx: 0, vy: 40, vz: 2, spin: 0, side: 0, bounces: 0, netTouch: false, stopped: false };
    s.ballVersion++;
    collect(s, 200);
  }

  it("+30 between points, full between games", () => {
    const s = newMatch(cfgOf(1, "ranked", "hard", { firstServer: 0 }));
    s.players[0].stamina = 20;
    s.players[1].stamina = 85;
    endPointWith(s);
    expect(s.phase).toBe("serve");
    expect(s.players[0].stamina).toBe(50);
    expect(s.players[1].stamina).toBe(100);
    s.players[0].stamina = 10;
    s.score.points = [0, 3]; // receiver at 40-0: this point takes the game
    endPointWith(s);
    expect(s.score.games).toEqual([0, 1]);
    expect(s.players[0].stamina).toBe(100);
  });

  it("under 30: 10% slower, slower charge, wider scatter", () => {
    const speed = (st: number) => {
      const s = newMatch(cfgOf(1));
      s.phase = "rally";
      s.players[0].stamina = st;
      for (let k = 0; k < 60; k++) step(s, [{ b: IN.UP, r: 0 }, { b: 0, r: 0 }]);
      return Math.abs(s.players[0].vy);
    };
    // The fresh runner starts at 35: a second of running costs about 1.2 stamina, so from 31
    // it would itself cross under 30 before the end.
    expect(speed(29) / speed(35)).toBeCloseTo(0.9, 2);
    const charge = (st: number) => {
      const s = incoming();
      s.players[0].stamina = st;
      const hold: [Input, Input] = [{ b: IN.J, r: 0 }, { b: 0, r: 0 }];
      for (let k = 0; k < 19; k++) step(s, hold);
      return chargeFraction(s, 0);
    };
    expect(charge(31)).toBeCloseTo(18 / 36, 6); // 0.6 s to fill
    expect(charge(29)).toBeLessThan(charge(31));
    expect(scatterSigma(0.5, false, true, false, "good", 16, "topspin")).toBeGreaterThan(scatterSigma(0.5, false, false, false, "good", 16, "topspin"));
  });
});

describe("aim scatter (PRD: grows with pace, power, stamina, timing, lunges; shrinks with Perfect and Touch)", () => {
  it("moves the right way for every factor", () => {
    const base = scatterSigma(0.5, false, false, false, "good", 16, "topspin");
    expect(scatterSigma(0.9, false, false, false, "good", 16, "topspin")).toBeGreaterThan(base);
    expect(scatterSigma(0.5, true, false, false, "good", 16, "topspin")).toBeGreaterThan(base);
    expect(scatterSigma(0.5, false, false, true, "good", 16, "topspin")).toBeGreaterThan(base);
    expect(scatterSigma(0.5, false, false, false, "late", 16, "topspin")).toBeGreaterThan(base);
    expect(scatterSigma(0.5, false, false, false, "perfect", 16, "topspin")).toBeLessThan(base);
    expect(scatterSigma(0.5, false, false, false, "good", 26, "topspin")).toBeLessThan(base);
  });
});

describe("dash (ours: double-tap a direction; no held sprint key, see README)", () => {
  // Player 0's direction bits, one entry per tick; returns the state and the dash count.
  const play = (seq: number[], prep?: (s: MatchState) => void) => {
    const s = newMatch(cfgOf(3));
    s.phase = "rally";
    prep?.(s);
    let dashes = 0;
    for (const b of seq) {
      step(s, [{ b, r: 0 }, { b: 0, r: 0 }]);
      dashes += s.events.filter((e) => e.t === "dash" && e.p === 0).length;
    }
    return { s, dashes };
  };
  const ticks = (b: number, n: number) => Array<number>(n).fill(b);
  const tapTap = [...ticks(IN.RIGHT, 4), ...ticks(0, 4), ...ticks(IN.RIGHT, 18)];

  it("a short tap and a second press within 200 ms dashes: 1.35× speed for a stamina cost of 5", () => {
    const plain = play(ticks(IN.RIGHT, 26));
    const dash = play(tapTap);
    expect(plain.dashes).toBe(0);
    expect(dash.dashes).toBe(1);
    expect(Math.abs(dash.s.players[0].vx) / Math.abs(plain.s.players[0].vx)).toBeCloseTo(1.35, 2);
    // Running cost also applies; the dash itself is 5.
    expect(plain.s.players[0].stamina - dash.s.players[0].stamina).toBeGreaterThan(4.5);
  });

  it("the burst ends after 0.4 s", () => {
    const plain = play(ticks(IN.RIGHT, 60));
    const dash = play([...tapTap, ...ticks(IN.RIGHT, 40)]);
    expect(dash.s.players[0].vx).toBeCloseTo(plain.s.players[0].vx, 6);
  });

  it("letting go and re-pressing while running, or a slow second press, never dashes", () => {
    expect(play([...ticks(IN.RIGHT, 20), ...ticks(0, 4), ...ticks(IN.RIGHT, 10)]).dashes).toBe(0);
    expect(play([...ticks(IN.RIGHT, 4), ...ticks(0, 16), ...ticks(IN.RIGHT, 10)]).dashes).toBe(0);
  });

  it("never while winding up a shot (the direction then is aim) or before the serve", () => {
    expect(play(tapTap.map((b) => b | IN.J)).dashes).toBe(0);
    expect(play(tapTap, (s) => (s.phase = "serve")).dashes).toBe(0);
  });
});
