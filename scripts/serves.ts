// Measures CPU serve speeds and aces against a scripted first-timer returner.
import { HUMAN } from "../sim/cpu";
import { cfgOf, runMatch } from "../tests/harness";

function main() {
  const rookie = { ...HUMAN, lapse: 0, reactMs: 300, timingSd: 70 };
  for (const lv of [1, 2, 3, 4, 5]) {
    let aces = 0, serves = 0, max = 0, sum = 0, pts = 0, won = 0;
    for (let k = 0; k < 6; k++) {
      const r = runMatch(cfgOf(71000 + lv * 100 + k, "short"), rookie, lv, 60, (e) => {
        if (e.t === "serve" && e.p === 1) { serves++; sum += e.kmh; if (e.kmh > max) max = e.kmh; }
      });
      aces += r.s.stats[1].aces;
      pts += r.s.stats[0].points + r.s.stats[1].points;
      won += r.s.stats[0].points;
    }
    console.log(`L${lv}: serves ${serves}, mean ${(sum / serves).toFixed(0)} km/h, max ${max}, aces ${aces}, rookie points ${((won / pts) * 100).toFixed(0)}%`);
  }
}
main();
