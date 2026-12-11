// Fits each player-style bot's `balance` (see sim/style.ts) so that, at each CPU level, no
// style is stronger than another: repeated short-set round robins, nudging each bot's
// execution noise up when it wins more than half and down when it wins less. Writes the
// values into data/roster.json. The bots gate then checks fairness on seeds this never saw.
//   npx tsx scripts/bots-balance.ts [rounds=8] [gamesPerPair=4] [levels=1,2,3,4,5]

import { readFileSync, writeFileSync } from "node:fs";
import { BOTS } from "../lib/roster";
import { roundRobin } from "./bots-rr";

const ROUNDS = Number(process.argv[2] ?? 8);
const PER_PAIR = Number(process.argv[3] ?? 4);
const LEVELS = (process.argv[4] ?? "1,2,3,4,5").split(",").map(Number);
const LO = 0.25;
const HI = 2.5;

async function main() {
  const path = "data/roster.json";
  const data = JSON.parse(readFileSync(path, "utf8"));
  for (const level of LEVELS) {
    const balance: number[] = data.bots.map((b: { balance?: number[] }) => b.balance?.[level - 1] ?? 1);
    for (let round = 0; round < ROUNDS; round++) {
      const t = Date.now();
      const rate = await roundRobin(balance, 100_000 + level * 100_000 + round * 10_000, PER_PAIR, level);
      // Multiplicative step: a bot winning 60% gets noisier by about 12% in the first round.
      // The gain decays each round so later rounds average out round-robin noise instead of
      // chasing it.
      const gain = 1.2 / (1 + round / 2);
      for (let k = 0; k < balance.length; k++) balance[k] = Math.min(HI, Math.max(LO, balance[k] * Math.exp(gain * (rate[k] - 0.5))));
      const sorted = [...rate].sort((a, b) => a - b);
      console.log(`level ${level} round ${round + 1}: min ${sorted[0].toFixed(3)} median ${sorted[sorted.length >> 1].toFixed(3)} max ${sorted[sorted.length - 1].toFixed(3)} (${((Date.now() - t) / 1000).toFixed(0)} s)`);
    }
    data.bots.forEach((b: { balance?: number[] }, k: number) => {
      b.balance = b.balance ?? [1, 1, 1, 1, 1];
      b.balance[level - 1] = Math.round(balance[k] * 1000) / 1000;
    });
    writeFileSync(path, JSON.stringify(data, null, 1) + "\n");
  }
  console.log(`balance written for ${BOTS.length} bots, levels ${LEVELS.join(",")}`);
}

main();
