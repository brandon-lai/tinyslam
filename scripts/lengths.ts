import { runMatch, cfgOf } from "../tests/harness";
import { HUMAN } from "../sim/cpu";
import type { FormatId } from "../sim/rules";
async function main() {
  for (const fmt of ["ranked", "short", "full"] as FormatId[]) {
    const all: number[] = [];
    const row: string[] = [];
    for (const [a, b] of [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5], ["H", 2], ["H", 3]] as const) {
      const m: number[] = [];
      for (let k = 0; k < 6; k++) m.push(runMatch(cfgOf(9000 + k * 13, fmt), a === "H" ? HUMAN : a, b).minutes);
      all.push(...m);
      row.push(`${a}v${b} ${(m.reduce((x, y) => x + y) / m.length).toFixed(1)}`);
    }
    all.sort((x, y) => x - y);
    console.log(fmt, "median", all[all.length >> 1].toFixed(1), "p10", all[Math.floor(all.length * 0.1)].toFixed(1), "p90", all[Math.floor(all.length * 0.9)].toFixed(1), row.join(" | "));
  }
}
main();
