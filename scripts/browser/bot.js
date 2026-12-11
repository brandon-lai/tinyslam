// In-page scripted player for probe.mjs PRE. Drives the real keyboard path with
// synthetic KeyboardEvents: runs to line up with the ball, holds J, and releases at the
// ideal contact plus human-like noise. Needs /play?debug=1. Results on window.__bot.
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  while (!window.__tinyslam) await sleep(50);
  const T = window.__tinyslam;
  const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
  key("keydown", "Enter");
  await sleep(100);
  const bot = (window.__bot = { swings: 0, latency: [], noise: Number(window.__BOT_NOISE ?? 28), log: [] });
  // Latency: the first rendered frame whose own player is in a swing, after each keyup.
  const render = T.renderer.render.bind(T.renderer);
  let pendingUp = null;
  let framesSince = 0;
  bot.frames = [];
  T.renderer.render = (f) => {
    if (pendingUp !== null) framesSince++;
    render(f);
    if (pendingUp !== null && f.players[T.engine.you].swing >= 0) {
      bot.latency.push(performance.now() - pendingUp);
      bot.frames.push(framesSince);
      pendingUp = null;
    }
  };
  const gauss = () => {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  let held = new Set();
  const hold = (code, on) => {
    if (on && !held.has(code)) (held.add(code), key("keydown", code));
    if (!on && held.has(code)) (held.delete(code), key("keyup", code));
  };
  let charging = false;
  let serveState = 0;
  const until = Date.now() + Number(window.__BOT_MS ?? 60000);
  while (Date.now() < until && !T.engine.over) {
    const e = T.engine, s = e.s, me = s.players[e.you];
    const now = performance.now();
    const shown = e.shownSimMs(now);
    // serving: toss, then hit at the apex
    if (s.phase === "serve" && s.score.server === e.you) {
      if (!s.tossing && serveState === 0 && s.phaseTick + 40 < s.tick) { key("keydown", "KeyJ"); key("keyup", "KeyJ"); serveState = 1; }
      const m = e.serveMeter(now);
      if (m && serveState === 1 && m.t > 0.97 + gauss() * 0.03) { key("keydown", "KeyJ"); key("keyup", "KeyJ"); serveState = 2; }
    } else serveState = 0;
    const c = T.contactFor(s, e.you);
    // move to put the ball on the forehand side, about 0.7 m out
    if (s.phase === "rally" && s.lastHitter === 1 - e.you) {
      const want = (c ? c.x : s.ball.x) - me.side * -0.7 * me.hand;
      const dx = want - me.x;
      const screenRight = me.side < 0 ? dx > 0.15 : dx < -0.15;
      const screenLeft = me.side < 0 ? dx < -0.15 : dx > 0.15;
      hold("KeyD", screenRight); hold("KeyA", screenLeft);
      if (c && !charging && c.tc - shown < 700) { hold("KeyJ", true); charging = true; bot.target = c.tc + gauss() * bot.noise; }
      if (charging && shown >= bot.target) {
        hold("KeyJ", false); charging = false; bot.swings++; pendingUp = performance.now(); framesSince = 0;
      }
    } else {
      hold("KeyD", false); hold("KeyA", false);
      if (charging) { hold("KeyJ", false); charging = false; }
    }
    await new Promise((r) => requestAnimationFrame(r));
  }
  for (const c of [...held]) hold(c, false);
  const st = T.engine.s.stats[T.engine.you];
  bot.grades = st.grades; bot.shots = st.shots; bot.points = [T.engine.s.stats[0].points, T.engine.s.stats[1].points];
  bot.score = T.engine.s.score;
  bot.done = true;
})();
