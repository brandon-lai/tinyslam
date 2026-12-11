// Ranked end to end in two real Chrome sessions, each with its own virtual passkey
// authenticator (CDP WebAuthn): sign up, sign out, sign back in with the passkey, queue,
// accept, play a whole ranked match by serving and swinging on J, and read the post-match
// rating line on both sides. Then the profile, account and leaderboard pages.
//   [PLACED=1] npx tsx scripts/e2e-ranked.ts <site-url> [out-dir=/tmp/ts-e2e-ranked] [play|forfeit]
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium, type Page } from "playwright";

async function main() {
  const [site = "http://localhost:5240", out = "/tmp/ts-e2e-ranked", mode = "play"] = process.argv.slice(2);
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--autoplay-policy=no-user-gesture-required"] });
  const vp = { width: 1440, height: 900 };
  const tag = Math.random().toString(36).slice(2, 6);
  const names = [`Lob ${tag}`, `Volley ${tag}`];
  const pages: Page[] = [];
  const errors: string[] = [];
  for (const n of names) {
    const ctx = await browser.newContext({ viewport: vp });
    const p = await ctx.newPage();
    const cdp = await ctx.newCDPSession(p);
    await cdp.send("WebAuthn.enable", { enableUI: false });
    await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
    p.on("pageerror", (e) => errors.push(`${n} pageerror ${e.message}`));
    p.on("console", (m) => m.type() === "error" && !/status of 401/.test(m.text()) && errors.push(`${n} console ${m.text()}`));
    pages.push(p);
  }
  const [a, b] = pages;
  const shot = (p: Page, name: string) => p.screenshot({ path: `${out}/${name}.png` });
  const step = (s: string) => console.log(`${new Date().toISOString().slice(11, 19)} ${s}`);
  const text = async (p: Page, sel = "main") => (await p.locator(sel).first().innerText()).replace(/\s+/g, " ");
  try {
    for (const [i, p] of pages.entries()) {
      step(`${names[i]}: sign up`);
      await p.goto(`${site}/online/ranked`);
      await p.waitForSelector("#acct-name", { timeout: 20000 });
      if (i === 0) await shot(p, "ranked-signed-out");
      await p.fill("#acct-name", names[i]);
      await p.getByRole("button", { name: "Make an account with a passkey" }).click();
      await p.getByRole("button", { name: "Find a match" }).waitFor({ timeout: 20000 });
      if (i === 0) await shot(p, "ranked-signed-in");
    }
    step("B: sign out and back in with the passkey");
    await b.goto(`${site}/account`);
    await b.getByRole("button", { name: "Sign out" }).click();
    await b.getByRole("button", { name: "Sign in with your passkey" }).click();
    await b.getByText(`Signed in as ${names[1]}`).waitFor({ timeout: 20000 });
    await shot(b, "account");
    step(`account B: ${(await text(b)).slice(0, 200)}`);

    if (process.env.PLACED) {
      // A fresh account hides its rating for 10 matches (PRD placement), and two test accounts
      // may meet only twice an hour, so playing through placement isn't practical. PLACED=1
      // marks both new accounts as placed (10 matches, 5 won, 5 lost) straight in D1, so the
      // real match that follows shows its rating change on both post-match screens.
      const where = /localhost|127\.0\.0\.1/.test(site) ? "--local" : "--remote";
      const sql = `UPDATE accounts SET matches = 10, wins = 5, losses = 5 WHERE name IN ('${names[0]}', '${names[1]}')`;
      step(`seed placed: ${sql} (${where})`);
      execFileSync("npx", ["wrangler@4", "d1", "execute", "tinyslam-db", where, "--command", sql], { cwd: "server", stdio: "ignore" });
    }

    step("both queue");
    for (const p of pages) {
      await p.goto(`${site}/online/ranked`);
      await p.getByRole("button", { name: "Find a match" }).click();
    }
    await Promise.all(pages.map((p) => p.getByRole("button", { name: /accept/i }).waitFor({ timeout: 30000 })));
    await shot(a, "ranked-found");
    step(`found A: ${(await text(a, "[role=alertdialog]")).slice(0, 200)}`);
    for (const p of pages) await p.getByRole("button", { name: /accept/i }).click();
    await Promise.all(pages.map((p) => p.waitForSelector("canvas[role=img]", { timeout: 30000 })));
    if (a.url() !== b.url()) throw new Error("the two players landed in different rooms");
    step(`in the match ${a.url()}`);
    await a.waitForTimeout(6000);
    await shot(a, "ranked-play-a");
    step(`rail A: ${(await text(a, "aside")).slice(0, 240)}`);

    if (mode === "forfeit") {
      await b.keyboard.press("Escape");
      await b.getByText("Leave (forfeit after 30 s)").click();
      await a.getByText(/didn.t come back within 30 seconds/).first().waitFor({ timeout: 60000 });
    } else {
      // Whoever serves serves; whoever receives swings. Each point is over in seconds.
      const t0 = Date.now();
      let done = false;
      const over = (p: Page) => p.locator("#pm-title").isVisible().catch(() => false);
      const drive = async (p: Page, phase: number) => {
        await p.waitForTimeout(phase);
        while (!done) {
          await p.keyboard.down("KeyJ");
          await p.waitForTimeout(450 + Math.random() * 150);
          await p.keyboard.up("KeyJ");
          await p.waitForTimeout(700 + Math.random() * 400);
          if (await over(p)) done = true;
          if (Date.now() - t0 > 25 * 60_000) throw new Error("the match took over 25 minutes");
        }
      };
      let last = 0;
      const watch = (async () => {
        while (!done) {
          await a.waitForTimeout(30_000);
          const sb = await text(a, "[aria-label*=core]").catch(() => "");
          const m = Math.round((Date.now() - t0) / 60000);
          if (m !== last) step(`${m} min: ${sb.slice(0, 120)}`);
          last = m;
        }
      })();
      await Promise.all([drive(a, 0), drive(b, 300), watch]);
      await Promise.all(pages.map((p) => p.locator("#pm-title").waitFor({ timeout: 20000 })));
      await b.waitForTimeout(1000);
      await shot(b, "ranked-post-match-b");
      step(`post-match B: ${(await text(b, "section[aria-labelledby=pm-title]")).slice(0, 260)}`);
    }
    await a.waitForTimeout(1000);
    await shot(a, "ranked-post-match-a");
    step(`post-match A: ${(await text(a, "section[aria-labelledby=pm-title]")).slice(0, 260)}`);
    if (process.env.PLACED && mode === "play") {
      for (const [i, p] of pages.entries()) {
        // Match the sentence, not a class: the rating line's styling has changed before.
        const all = await text(p, "section[aria-labelledby=pm-title]");
        const line = all.match(/Rating \d+ → \d+ \([+−±-]\d+\)\.[^.]*\d+ → \d+/)?.[0];
        step(`rating line ${"AB"[i]}: ${line ?? "(none)"}`);
        if (!line) throw new Error(`no rating change on ${names[i]}'s post-match: ${all.slice(0, 300)}`);
      }
    }

    await a.goto(`${site}/profile/${encodeURIComponent(names[0])}`);
    await a.getByText(/ranked match/).first().waitFor({ timeout: 20000 });
    await shot(a, "profile");
    step(`profile A: ${(await text(a)).slice(0, 300)}`);
    await a.goto(`${site}/leaderboard`);
    await a.waitForTimeout(2500);
    await shot(a, "leaderboard");
    step(`leaderboard: ${(await text(a)).slice(0, 200)}`);
    if (errors.length) throw new Error("browser errors:\n" + errors.slice(0, 20).join("\n"));
    step("OK");
  } catch (e) {
    for (const [i, p] of pages.entries()) {
      await shot(p, `fail-${i}`).catch(() => null);
      console.log(`page ${i} at failure: ${(await text(p).catch(() => "")).slice(0, 400)}`);
    }
    if (errors.length) console.log("browser errors:\n" + errors.slice(0, 20).join("\n"));
    throw e;
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
