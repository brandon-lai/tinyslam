// Child process for scripts/bots-balance.ts (job JSON on stdin, results on stdout): plays a share of the round robin's short sets.
import { readFileSync } from "node:fs";
import { BOTS, botPlayer, botProfile, styleOf } from "../lib/roster";
import { cpuInput, newCpu } from "../sim/cpu";
import { newMatch, step } from "../sim/match";
import { SURFACES } from "../tests/fingerprint";

const { pairs, balance, level = 4 } = JSON.parse(readFileSync(0, "utf8")) as { pairs: [number, number, number][]; balance: number[]; level?: number };
const out: [number, number, number][] = [];
for (const [i, j, seed] of pairs) {
  const A = BOTS[i];
  const B = BOTS[j];
  const s = newMatch({ seed, format: "short", surface: SURFACES[seed % 3], time: "day", weather: "dry", mode: "practice", players: [botPlayer(A), botPlayer(B)], firstServer: seed & 1 });
  const ca = newCpu(botProfile(level, { ...styleOf(A), balance: [0, 0, 0, 0, 0].fill(balance[i]) }), seed ^ 0x1234);
  const cb = newCpu(botProfile(level, { ...styleOf(B), balance: [0, 0, 0, 0, 0].fill(balance[j]) }), seed ^ 0x9876);
  while (s.phase !== "over" && s.tick < 60 * 3600) step(s, [cpuInput(s, 0, ca), cpuInput(s, 1, cb)]);
  out.push([i, j, s.score.winner]);
}
process.stdout.write(JSON.stringify(out));
