// Frame-time probe for a CPU match (/play?...). Plays with real key events, the way
// bot.js does, and records requestAnimationFrame intervals: at 60 Hz a frame that makes
// vsync lands at 16.7 ms. Run as probe.mjs's PRE with GPU=1; read window.__out.
//   window.__dur (ms, default 30000) sets the run length.
(async () => {
  const T = window.__tinyslam, e = T.engine, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (c, d) => window.dispatchEvent(new KeyboardEvent(d ? "keydown" : "keyup", { code: c, bubbles: true }));
  const errs = [];
  window.addEventListener("error", (x) => errs.push(String(x.message)));
  const ft = [];
  let last = performance.now(), run = true;
  const raf = (t) => { ft.push(t - last); last = t; if (run) requestAnimationFrame(raf); };
  requestAnimationFrame(raf);
  await wait(1500);
  key("Enter", 1); key("Enter", 0);
  await wait(800);
  let held = null, mv = null, hits = 0;
  const t0 = performance.now(), DUR = +(window.__dur || 30000);
  while (performance.now() - t0 < DUR) {
    const s = e.s, now = (s.tick * 1000) / 60, p = s.players[e.you];
    if (s.phase === "serve" && s.score.server === e.you) { key("KeyJ", 1); await wait(350); key("KeyJ", 0); await wait(500); continue; }
    const c = T.contactFor(s, e.you);
    if (c) {
      const dt = c.tc - now, want = c.lateral > 0.3 ? "KeyD" : c.lateral < -0.3 ? "KeyA" : null;
      if (want !== mv) { if (mv) key(mv, 0); if (want) key(want, 1); mv = want; }
      if (!held && dt < 260 && dt > 40) { held = Math.random() < 0.5 ? "KeyJ" : "KeyK"; key(held, 1); }
      if (held && dt <= 8 + (Math.random() * 40 - 20)) { key(held, 0); held = null; hits++; }
    } else {
      if (mv) { key(mv, 0); mv = null; }
      if (held && s.phase !== "rally") { key(held, 0); held = null; }
    }
    await wait(4);
  }
  run = false;
  if (mv) key(mv, 0);
  if (held) key(held, 0);
  const f = ft.slice(30).sort((a, b) => a - b), q = (x) => f[Math.floor(x * (f.length - 1))];
  const cv = document.querySelector("canvas");
  window.__out = {
    p50: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2), p99: +q(0.99).toFixed(2), max: +f[f.length - 1].toFixed(1),
    over20: f.filter((x) => x > 20).length, frames: f.length, hits,
    buffer: cv ? `${cv.width}x${cv.height}` : null, dpr: devicePixelRatio, errs,
  };
  return 1;
})();
