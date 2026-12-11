import { cpuInput, newCpu, type Cpu, type CpuProfile } from "../sim/cpu";
import { hashState, newMatch, step, type MatchConfig, type MatchState, type SimEvent } from "../sim/match";
import { Recorder } from "../sim/log";
import type { FormatId } from "../sim/rules";
import type { Surface } from "../sim/constants";

export function cfgOf(seed: number, format: FormatId = "ranked", surface: Surface = "hard", extra: Partial<MatchConfig> = {}): MatchConfig {
  return {
    seed,
    format,
    surface,
    time: "day",
    weather: "dry",
    mode: "practice",
    players: [
      { name: "A", archetype: "baseliner", lefty: false },
      { name: "B", archetype: "baseliner", lefty: false },
    ],
    firstServer: seed & 1,
    ...extra,
  };
}

export interface RunResult {
  s: MatchState;
  ticks: number;
  minutes: number;
  rec: Recorder;
  rallies: number[];
  points: number;
  events: Record<string, number>;
  hitGrades: [Record<string, number>, Record<string, number>];
}

export function runMatch(cfg: MatchConfig, a: number | CpuProfile, b: number | CpuProfile, maxMin = 60, onEvent?: (e: SimEvent, s: MatchState) => void): RunResult {
  const s = newMatch(cfg);
  const ca: Cpu = newCpu(a, cfg.seed ^ 0x1234);
  const cb: Cpu = newCpu(b, cfg.seed ^ 0x9876);
  const rec = new Recorder(cfg);
  const rallies: number[] = [];
  const events: Record<string, number> = {};
  const max = maxMin * 60 * 60;
  while (s.phase !== "over" && s.tick < max) {
    const ia = cpuInput(s, 0, ca);
    const ib = cpuInput(s, 1, cb);
    rec.push(ia, ib);
    step(s, [ia, ib]);
    for (const e of s.events) {
      const k = e.t === "point" ? `point:${e.reason}` : e.t === "fault" ? `fault:${e.reason}` : e.t;
      events[k] = (events[k] ?? 0) + 1;
      if (e.t === "point") rallies.push(e.rally);
      onEvent?.(e, s);
    }
  }
  return { s, ticks: s.tick, minutes: s.tick / 3600, rec, rallies, points: rallies.length, events, hitGrades: [s.stats[0].grades, s.stats[1].grades] };
}

export { hashState };
