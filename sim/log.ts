// Input log: every tick's two inputs, run-length encoded. With the match config and seed
// it replays a whole match bit for bit (Phase 5 replays), and it is a few KB per match.
import { newMatch, step, type Input, type MatchConfig, type MatchState } from "./match";

export interface InputLog {
  v: 1;
  cfg: MatchConfig;
  // runs of [count, b0, r0, b1, r1]
  runs: number[];
  ticks: number;
}

export class Recorder {
  runs: number[] = [];
  ticks = 0;
  constructor(public cfg: MatchConfig) {}
  push(a: Input, b: Input): void {
    const n = this.runs.length;
    this.ticks++;
    if (n >= 5 && this.runs[n - 4] === a.b && this.runs[n - 3] === a.r && this.runs[n - 2] === b.b && this.runs[n - 1] === b.r) {
      this.runs[n - 5]++;
      return;
    }
    this.runs.push(1, a.b, a.r, b.b, b.r);
  }
  log(): InputLog {
    return { v: 1, cfg: this.cfg, runs: this.runs.slice(), ticks: this.ticks };
  }
}

export function* inputsOf(log: InputLog): Generator<[Input, Input]> {
  const r = log.runs;
  for (let i = 0; i < r.length; i += 5) {
    const a: Input = { b: r[i + 1], r: r[i + 2] };
    const b: Input = { b: r[i + 3], r: r[i + 4] };
    for (let k = 0; k < r[i]; k++) yield [a, b];
  }
}

export function replay(log: InputLog, onTick?: (s: MatchState) => void): MatchState {
  const s = newMatch(log.cfg);
  for (const inp of inputsOf(log)) {
    step(s, inp);
    if (onTick) onTick(s);
  }
  return s;
}
