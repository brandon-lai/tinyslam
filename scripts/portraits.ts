// Saves every bot portrait to public/bots/<id>.png from the dev-only page.
// Usage: npx next dev -p 5241 & then npx tsx scripts/portraits.ts http://localhost:5241
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";

async function main() {
  const base = process.argv[2] ?? "http://localhost:5241";
  const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  try {
    const page = await browser.newPage();
    await page.goto(`${base}/dev/portraits`);
    await page.waitForFunction("!!window.__portraits", null, { timeout: 120000 });
    const shots = (await page.evaluate("window.__portraits")) as Record<string, string>;
    mkdirSync("public/bots", { recursive: true });
    for (const [id, url] of Object.entries(shots)) writeFileSync(`public/bots/${id}.png`, Buffer.from(url.split(",")[1], "base64"));
    console.log(Object.keys(shots).length, "portraits");
  } finally {
    await browser.close();
  }
}
main();
