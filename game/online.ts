// The online match view. It reuses the offline engine's drawing, HUD and animation, and
// swaps where the state comes from:
// - you: the predicted state (settled + your own inputs), so movement and swings are instant;
// - the opponent: the settled state, shown about 100 ms behind and interpolated (PRD);
// - the ball: each confirmed hit's whole flight is simulated locally. Its clock runs at
//   the opponent's delay while it is on their half and catches up to true time as it
//   crosses to yours, so it reaches you exactly when the server will judge your swing.
import { TICK_MS } from "@/sim/constants";
import type { NetClient, HitRecord } from "@/net/client";
import { pathAt, type MatchState, type SimEvent } from "@/sim/match";
import { COURT_HALF_L as HALF_LENGTH } from "@/sim/constants";
import { hudOf, OfflineEngine, snap, type EngineHooks, type LocalInput, type Snap } from "./engine";
import type { FrameView } from "./render";

const INSTANT = new Set(["swing", "hit", "serve", "whiff", "toss", "dash"]);

interface HistRow {
  tick: number;
  snap: Snap;
}

export class OnlineEngine extends OfflineEngine {
  net: NetClient;
  private hist: HistRow[] = [];
  private seen = new Set<string>();
  private lastSide: number;
  private predPrevTick = -1;
  private ownRecs = new Map<number, HitRecord>();
  lagShown = 100;

  constructor(net: NetClient, input: LocalInput, hooks: EngineHooks) {
    super(net.cfg!, 1, input, hooks, net.seat);
    this.net = net;
    this.s = net.predict() ?? net.conf!;
    this.prev = this.cur = snap(this.s);
    this.lastSide = net.conf!.players[net.seat].side;
    this.hist.push({ tick: net.conf!.tick, snap: snap(net.conf!) });
    const prevHooks = { ...net.hooks };
    net.hooks.onTick = (s) => {
      prevHooks.onTick?.(s);
      this.hist.push({ tick: s.tick, snap: snap(s) });
      if (this.hist.length > 90) this.hist.shift();
      const side = s.players[this.you].side;
      if (side !== this.lastSide) {
        this.lastSide = side;
        this.startTurn(performance.now());
      }
    };
    net.hooks.onSettled = (e, s) => {
      prevHooks.onSettled?.(e, s);
      this.settled(e, s);
    };
  }

  override start(): void {}
  override pause(): void {}
  override resume(): void {}

  override shownSimMs(wall: number): number {
    return this.net.serverMs(wall) - TICK_MS;
  }

  // the settled state, for the HUD and the post-match screen
  get conf(): MatchState {
    return this.net.conf!;
  }

  override update(now: number): number {
    if (this.over) return 0;
    const n = this.net.tick(now, (t) => this.input.sample(t, TICK_MS));
    const before = this.s;
    const pred = this.net.predict();
    if (!pred) return n;
    if (pred.tick !== this.predPrevTick) {
      this.prev = this.predPrevTick >= 0 ? snap(before) : snap(pred);
      this.predPrevTick = pred.tick;
    }
    this.s = pred;
    this.cur = snap(pred);
    for (const { e, tick } of this.net.drainPredicted()) {
      if (!INSTANT.has(e.t) || (e as { p?: number }).p !== this.you) continue;
      const key = `${e.t}:${tick}`;
      if (this.seen.has(key)) continue;
      this.seen.add(key);
      if (e.t === "hit" || e.t === "serve") this.ownRecs.set(pred.hitTick, { hitTick: pred.hitTick, hitBall: { ...pred.hitBall }, cond: pred.cond, ballVersion: 7e6 + pred.hitTick, p: this.you, settled: false });
      this.handle(e, now, now);
    }
    const lag = Math.max(100, Math.min(250, this.net.stats.lagMs + TICK_MS));
    this.lagShown += (lag - this.lagShown) * 0.05;
    if (this.net.ended && !this.over) {
      this.over = true;
      this.hooks.onOver?.(this.conf, this.net.rec!.log());
    }
    this.pushHud(now, false);
    return n;
  }

  private settled(e: SimEvent, s: MatchState): void {
    const p = (e as { p?: number }).p;
    if (INSTANT.has(e.t) && p === this.you) {
      const key = `${e.t}:${s.tick}`;
      if (this.seen.has(key)) {
        this.seen.delete(key);
        return;
      }
    }
    const now = performance.now();
    // when this tick appears on screen for the delayed opponent
    const wall = now + (s.tick * TICK_MS + this.lagShown - this.shownSimMs(now));
    const keep = this.s;
    this.s = s; // handle() reads positions from the state the event belongs to
    this.handle(e, p === this.you ? now : wall, now);
    this.s = keep;
    if (this.seen.size > 200) this.seen.clear();
  }

  protected override pushHud(now: number, force: boolean): void {
    if (!force && now - this.lastHud < 66) return;
    this.lastHud = now;
    const h = hudOf(this.conf, this.you, { paused: false, commentary: this.commentary, replay: false });
    h.powerArmed = this.s.players[this.you].powerArmed;
    h.stamina[this.you] = Math.round(this.s.players[this.you].stamina);
    this.hooks.onHud?.(h);
  }

  private histAt(t: number): Snap | null {
    const h = this.hist;
    if (!h.length) return null;
    const ft = t / TICK_MS;
    if (ft <= h[0].tick) return h[0].snap;
    for (let i = h.length - 1; i >= 0; i--) {
      if (h[i].tick <= ft) {
        const a = h[i];
        const b = h[i + 1];
        if (!b) return a.snap;
        const f = (ft - a.tick) / (b.tick - a.tick);
        const L = (x: number, y: number) => x + (y - x) * f;
        return { px: [L(a.snap.px[0], b.snap.px[0]), L(a.snap.px[1], b.snap.px[1])], py: [L(a.snap.py[0], b.snap.py[0]), L(a.snap.py[1], b.snap.py[1])], bx: L(a.snap.bx, b.snap.bx), by: L(a.snap.by, b.snap.by), bz: L(a.snap.bz, b.snap.bz) };
      }
    }
    return h[0].snap;
  }

  private records(): HitRecord[] {
    const settled = this.net.hits;
    const last = settled.length ? settled[settled.length - 1].hitTick : -1;
    const out = [...settled];
    for (const [t, r] of this.ownRecs) {
      if (t > last) out.push(r);
      else if (t < last - 600) this.ownRecs.delete(t);
    }
    return out.sort((a, b) => a.hitTick - b.hitTick);
  }

  private recAt(recs: HitRecord[], t: number): HitRecord | null {
    for (let i = recs.length - 1; i >= 0; i--) if ((recs[i].hitTick - 1) * TICK_MS <= t) return recs[i];
    return null;
  }

  override frame(now: number): FrameView {
    const f = super.frame(now);
    if (f.replay) return f;
    const shown = this.shownSimMs(now);
    const opp = 1 - this.you;
    const lag = this.lagShown;
    const o = this.histAt(shown - lag);
    if (o) f.players[opp] = this.playerView(opp, now, o.px[opp], o.py[opp]);
    const s = this.s;
    const oppServing = s.phase === "serve" && s.score.server === opp;
    if (s.phase === "rally") {
      const recs = this.records();
      const r = this.recAt(recs, shown);
      if (r) {
        const p = pathAt(r as unknown as MatchState, shown);
        const mySide = s.players[this.you].side;
        const w = Math.min(1, Math.max(0, (-p.y * mySide) / (HALF_LENGTH * 0.6)));
        const tb = shown - lag * w;
        const r2 = this.recAt(recs, tb) ?? r;
        const q = pathAt(r2 as unknown as MatchState, tb);
        f.ball = { x: q.x, y: q.y, z: q.z, visible: f.ball.visible };
      }
    } else if (oppServing && o) {
      f.ball = { x: o.bx, y: o.by, z: o.bz, visible: f.ball.visible };
    }
    return f;
  }
}
