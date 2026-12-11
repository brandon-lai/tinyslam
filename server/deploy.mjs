// Deploys the worker only from a clean tree whose HEAD is already on origin/main, stamps that
// SHA into VERSION, then checks /version on the live worker answers it.
import { execSync } from "node:child_process";

const sh = (c, o = {}) => execSync(c, { encoding: "utf8", ...o }).trim();
const dirty = sh("git status --porcelain");
if (dirty) {
  console.error(`Refusing to deploy: the tree has changes.\n${dirty}`);
  process.exit(1);
}
const sha = sh("git rev-parse HEAD");
sh("git fetch -q origin main");
if (sh(`git branch -r --contains ${sha}`).split("\n").every((b) => b.trim() !== "origin/main")) {
  console.error(`Refusing to deploy: ${sha} is not on origin/main yet. Push first.`);
  process.exit(1);
}
const out = sh(`npx wrangler deploy --var VERSION:${sha}`, { stdio: ["inherit", "pipe", "inherit"] });
console.log(out);
const url = out.match(/https:\/\/tinyslam-server\.[a-z0-9-]+\.workers\.dev/)?.[0];
if (!url) {
  console.error("Deployed, but couldn't read the workers.dev URL from wrangler's output.");
  process.exit(1);
}
// For a while after a deploy, some requests still reach the old version: a gate run right
// after the first /version match got 404s from routes the old version didn't have. So wait
// for 20 matching answers in a row, a second apart.
let streak = 0;
for (let i = 0; i < 180 && streak < 20; i++) {
  const live = await fetch(`${url}/version`, { cache: "no-store" }).then((r) => r.json()).catch(() => ({}));
  streak = live.sha === sha ? streak + 1 : 0;
  await new Promise((r) => setTimeout(r, 1000));
}
if (streak >= 20) {
  console.log(`/version answers ${sha} at ${url} (20 times in a row)`);
  process.exit(0);
}
console.error(`/version never answered ${sha}`);
process.exit(1);
