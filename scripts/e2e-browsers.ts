// Phase 3 gate across engines: each room seats one Node bot against one bot running inside a
// real Firefox or WebKit page (Playwright), both behind injected latency and jitter.
//   npx tsx scripts/e2e-browsers.ts <server-url> <page-url> [rooms=4] [browser=firefox|webkit] [format=short]
// <page-url> is any page on an allowed origin (the browser seat's Origin header comes from it).
import { build } from "esbuild";
import { firefox, webkit, chromium } from "playwright";
import { playSeat, type SeatResult } from "./bot-seat";

async function main() {
  const [base = "http://127.0.0.1:8790", pageUrl = "http://127.0.0.1:5240/settings", roomsArg = "4", which = "firefox", format = "short"] = process.argv.slice(2);
  const ORIGIN = new URL(pageUrl).origin;
  const oneWay = Number(process.env.ONEWAY ?? 60);
  const jitter = Number(process.env.JITTER ?? 20);
  const rooms = Number(roomsArg);
  const bundle = await build({
    stdin: { contents: `import { playSeat } from "./bot-seat"; (globalThis as any).playSeat = playSeat;`, resolveDir: "scripts", loader: "ts" },
    bundle: true,
    format: "iife",
    write: false,
    target: "es2022",
  });
  const code = bundle.outputFiles[0].text;
  const browserType = which === "webkit" ? webkit : which === "chromium" ? chromium : firefox;
  const browser = await browserType.launch({ headless: true });
  const t0 = performance.now();
  try {
    const results = await Promise.all(
      Array.from({ length: rooms }, async (_, i) => {
        const r = await fetch(`${base}/api/rooms`, { method: "POST", headers: { Origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify({ format, surface: ["hard", "clay", "grass"][i % 3] }) });
        if (!r.ok) throw new Error(`create room: ${r.status} ${await r.text()}`);
        const { id } = (await r.json()) as { id: string };
        const page = await browser.newPage();
        await page.goto(pageUrl);
        await page.addScriptTag({ content: code });
        const tok = () => [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, "0")).join("");
        const node = playSeat({ base, room: id, token: tok(), name: "Node", cpuSeed: 300 + i * 2, oneWay, jitter, makeWs: (u) => new WebSocket(u, { headers: { Origin: ORIGIN } } as unknown as string[]) });
        // A string, not a function: tsx compiles functions with an injected __name helper
        // that doesn't exist in the page.
        const opts = JSON.stringify({ base, room: id, token: tok(), name: which, cpuSeed: 301 + i * 2, oneWay, jitter });
        const inBrowser = page.evaluate(`playSeat({ ...${opts}, makeWs: (u) => new WebSocket(u) })`) as Promise<SeatResult>;
        const [a, b] = await Promise.all([node, inBrowser]);
        const health = await (await fetch(`${base}/health?room=${id}`)).json().catch(() => ({}));
        await page.close();
        return { room: id, node: a, browser: b, sameFinalHash: a.finalHash === b.finalHash, late: (health.core?.seats ?? []).map((s: { late: number }) => s.late) };
      }),
    );
    for (const r of results) console.log(JSON.stringify(r));
    const sum = (f: (s: SeatResult) => number) => results.reduce((n, r) => n + f(r.node) + f(r.browser), 0);
    const points = results.reduce((n, r) => n + r.node.points, 0);
    const desyncs = sum((s) => s.desyncs);
    console.log(
      JSON.stringify({
        summary: true,
        browser: which,
        ua: results[0]?.browser.ua,
        rooms,
        points,
        desyncs,
        desyncsPer100Points: points ? +((desyncs * 100) / points).toFixed(3) : null,
        hashChecks: sum((s) => s.hashChecks),
        hitChecks: sum((s) => s.hitChecks),
        hitMismatches: sum((s) => s.hitMismatches),
        ownHits: sum((s) => s.ownHits),
        gradeMismatches: sum((s) => s.gradeMismatches),
        gradeMismatchesIntact: sum((s) => s.gradeMismatchesIntact),
        shiftedInputs: sum((s) => s.shiftedInputs),
        finalHashesAgree: results.every((r) => r.sameFinalHash),
        oneWay,
        jitter,
        minutes: +((performance.now() - t0) / 60000).toFixed(1),
      }),
    );
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
