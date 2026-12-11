// Online UI end to end in two real browser tabs: private link (make, share, join, count,
// play, one player leaves, forfeit after 30 s, post-match on the other), then the casual
// queue (both queue, both accept, both land in the same room).
//   npx tsx scripts/e2e-ui.ts <site-url> [out-dir=/tmp/ts-e2e] [browser=chrome|firefox|webkit]
import { mkdirSync } from "node:fs";
import { chromium, firefox, webkit, type Page } from "playwright";

async function main() {
  const [site = "http://127.0.0.1:5240", out = "/tmp/ts-e2e", which = "chrome"] = process.argv.slice(2);
  mkdirSync(out, { recursive: true });
  const browser =
    which === "firefox" ? await firefox.launch() : which === "webkit" ? await webkit.launch() : await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--autoplay-policy=no-user-gesture-required"] });
  const vp = { width: 1440, height: 900 };
  const a = await (await browser.newContext({ viewport: vp })).newPage();
  const b = await (await browser.newContext({ viewport: vp })).newPage();
  const errors: string[] = [];
  for (const [n, p] of [["A", a], ["B", b]] as const) {
    p.on("pageerror", (e) => errors.push(`${n} pageerror ${e.message}`));
    p.on("console", (m) => m.type() === "error" && errors.push(`${n} console ${m.text()}`));
  }
  const shot = (p: Page, name: string) => p.screenshot({ path: `${out}/${name}.png` });
  const step = (s: string) => console.log(`${new Date().toISOString().slice(11, 19)} ${s}`);
  try {
    // ---- private link
    step("private: make the link");
    await a.goto(`${site}/online/private`);
    await a.fill("#pname", "Ada");
    await a.getByRole("button", { name: "Make the link" }).click();
    await a.waitForSelector("#share", { timeout: 15000 });
    const share = await a.inputValue("#share");
    step(`share ${share}`);
    await shot(a, "private-waiting");
    await b.goto(share);
    await b.waitForSelector("#pname");
    await b.fill("#pname", "Bo");
    await shot(b, "private-join");
    await b.getByRole("button", { name: "Join the match" }).click();
    await Promise.all([a.waitForSelector("canvas[role=img]", { timeout: 20000 }), b.waitForSelector("canvas[role=img]", { timeout: 20000 })]);
    step("both in the match");
    await a.waitForTimeout(1500);
    await shot(a, "private-countdown-a");
    await a.waitForTimeout(3500);
    // serve (hold J, release) and move a little on both sides
    for (let k = 0; k < 3; k++) {
      await a.keyboard.down("KeyJ");
      await a.waitForTimeout(500);
      await a.keyboard.up("KeyJ");
      await b.keyboard.down("KeyD");
      await b.waitForTimeout(400);
      await b.keyboard.up("KeyD");
      await a.waitForTimeout(1200);
    }
    await shot(a, "private-play-a");
    await shot(b, "private-play-b");
    const railA = await a.locator("aside, [data-rail]").first().innerText().catch(() => "");
    step(`rail A: ${railA.replace(/\s+/g, " ").slice(0, 200)}`);
    step("B leaves");
    await b.keyboard.press("Escape");
    await b.getByText("Leave (forfeit after 30 s)").click();
    await b.waitForURL(`${site}/`);
    await a.waitForTimeout(3000);
    await shot(a, "private-opponent-away");
    await a.getByText(/didn.t come back within 30 seconds/).first().waitFor({ timeout: 45000 });
    await a.waitForTimeout(1000);
    await shot(a, "private-post-match-forfeit");
    step(`post-match A: ${(await a.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 300)}`);

    // ---- casual queue
    step("casual: both queue");
    for (const [p, n] of [[a, "Ada"], [b, "Bo"]] as const) {
      await p.goto(`${site}/online/casual`);
      await p.waitForSelector("#pname");
      await p.fill("#pname", n);
    }
    await a.getByRole("button", { name: "Find a match" }).click();
    await a.waitForTimeout(1500);
    await shot(a, "casual-searching");
    await b.getByRole("button", { name: "Find a match" }).click();
    await Promise.all([a.getByRole("button", { name: /accept/i }).waitFor({ timeout: 20000 }), b.getByRole("button", { name: /accept/i }).waitFor({ timeout: 20000 })]);
    await shot(a, "casual-found");
    await a.getByRole("button", { name: /accept/i }).click();
    await b.getByRole("button", { name: /accept/i }).click();
    await Promise.all([a.waitForSelector("canvas[role=img]", { timeout: 20000 }), b.waitForSelector("canvas[role=img]", { timeout: 20000 })]);
    await a.waitForTimeout(6000);
    await shot(a, "casual-play-a");
    await shot(b, "casual-play-b");
    step(`casual urls ${a.url()} ${b.url()}`);
    if (a.url() !== b.url()) throw new Error("the two players landed in different rooms");
    step("OK");
  } finally {
    if (errors.length) console.log("browser errors:\n" + errors.slice(0, 20).join("\n"));
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
