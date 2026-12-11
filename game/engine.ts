// The match loop in the browser: a fixed 60 Hz sim driven by requestAnimationFrame, drawn
// one tick behind with interpolation. Offline it steps the sim itself against a CPU; the
// online client (game/net.ts) feeds it confirmed state instead.
import { IN, TICK_MS, TARGET_FLASH_MS, type Surface } from "@/sim/constants";
import { cpuInput, newCpu, type Cpu, type CpuProfile } from "@/sim/cpu";
import { newDrillState, type DrillConfig, type DrillShot } from "@/sim/drill";
import { Recorder, type InputLog } from "@/sim/log";
import { chargeFraction, contactFor, hashState, newMatch, pathAt, step, tossApexMs, type Input, type MatchConfig, type MatchState, type SimEvent } from "@/sim/match";
import { pointCall } from "@/sim/rules";
import type { FrameView, PlayerView } from "./render";

export interface HudState {
  names: [string, string];
  you: number;
  sets: [number, number][];
  games: [number, number];
  points: [string, string];
  server: number;
  serveKmh: number;
  call: string;
  phase: MatchState["phase"];
  serveNum: number;
  stamina: [number, number];
  powerArmed: boolean;
  paused: boolean;
  commentary: { id: number; text: string }[];
  winner: number;
  replay: boolean;
  tiebreak: boolean;
  matchTiebreak: boolean;
  drill: DrillHud | null;
}

// Rally practice HUD: the count replaces the score.
export interface DrillHud {
  cfg: DrillConfig;
  count: number;
  best: number; // this session (the screen adds the saved best per setup)
  last: number;
  rallies: number;
  avg: number;
  ended: string;
  grades: { perfect: number; good: number; early: number; late: number; miss: number };
  shots: Partial<Record<DrillShot, number>>;
}

export interface Popup {
  id: number;
  text: string;
  kind: string;
  x: number;
  y: number;
  born: number;
}

export interface EngineHooks {
  onEvent?: (e: SimEvent, s: MatchState) => void;
  onHud?: (h: HudState) => void;
  onOver?: (s: MatchState, log: InputLog) => void;
}

const SWING_MS = 260;

export function hudOf(s: MatchState, you: number, extra: { paused: boolean; commentary: HudState["commentary"]; replay: boolean }): HudState {
  const sc = s.score;
  const label = (p: number) => {
    if (sc.tiebreak) return String(sc.points[p]);
    const a = sc.points[p];
    const b = sc.points[1 - p];
    if (a >= 3 && b >= 3) return a === b ? "40" : a > b ? "AD" : "40";
    return ["0", "15", "30", "40"][Math.min(a, 3)];
  };
  return {
    names: [s.cfg.players[0].name, s.cfg.players[1].name],
    you,
    sets: sc.sets.map((x) => [x[0], x[1]] as [number, number]),
    games: [sc.games[0], sc.games[1]],
    points: [label(0), label(1)],
    server: sc.server,
    serveKmh: s.lastServeKmh,
    call: pointCall(sc),
    phase: s.phase,
    serveNum: s.serveNum,
    stamina: [Math.round(s.players[0].stamina), Math.round(s.players[1].stamina)],
    powerArmed: s.players[you].powerArmed,
    paused: extra.paused,
    commentary: extra.commentary,
    winner: sc.winner,
    replay: extra.replay,
    tiebreak: sc.tiebreak,
    matchTiebreak: sc.matchTiebreak,
    drill: s.drill
      ? {
          cfg: s.cfg.drill!,
          count: s.drill.count,
          best: s.drill.best,
          last: s.drill.last,
          rallies: s.drill.rallies,
          avg: s.drill.rallies ? s.drill.sum / s.drill.rallies : 0,
          ended: s.drill.ended,
          grades: { ...s.drill.grades },
          shots: { ...s.drill.shots },
        }
      : null,
  };
}

export interface Snap {
  px: [number, number];
  py: [number, number];
  bx: number;
  by: number;
  bz: number;
}

export function snap(s: MatchState): Snap {
  return { px: [s.players[0].x, s.players[1].x], py: [s.players[0].y, s.players[1].y], bx: s.ball.x, by: s.ball.y, bz: s.ball.z };
}

export interface LocalInput {
  sample(nextTick: number, tickMs: number): Input;
}

// Commentary lines from sim events. Plain and short: it scrolls in the right rail.
export function commentaryFor(e: SimEvent, s: MatchState): string | null {
  // Offline, your own name is "You": lower-case it mid-sentence and conjugate for it.
  const n = (p: number) => (s.cfg.players[p].name === "You" ? "you" : s.cfg.players[p].name);
  const you = (p: number) => s.cfg.players[p].name === "You";
  switch (e.t) {
    case "serve":
      return e.grade === "perfect" ? (you(e.p) ? `You find the sweet spot: ${e.kmh} km/h` : `${n(e.p)} finds the sweet spot: ${e.kmh} km/h`) : null;
    case "fault":
      return e.double ? `Double fault, ${n(e.p)}` : e.reason.includes("close") ? "Fault, by a whisker" : null;
    case "let":
      return "Let. First serve again.";
    case "point": {
      const w = n(e.w);
      if (e.reason === "ace") return `Ace from ${w}`;
      if (e.reason === "double fault") return null;
      if (e.close) return `Out by a hair. Point to ${w}`;
      if (e.reason === "winner") return e.rally >= 9 ? (you(e.w) ? `You win a ${e.rally}-shot rally` : `${w} wins a ${e.rally}-shot rally`) : `Clean winner, ${w}`;
      if (e.reason === "net") return `Into the net. Point to ${w}`;
      if (e.reason === "out") return e.rally >= 9 ? `Long rally ends wide. Point to ${w}` : `Long. Point to ${w}`;
      return null;
    }
    case "changeover":
      return "Change of ends";
    case "match":
      return (you(e.w) ? "Game, set and match to you" : `Game, set and match: ${n(e.w)}`);
    case "clockWarning":
      return `Serve clock warning, ${n(e.p)}`;
    case "rallyEnd": {
      if (e.count === 0) return null;
      const serve = s.cfg.drill?.focus === "serve";
      const why = e.reason === "net" ? "the net" : e.reason.startsWith("out") ? (serve ? "a serve out" : "a ball out") : e.reason === "winner" ? (e.by === 0 ? "a ball the partner couldn't reach" : "a ball you didn't reach") : e.reason;
      return e.best && e.count >= 5 ? `New best: ${e.count}, ended by ${why}` : `${e.count} in a row, ended by ${why}`;
    }
    default:
      return null;
  }
}

export class OfflineEngine {
  s: MatchState;
  you: number;
  cpu: Cpu;
  rec: Recorder;
  protected input: LocalInput;
  protected hooks: EngineHooks;
  protected origin = 0;
  protected prev: Snap;
  protected cur: Snap;
  protected pausedAt: number | null = null;
  protected raf = 0;
  protected lastHud = 0;
  protected commentary: HudState["commentary"] = [];
  protected cid = 0;
  // Animation state keyed by wall time.
  swingStart: [number, number] = [-1e9, -1e9];
  swingFh: [boolean, boolean] = [true, true];
  runPhase: [number, number] = [0, 0];
  private targetAt = -1e9;
  private target = { x: 0, y: 0 };
  private turn = 0;
  private turnFrom = 0;
  private turnTarget = 0;
  private turnStart = -1e9;
  reducedMotion = false;
  fade = 1; // canvas opacity for the reduced-motion changeover cross-fade
  yaw = 0;
  zoom = 1;
  popups: Popup[] = [];
  private popId = 0;
  // Close-call replay: the last ~2.4 s of frames, replayed while the sim holds the point.
  private history: { t: number; f: FrameView }[] = [];
  private replay: { at: number; start: number; focus: { x: number; y: number }; frames: { t: number; f: FrameView }[] | null } | null = null;
  over = false;
  oppShirt = 0xb5523b; // a player-style bot wears its own accent

  constructor(cfg: MatchConfig, cpuLevel: number | CpuProfile, input: LocalInput, hooks: EngineHooks, you = 0) {
    this.s = newMatch(cfg);
    this.you = you;
    this.cpu = newCpu(cpuLevel, (cfg.seed ^ 0x5bd1e995) | 0);
    this.input = input;
    this.hooks = hooks;
    this.rec = new Recorder(cfg);
    this.prev = snap(this.s);
    this.cur = snap(this.s);
    this.turn = this.turnTarget = this.turnFrom = this.s.players[you].side > 0 ? Math.PI : 0;
  }

  start(now = performance.now()): void {
    this.origin = now - this.s.tick * TICK_MS;
  }

  // The sim time on screen at wall time `wall`: one tick behind the newest state.
  shownSimMs(wall: number): number {
    const at = this.pausedAt ?? wall;
    return at - this.origin - TICK_MS;
  }

  get paused(): boolean {
    return this.pausedAt !== null;
  }

  pause(now = performance.now()): void {
    if (this.pausedAt === null && !this.over) {
      this.pausedAt = now;
      this.pushHud(now, true);
    }
  }

  resume(now = performance.now()): void {
    if (this.pausedAt !== null) {
      this.origin += now - this.pausedAt;
      this.pausedAt = null;
      this.pushHud(now, true);
    }
  }

  // Local keyup: start the swing animation now, before the sim confirms it (input to
  // swing start within one frame).
  localSwing(wall: number): void {
    if (this.paused) return;
    const s = this.s;
    const p = s.players[this.you];
    if (!p.charging || p.swing !== 0) return;
    this.swingStart[this.you] = wall;
    const c = contactFor(s, this.you);
    this.swingFh[this.you] = c ? c.lateral * p.hand >= 0 : true;
  }

  // Advance the sim to wall time `now`. Returns ticks stepped.
  update(now: number): number {
    if (this.pausedAt !== null || this.over) return 0;
    let n = 0;
    while (now >= this.origin + (this.s.tick + 1) * TICK_MS && n < 12) {
      this.tick(now);
      n++;
    }
    if (n === 12) this.origin = now - this.s.tick * TICK_MS; // fell far behind (tab was asleep)
    this.pushHud(now, false);
    return n;
  }

  protected tick(now: number): void {
    const s = this.s;
    const me: Input = this.input.sample(s.tick + 1, TICK_MS);
    const cpu = cpuInput(s, 1 - this.you, this.cpu);
    const inputs: [Input, Input] = this.you === 0 ? [me, cpu] : [cpu, me];
    this.prev = this.cur;
    const sideBefore = s.players[this.you].side;
    step(s, inputs);
    this.rec.push(inputs[0], inputs[1]);
    this.cur = snap(s);
    const wall = this.origin + s.tick * TICK_MS + TICK_MS; // when this tick is on screen
    for (const e of s.events) this.handle(e, wall, now);
    if (s.players[this.you].side !== sideBefore) this.startTurn(now);
    if (s.phase === "over" && !this.over) {
      this.over = true;
      this.hooks.onOver?.(s, this.rec.log());
    }
  }

  protected say(text: string): void {
    this.commentary = [{ id: ++this.cid, text }, ...this.commentary].slice(0, 6);
  }

  private popup(text: string, kind: string, x: number, y: number, born: number): void {
    this.popups = [...this.popups.filter((p) => born - p.born < 900), { id: ++this.popId, text, kind, x, y, born }];
  }

  protected handle(e: SimEvent, wall: number, now: number): void {
    const s = this.s;
    if (e.t === "swing" && e.p !== this.you) {
      this.swingStart[e.p] = wall;
      const c = contactFor(s, e.p);
      const p = s.players[e.p];
      this.swingFh[e.p] = c ? c.lateral * p.hand >= 0 : true;
    }
    if (e.t === "swing" && e.p === this.you && this.swingStart[this.you] < now - 200) {
      this.swingStart[this.you] = wall; // e.g. an auto-release
    }
    if (e.t === "hit") {
      this.swingFh[e.p] = e.fh;
      if (e.p === this.you) {
        this.target = { x: e.tx, y: e.ty };
        this.targetAt = wall;
      }
      const p = s.players[e.p];
      const label = e.grade === "perfect" ? "Perfect" : e.grade === "good" ? "Good" : e.grade === "early" ? "Early" : e.grade === "late" ? "Late" : "Miss";
      if (e.p === this.you) this.popup(e.lunge ? `${label} · lunge` : label, e.grade, p.x, p.y, wall);
    }
    if (e.t === "serve" && e.p === this.you) {
      const p = s.players[e.p];
      this.popup(e.grade === "perfect" ? "Perfect" : e.grade === "good" ? "Good" : e.grade === "early" ? "Early" : "Late", e.grade, p.x, p.y, wall);
      this.target = { x: e.tx, y: e.ty };
      this.targetAt = wall;
    }
    if (e.t === "whiff" && e.p === this.you) {
      const p = s.players[e.p];
      this.popup("Miss", "miss", p.x, p.y, wall);
    }
    // The sim holds the point REPLAY_S longer; show the last 1.6 s at 0.8× speed.
    if ((e.t === "point" && e.close) || (e.t === "fault" && s.closeCall)) {
      this.replay = { at: wall, start: wall + 650, focus: e.t === "point" && e.close ? e.close : s.closeCall!, frames: null };
    }
    const line = commentaryFor(e, s);
    if (line) this.say(line);
    this.hooks.onEvent?.(e, s);
  }

  protected startTurn(now: number): void {
    this.turnFrom = this.turn;
    this.turnTarget += Math.PI;
    this.turnStart = now;
  }

  protected pushHud(now: number, force: boolean): void {
    if (!force && now - this.lastHud < 66) return;
    this.lastHud = now;
    this.hooks.onHud?.(hudOf(this.s, this.you, { paused: this.paused, commentary: this.commentary, replay: !!this.replay && now >= this.replay.start }));
  }

  // The frame to draw at wall time `now`.
  frame(now: number): FrameView {
    const s = this.s;
    const shown = this.shownSimMs(now);
    // the close-call replay takes over the view while the sim holds the point
    if (this.replay) {
      const r = this.replay;
      if (now >= r.start) {
        r.frames ??= this.history.filter((h) => h.t >= r.at - 1300 && h.t <= r.at + 300);
        const rt = r.at - 1300 + (now - r.start) * 0.8;
        const f = r.frames.find((h) => h.t >= rt);
        if (f && s.closeCall && rt <= r.at + 300) return { ...f.f, focus: r.focus, zoom: 2.2, replay: true, target: { ...f.f.target, t: -1 } };
        this.replay = null;
      }
    }
    const a = Math.min(1, Math.max(0, (shown - (s.tick - 1) * TICK_MS) / TICK_MS));
    const L = (x: number, y: number) => x + (y - x) * a;
    const players = [0, 1].map((i) => this.playerView(i, now, L(this.prev.px[i], this.cur.px[i]), L(this.prev.py[i], this.cur.py[i]))) as [PlayerView, PlayerView];
    let ball = { x: L(this.prev.bx, this.cur.bx), y: L(this.prev.by, this.cur.by), z: L(this.prev.bz, this.cur.bz), visible: true };
    if (s.phase === "rally") {
      const p = pathAt(s, shown);
      ball = { x: p.x, y: p.y, z: p.z, visible: true };
    }
    if (s.phase === "changeover") ball.visible = false;
    // Landing ring: where the ball will bounce on your side, while it is coming to you.
    const landing = { x: 0, y: 0, show: false };
    const contact = { x: 0, y: 0, z: 0, show: false };
    if (s.phase === "rally" && s.lastHitter === 1 - this.you) {
      const me = s.players[this.you];
      const l = this.landingSpot(shown);
      if (l && l.y * me.side > 0) Object.assign(landing, l, { show: true });
      const c = contactFor(s, this.you);
      if (c && c.tc > shown - 60) Object.assign(contact, { x: c.x, y: c.y, z: c.z, show: true });
    }
    const tt = (now - this.targetAt) / TARGET_FLASH_MS;
    this.updateTurn(now);
    const f: FrameView = {
      players,
      ball,
      landing,
      contact,
      target: { x: this.target.x, y: this.target.y, t: tt >= 0 && tt <= 1 ? tt : -1 },
      marks: s.marks.map((m) => ({ x: m.x, y: m.y, age: s.tick - m.tick })),
      surface: s.cfg.surface as Surface,
      turn: this.turn,
      yaw: this.yaw,
      zoom: this.zoom,
      focus: null,
      replay: false,
    };
    this.history.push({ t: now, f });
    while (this.history.length && this.history[0].t < now - 2600) this.history.shift();
    return f;
  }

  protected landingSpot(shown: number): { x: number; y: number } | null {
    const s = this.s;
    const start = s.hitTick - 1;
    const k0 = Math.max(0, Math.floor(shown / TICK_MS) - start);
    const n0 = pathAt(s, shown).n;
    for (let k = k0; k < k0 + 200; k++) {
      const p = pathAt(s, (start + k) * TICK_MS);
      if (p.n > n0) return { x: p.x, y: p.y };
    }
    return null;
  }

  protected updateTurn(now: number): void {
    const dur = 1500;
    const t = (now - this.turnStart) / dur;
    if (this.reducedMotion) {
      // Cross-fade instead of the turn: out, snap, in.
      if (t < 0.5) this.fade = 1 - t * 2;
      else if (t < 1) {
        this.turn = this.turnTarget;
        this.fade = (t - 0.5) * 2;
      } else {
        this.turn = this.turnTarget;
        this.fade = 1;
      }
      return;
    }
    this.fade = 1;
    if (t >= 1) {
      this.turn = this.turnTarget;
      return;
    }
    const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    this.turn = this.turnFrom + (this.turnTarget - this.turnFrom) * e;
  }

  protected playerView(i: number, now: number, x: number, y: number): PlayerView {
    const s = this.s;
    const p = s.players[i];
    const st = (now - this.swingStart[i]) / SWING_MS;
    const speed = Math.hypot(p.vx, p.vy);
    this.runPhase[i] += speed * 0.05;
    const serving = s.phase === "serve" && s.score.server === i;
    let charge = chargeFraction(s, i);
    let tossZ = 0;
    if (serving && s.tossing) {
      const t = (this.shownSimMs(now) - s.tossTick * TICK_MS) / 1000;
      tossZ = t;
      charge = Math.min(1, (t * 1000) / tossApexMs());
    }
    return {
      x,
      y,
      side: p.side,
      hand: p.hand,
      swing: st >= 0 && st < 1 ? st : -1,
      fh: this.swingFh[i],
      charge,
      serving,
      tossZ,
      you: i === this.you,
      shirt: i === this.you ? 0x2f4f35 : this.oppShirt,
      moving: Math.min(1, speed / 4),
      runPhase: this.runPhase[i],
      machine: i !== this.you && s.cfg.drill?.feeder === "machine",
    };
  }

  // Serve meter: 0..1 up to the apex, 1..2 falling. Null when not your toss.
  serveMeter(now: number): { t: number; band: number } | null {
    const s = this.s;
    if (!(s.phase === "serve" && s.tossing && s.score.server === this.you)) return null;
    const t = (this.shownSimMs(now) - s.tossTick * TICK_MS) / tossApexMs();
    const band = (55 * (s.serveNum === 2 && s.serveKind === "kick" ? 1.5 : 1)) / tossApexMs();
    return { t, band };
  }

  // Rally practice: the reset key. It zeroes the count and the session's split and tally;
  // the ball in play carries on. Only the offline drill, which keeps no replay log.
  resetDrill(): void {
    const d = this.s.drill;
    if (!d) return;
    const fresh = newDrillState();
    Object.assign(d, { count: 0, best: 0, last: 0, rallies: 0, sum: 0, ended: "", grades: fresh.grades, shots: fresh.shots });
    this.commentary = [];
    this.say("Count reset");
    this.pushHud(performance.now(), true);
  }

  hash(): string {
    return hashState(this.s);
  }

  loop(draw: (now: number) => void): () => void {
    const run = (now: number) => {
      this.update(now);
      draw(now);
      this.raf = requestAnimationFrame(run);
    };
    this.raf = requestAnimationFrame(run);
    return () => cancelAnimationFrame(this.raf);
  }
}

export { IN };
