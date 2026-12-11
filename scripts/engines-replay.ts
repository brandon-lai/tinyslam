// Replays an input log and returns the final state hash plus a sample every 10 s of sim
// time, so a divergence shows roughly where it started. Bundled into each engine as is.
import { replay } from "../sim/log";
import type { InputLog } from "../sim/log";
import { hashState } from "../sim/match";

export function replayHashes(log: InputLog): { final: string; ticks: number; samples: string[] } {
  const samples: string[] = [];
  const s = replay(log, (st) => {
    if (st.tick % 600 === 0) samples.push(hashState(st));
  });
  return { final: hashState(s), ticks: s.tick, samples };
}
