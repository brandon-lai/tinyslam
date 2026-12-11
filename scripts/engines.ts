// Cross-engine determinism: one seed plus one input log must give the identical state hash in
// Node, a Cloudflare Worker (local `wrangler dev`), Chrome, Firefox and WebKit.
//   npx tsx scripts/engines.ts [worker-url=http://127.0.0.1:8791]
// Start the Worker first: cd server && npx wrangler dev ../scripts/engines-worker.ts --port 8791 --ip 127.0.0.1 --name tinyslam-engines --compatibility-date 2026-10-01
import { build } from "esbuild";
import { writeFileSync } from "node:fs";
import { chromium, firefox, webkit } from "playwright";
import { newCpu, cpuInput, PARTNER } from "../sim/cpu";
import { drillFromParams } from "../sim/drill";
import { Recorder, type InputLog } from "../sim/log";
import { newMatch, step } from "../sim/match";
import { GOLDEN } from "../tests/golden";
import { cfgOf, runMatch } from "../tests/harness";
import { replayHashes } from "./engines-replay";

function drillLog(): InputLog {
  const cfg = { ...cfgOf(777, "full", "clay"), mode: "drill" as const, drill: drillFromParams(new URLSearchParams("feeder=partner&pace=brisk")) };
  const s = newMatch(cfg);
  const a = newCpu(3, 1), b = newCpu(PARTNER, 2);
  const rec = new Recorder(cfg);
  for (let t = 0; t < 3 * 60 * 60; t++) {
    const ia = cpuInput(s, 0, a), ib = cpuInput(s, 1, b);
    rec.push(ia, ib);
    step(s, [ia, ib]);
  }
  return rec.log();
}

async function main() {
  const workerUrl = process.argv[2] ?? "http://127.0.0.1:8791";
  const logs: Record<string, InputLog> = {
    golden: runMatch(GOLDEN.cfg, GOLDEN.a, GOLDEN.b, 4).rec.log(),
    "clay full set, left-handed": runMatch(cfgOf(4242, "full", "clay", { players: [{ name: "A", archetype: "counterpuncher", lefty: true }, { name: "B", archetype: "serveVolley", lefty: false }] }), 5, 3, 20).rec.log(),
    "rally practice, brisk partner": drillLog(),
  };
  const bundle = await build({
    stdin: { contents: `import { replayHashes } from "./engines-replay"; (globalThis as any).replayHashes = replayHashes;`, resolveDir: "scripts", loader: "ts" },
    bundle: true, format: "iife", write: false, target: "es2022",
  });
  const code = bundle.outputFiles[0].text;
  const results: Record<string, Record<string, { final: string; ticks: number; samples: string[] } | string>> = {};
  for (const [name, log] of Object.entries(logs)) {
    const plain = JSON.parse(JSON.stringify(log)) as InputLog;
    results[name] = { node: replayHashes(plain) };
    try {
      const r = await fetch(workerUrl, { method: "POST", body: JSON.stringify(plain) });
      results[name].worker = r.ok ? await r.json() : `HTTP ${r.status}`;
    } catch (e) {
      results[name].worker = `unreachable: ${(e as Error).message}`;
    }
  }
  const uas: Record<string, string> = {};
  for (const [label, type] of [["chrome", chromium], ["firefox", firefox], ["webkit", webkit]] as const) {
    const browser = await type.launch({ headless: true, ...(label === "chrome" ? { channel: "chrome" } : {}) });
    try {
      const page = await browser.newPage();
      await page.setContent("<!doctype html><title>engines</title>");
      await page.addScriptTag({ content: code });
      uas[label] = await page.evaluate(() => navigator.userAgent);
      for (const [name, log] of Object.entries(logs))
        results[name][label] = await page.evaluate((l) => (globalThis as unknown as { replayHashes: (x: unknown) => { final: string; ticks: number; samples: string[] } }).replayHashes(l), JSON.parse(JSON.stringify(log)));
    } finally {
      await browser.close();
    }
  }
  let allAgree = true;
  const table: Record<string, Record<string, string>> = {};
  for (const [name, per] of Object.entries(results)) {
    const ref = per.node as { final: string; samples: string[] };
    table[name] = {};
    for (const [eng, r] of Object.entries(per)) {
      const ok = typeof r !== "string" && r.final === ref.final && r.samples.join() === ref.samples.join();
      if (!ok) allAgree = false;
      table[name][eng] = typeof r === "string" ? r : `${r.final} (${r.ticks} ticks, ${r.samples.length} samples)${ok ? "" : " MISMATCH"}`;
    }
  }
  const out = { when: new Date().toISOString(), goldenExpected: GOLDEN.hash, node: process.version, userAgents: uas, results: table, allAgree };
  console.log(JSON.stringify(out, null, 2));
  writeFileSync("docs/evidence/raw/engines.json", JSON.stringify(out, null, 2) + "\n");
  if (!allAgree) process.exit(1);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
