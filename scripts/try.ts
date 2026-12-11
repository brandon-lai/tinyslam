import { runMatch, cfgOf } from "../tests/harness";
import type { FormatId } from "../sim/rules";
const pairs = (process.argv[2] ?? "3-3,5-1,1-1,5-5,4-3,2-1").split(",").map((x) => x.split("-").map(Number));
const fmt = (process.argv[3] ?? "ranked") as FormatId;
const N = Number(process.argv[4] ?? 8);
for (const [a, b] of pairs) {
  let pw = 0, wins = 0, min = 0, pts = 0, rl = 0, nr = 0;
  const ev: Record<string, number> = {};
  const g: Record<string, number> = {};
  for (let k = 0; k < N; k++) {
    const r = runMatch(cfgOf(1000 + k * 31 + a * 7 + b, fmt), a, b);
    if (r.s.score.winner === 0) wins++;
    min += r.minutes; pts += r.points; pw += r.s.stats[0].points;
    for (const x of r.rallies) { rl += x; nr++; }
    for (const [k2, v] of Object.entries(r.events)) if (/point|fault/.test(k2)) ev[k2] = (ev[k2] ?? 0) + v;
    for (const [k2, v] of Object.entries(r.hitGrades[0])) g[k2] = (g[k2] ?? 0) + v;
  }
  const tg = Object.values(g).reduce((x, y) => x + y, 0);
  console.log(`${a}v${b} ${fmt} A wins ${wins}/${N} ptsA ${((pw / pts) * 100).toFixed(1)}% min ${(min / N).toFixed(1)} pts ${(pts / N).toFixed(0)} rally ${(rl / nr).toFixed(2)} perfA ${((g.perfect / tg) * 100).toFixed(0)}%`, JSON.stringify(ev));
}
// shot interval
{
  const r = runMatch(cfgOf(77, fmt), 3, 3);
  let last = -1, sum = 0, n = 0, pointTicks = 0, rallyTicks = 0;
  const r2 = runMatch(cfgOf(77, fmt), 3, 3, 60, (e, s) => {
    if (e.t === "hit") { if (last >= 0) { sum += s.tick - last; n++; } last = s.tick; }
    if (e.t === "serve") last = s.tick;
    if (e.t === "point") last = -1;
  });
  console.log("avg shot interval s", (sum / n / 60).toFixed(2), r.minutes.toFixed(1), r2.points);
}
{
  const { HUMAN } = await import("../sim/cpu");
  let min = 0, pts = 0, w = 0, perf = 0, tot = 0;
  for (let k = 0; k < 6; k++) {
    const r = runMatch(cfgOf(500 + k, fmt), HUMAN, 3);
    min += r.minutes; pts += r.points; if (r.s.score.winner === 0) w++;
    const g = r.hitGrades[0]; perf += g.perfect; tot += Object.values(g).reduce((a, b) => a + b, 0);
  }
  console.log("HUMAN v 3", (min / 6).toFixed(1), "min", (pts / 6).toFixed(0), "pts wins", w, "perfect", ((perf / tot) * 100).toFixed(1) + "%");
}
