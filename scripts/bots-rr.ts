// A short-set round robin (level 4 unless given) of every player-style bot, split across child processes
// (scripts/bots-rr-worker.ts). Returns each bot's match-win rate, in BOTS order.
import { spawn } from "node:child_process";
import { cpus } from "node:os";
import { BOTS } from "../lib/roster";

export async function roundRobin(balance: number[], seedBase: number, perPair: number, level = 4, threads = Math.max(1, Math.min(10, cpus().length - 2))): Promise<number[]> {
  const pairs: [number, number, number][] = [];
  let seed = seedBase;
  for (let i = 0; i < BOTS.length; i++) for (let j = i + 1; j < BOTS.length; j++) for (let r = 0; r < perPair; r++) pairs.push([i, j, seed++]);
  const chunks: [number, number, number][][] = Array.from({ length: threads }, () => []);
  pairs.forEach((p, k) => chunks[k % threads].push(p));
  const results = await Promise.all(
    chunks.map(
      (c) =>
        new Promise<[number, number, number][]>((res, rej) => {
          const ch = spawn("npx", ["tsx", "scripts/bots-rr-worker.ts"], { stdio: ["pipe", "pipe", "inherit"] });
          let out = "";
          ch.stdout.on("data", (d) => (out += d));
          ch.on("error", rej);
          ch.on("close", (code) => (code === 0 ? res(JSON.parse(out)) : rej(new Error(`worker exit ${code}`))));
          ch.stdin.end(JSON.stringify({ pairs: c, balance, level }));
        }),
    ),
  );
  const wins = new Array(BOTS.length).fill(0);
  const played = new Array(BOTS.length).fill(0);
  for (const [i, j, w] of results.flat()) {
    played[i]++;
    played[j]++;
    if (w === 0) wins[i]++;
    else if (w === 1) wins[j]++;
  }
  return wins.map((w, k) => w / played[k]);
}

