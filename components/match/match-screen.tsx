"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Sound, spokenCall } from "@/game/audio";
import { OfflineEngine, type HudState } from "@/game/engine";
import type { RoomLink } from "@/lib/online";
import { useLadder } from "@/lib/account";
import { Keyboard, keyLabel, loadKeys, loadLayoutMap, type Action, type Keymap } from "@/game/input";
import type { CourtRenderer } from "@/game/render";
import type { InputLog } from "@/sim/log";
import { contactFor, type MatchState, type SimEvent } from "@/sim/match";
import { pointCall } from "@/sim/rules";
import { drillMatchConfig, matchConfig, opponentOf, PARTNER_NAME, type Practice, type Setup } from "@/lib/club";
import { bestKey, loadBest, saveBest } from "@/lib/rally-best";
import { PARTNER } from "@/sim/cpu";
import { saveMatch } from "@/lib/history";
import { initSettings, settings, updateSettings, useSettings } from "@/lib/settings";
import { createStore, useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SettingsPanel } from "@/components/settings-panel";
import { DrillBoard, DrillRailTop } from "./drill-hud";
import { Keycaps } from "./keycaps";
import { PostMatch, type MatchResult } from "./post-match";
import { Rail } from "./rail";
import { Scoreboard } from "./scoreboard";
import { TUTORIAL_STEPS, TutorialCoach } from "./tutorial";

type Stage = "loading" | "narrow" | "nogl" | "ready" | "playing" | "over";

const EMPTY_HUD: HudState = {
  names: ["You", ""],
  you: 0,
  sets: [],
  games: [0, 0],
  points: ["0", "0"],
  server: 0,
  serveKmh: 0,
  call: "",
  phase: "serve",
  serveNum: 1,
  stamina: [100, 100],
  powerArmed: false,
  paused: false,
  commentary: [],
  winner: -1,
  replay: false,
  tiebreak: false,
  matchTiebreak: false,
  drill: null,
};

// An online match: the room link (with its NetClient, already welcomed) and what the
// room screen hears about presence and the end.
export interface OnlineMatch {
  link: RoomLink;
  mode: "private" | "casual" | "ranked";
  players: { name: string; rating?: number; connected: boolean }[];
  reconnectBy: number | null; // ms from `heardAt`
  heardAt: number;
  connection: "open" | "retrying" | "gone";
  end: { winner: number; reason: "played" | "forfeit"; ratings?: { before: [number, number]; after: [number, number]; matches?: [number, number] } } | null;
}

function setupOf(o: OnlineMatch): Setup {
  const c = o.link.net.cfg!;
  const me = c.players[o.link.net.seat];
  return { level: 1, archetype: me.archetype, lefty: me.lefty, surface: c.surface, time: c.time, weather: c.weather, format: c.format, name: me.name };
}

function seedNow(): number {
  return (Date.now() ^ (Math.random() * 0x7fffffff)) | 0;
}

export function MatchScreen({ setup, tutorial = false, online, practice }: { setup?: Setup; tutorial?: boolean; online?: OnlineMatch; practice?: Practice }) {
  const [stage, setStage] = useState<Stage>("loading");
  const [round, setRound] = useState(0); // bump to rematch
  const [menuOpen, setMenuOpen] = useState(false);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [keys, setKeys] = useState<Keymap | null>(null);
  const [tStep, setTStep] = useState(0);
  const hudStore = useMemo(() => createStore<HudState>(EMPTY_HUD), []);
  const hud = useStore(hudStore);
  const s = useSettings();
  const ladder = useLadder(online?.mode === "ranked");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const scoreRef = useRef<HTMLDivElement>(null);
  const hintsRef = useRef<HTMLDivElement>(null);
  const fitRef = useRef<() => void>(() => {});
  const meterRef = useRef<HTMLDivElement>(null);
  const meterFillRef = useRef<HTMLDivElement>(null);
  const powerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<OfflineEngine | null>(null);
  const rendererRef = useRef<CourtRenderer | null>(null);
  const kbRef = useRef<Keyboard | null>(null);
  const soundRef = useRef<Sound | null>(null);
  const menuRef = useRef(false);
  const stageRef = useRef<Stage>("loading");
  const yawRef = useRef({ steps: 0, shown: 0 });
  const tStepRef = useRef(0);
  const moveRef = useRef({ x: NaN, y: NaN, dist: 0 });
  const tutServeRef = useRef(false);
  const countRef = useRef<HTMLDivElement>(null);
  const [pingMs, setPingMs] = useState(0);
  const bestId = useMemo(() => (practice ? bestKey(practice) : ""), [practice]);
  const [savedBest, setSavedBest] = useState(0);
  const onlineRef = useRef(online);
  const link = online?.link;
  useLayoutEffect(() => {
    stageRef.current = stage;
    menuRef.current = menuOpen;
    tStepRef.current = tStep;
    onlineRef.current = online;
  });

  const cfgSetup = useMemo<Setup>(() => (link ? setupOf({ link } as OnlineMatch) : practice ? practice.setup : tutorial ? { ...setup!, level: 1, format: "full", surface: "hard", time: "day", weather: "dry" } : setup!), [setup, tutorial, link, practice]);
  const opponent = useMemo(() => opponentOf(cfgSetup), [cfgSetup]);

  const openMenu = useCallback((open: boolean) => {
    setMenuOpen(open);
    const e = engineRef.current;
    const kb = kbRef.current;
    if (kb) {
      kb.enabled = !open;
      if (open) kb.clear();
    }
    if (e && stageRef.current === "playing") {
      if (open) e.pause();
      else e.resume();
    }
  }, []);

  // Tutorial progress, driven by what actually happens on court.
  const tutorialEvent = useCallback((e: SimEvent, st: MatchState) => {
    const step = tStepRef.current;
    const you = 0;
    const id = TUTORIAL_STEPS[step]?.id;
    if (id === "hit" && e.t === "hit" && e.p === you) setTStep(step + 1);
    if (id === "perfect" && e.t === "hit" && e.p === you && e.grade === "perfect") setTStep(step + 1);
    if (id === "aim" && e.t === "hit" && e.p === you && Math.abs(e.tx) > 2.4) setTStep(step + 1);
    if (id === "serve") {
      if (e.t === "serve" && e.p === you) tutServeRef.current = true;
      if (e.t === "bounce" && tutServeRef.current && st.rally === 1) {
        tutServeRef.current = false;
        if (!e.out) setTStep(step + 1);
      }
    }
  }, []);

  // The hint box comes and goes with the setting; reframe the court around it.
  useEffect(() => fitRef.current(), [s.hints, keys]);

  // Build the match once per round.
  useEffect(() => {
    initSettings();
    if (window.matchMedia("(max-width: 699px)").matches) {
      // The viewport is only known after mount, so this effect has to set state.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStage("narrow");
      return;
    }
    const probe = document.createElement("canvas");
    if (!probe.getContext("webgl2")) {
      setStage("nogl");
      return;
    }
    let disposed = false;
    let stopLoop: (() => void) | null = null;
    let detachKeys: (() => void) | null = null;
    let ro: ResizeObserver | null = null;
    const sound = (soundRef.current ??= new Sound());
    void loadLayoutMap().then(() => setKeys(loadKeys()));
    setKeys(loadKeys());
    const cfg = link ? structuredClone(link.net.cfg!) : practice ? drillMatchConfig(practice, seedNow()) : matchConfig(cfgSetup, seedNow(), tutorial ? "tutorial" : "practice");
    // The saved best per setup lives in localStorage, readable only after mount.
    if (practice) setSavedBest(loadBest(bestId));
    if (tutorial) cfg.firstServer = 1;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

    void import("@/game/render").then(async ({ CourtRenderer }) => {
      if (disposed || !canvasRef.current) return;
      // Declared before the keyboard it is built from; the callbacks read it later.
      let engine: OfflineEngine;
      const kb = new Keyboard({
        shownSimMs: (w) => engine.shownSimMs(w),
        onAction: (a: Action, down: boolean) => {
          if (!down) return;
          if (a === "menu") {
            if (document.querySelector("[data-slot=dialog-content]")) return;
            if (stageRef.current === "playing") openMenu(true);
            return;
          }
          if (a === "zoomIn") updateSettings({ zoom: Math.min(1.6, +(settings.get().zoom + 0.1).toFixed(2)) });
          if (a === "zoomOut") updateSettings({ zoom: Math.max(0.8, +(settings.get().zoom - 0.1).toFixed(2)) });
          if ((a === "turnLeft" || a === "turnRight") && settings.get().view === "classic") rotate(a === "turnLeft" ? -1 : 1);
          if (a === "reset" && practice && stageRef.current === "playing") engine.resetDrill();
        },
        onSwingKeyUp: (w) => {
          engine?.localSwing(w);
          sound.swish();
        },
      });
      kbRef.current = kb;
      const hooks = {
        onHud: (h: HudState) => {
          hudStore.set(h);
          if (h.drill) rendererRef.current?.setBoard(`RALLY ${h.drill.count}`, `BEST ${h.drill.best}`);
          else rendererRef.current?.setBoard(`${h.games[0]} ${h.points[0]}`, `${h.games[1]} ${h.points[1]}`);
        },
        onEvent: (e: SimEvent, st: MatchState) => {
          playSound(sound, e, st, link ? link.net.seat : 0);
          if (e.t === "point") rendererRef.current?.react(e.reason === "winner" || e.reason === "ace" ? "clap" : "groan");
          if (tutorial) tutorialEvent(e, st);
          if (e.t === "rallyEnd" && practice) {
            saveBest(bestId, e.count);
            setSavedBest((b) => Math.max(b, e.count));
            if (e.best && e.count >= 10) rendererRef.current?.react("clap");
          }
        },
        onOver: (st: MatchState, log: InputLog) => {
          const r = resultOf(st, log);
          saveMatch(log, r);
          window.setTimeout(() => {
            if (disposed) return;
            setResult(r);
            setStage("over");
          }, 1600);
        },
      };
      if (link) {
        const { OnlineEngine } = await import("@/game/online");
        if (disposed || !canvasRef.current) return;
        engine = new OnlineEngine(link.net, kb, hooks);
      } else {
        engine = new OfflineEngine(cfg, practice ? PARTNER : opponent.cpu, kb, hooks, 0);
        if (!practice && opponent.accent !== null) engine.oppShirt = opponent.accent;
      }
      engineRef.current = engine;
      engine.reducedMotion = reduced.matches;
      const renderer = new CourtRenderer(canvasRef.current);
      renderer.setConditions(cfgSetup.time, cfgSetup.weather);
      rendererRef.current = renderer;
      // A handle for the browser checks in scripts/ (latency, scripted play). Only with ?debug=1.
      if (new URLSearchParams(location.search).get("debug") === "1") Object.assign(window, { __tinyslam: { engine, renderer, kb, contactFor, updateSettings, turn: (d: number) => (yawRef.current.steps += d * 2) } });
      const fit = () => {
        const c = canvasRef.current;
        if (!c) return;
        const r = c.getBoundingClientRect();
        renderer.resize(Math.max(1, r.width), Math.max(1, r.height), Math.min(2, window.devicePixelRatio || 1));
        const sb = scoreRef.current?.getBoundingClientRect();
        const hints = hintsRef.current?.getBoundingClientRect();
        renderer.setReserved(sb ? sb.bottom - r.top + 8 : 0, hints ? hints.right - r.left + 8 : 0, hints ? r.bottom - hints.top + 8 : 0);
      };
      fit();
      ro = new ResizeObserver(fit);
      ro.observe(canvasRef.current);
      fitRef.current = () => {
        ro?.disconnect();
        ro?.observe(canvasRef.current!);
        if (scoreRef.current) ro?.observe(scoreRef.current);
        if (hintsRef.current) ro?.observe(hintsRef.current);
        fit();
      };
      fitRef.current();
      detachKeys = kb.attach(window);
      if (link) {
        // Online there is no ready screen: the room counts both players in.
        const c = link.net.cfg!;
        hudStore.set({ ...EMPTY_HUD, you: link.net.seat, names: [c.players[0].name, c.players[1].name], server: c.firstServer });
        sound.unlock();
        sound.apply({ volume: settings.get().volume, umpire: settings.get().umpire, crowd: settings.get().crowd });
        sound.startBed();
        sound.setRain(c.weather === "rain");
        setStage("playing");
      } else {
        hudStore.set({ ...EMPTY_HUD, names: [cfg.players[0].name, cfg.players[1].name], server: cfg.firstServer });
        // Draw the court once so the ready screen shows the island.
        engine.start(performance.now());
        engine.pause();
        setStage("ready");
      }
      stopLoop = engine.loop((now) => draw(now));
    });

    const rotate = (d: number) => {
      yawRef.current.steps += d * 2;
    };

    const draw = (now: number) => {
      const engine = engineRef.current;
      const renderer = rendererRef.current;
      const kb = kbRef.current;
      if (!engine || !renderer || !kb) return;
      const st = settings.get();
      const y = yawRef.current;
      const targetSteps = st.view === "classic" ? (y.steps === 0 ? (y.steps = -1) : y.steps) : 0;
      if (st.view !== "classic") y.steps = 0;
      const targetYaw = (targetSteps * Math.PI) / 4;
      y.shown += (targetYaw - y.shown) * (reduced.matches ? 1 : 0.25);
      if (Math.abs(targetYaw - y.shown) < 0.001) y.shown = targetYaw;
      engine.yaw = y.shown;
      engine.zoom = st.zoom;
      kb.yawSteps = -targetSteps;
      engine.reducedMotion = reduced.matches;
      renderer.setView({ mode: st.render, pixelSize: st.pixelSize, palette: st.palette, dither: st.dither, outlines: st.outlines, classic: st.view === "classic" });
      const f = engine.frame(now);
      renderer.render(f, now);
      const c = canvasRef.current;
      if (c) c.style.opacity = String(engine.fade);
      overlays(now, engine, renderer);
      if (tutorial && TUTORIAL_STEPS[tStepRef.current]?.id === "move") {
        const p = engine.s.players[0];
        const m = moveRef.current;
        if (!Number.isNaN(m.x) && engine.s.phase === "rally") m.dist += Math.hypot(p.x - m.x, p.y - m.y);
        m.x = p.x;
        m.y = p.y;
        if (m.dist > 4 && m.dist < 1e6) {
          m.dist = 1e9;
          setTStep((v) => (v === 0 ? 1 : v));
        }
      }
    };

    const shownPopups = new Set<number>();
    const overlays = (now: number, engine: OfflineEngine, renderer: CourtRenderer) => {
      const me = engine.s.players[engine.you];
      const pos = renderer.project(me.x, me.y, 2.6);
      // serve meter
      const m = engine.serveMeter(now);
      const meter = meterRef.current;
      const fill = meterFillRef.current;
      if (meter && fill) {
        if (m) {
          meter.style.display = "block";
          meter.style.transform = `translate(${Math.round(pos.x + 34)}px, ${Math.round(pos.y - 40)}px)`;
          const h = m.t <= 1 ? m.t : Math.max(0, 2 - m.t);
          fill.style.transform = `scaleY(${Math.min(1, Math.max(0, h))})`;
          fill.dataset.falling = m.t > 1 ? "1" : "0";
          meter.style.setProperty("--band", `${Math.min(40, m.band * 100)}%`);
        } else meter.style.display = "none";
      }
      const cd = countRef.current;
      if (cd && link) {
        const left = -link.net.serverMs(now);
        const txt = left > 0 ? String(Math.ceil(left / 1000)) : "";
        if (cd.textContent !== txt) cd.textContent = txt;
      }
      const pw = powerRef.current;
      if (pw) {
        const armed = me.powerArmed;
        pw.style.display = armed ? "block" : "none";
        if (armed) pw.style.transform = `translate(${Math.round(pos.x)}px, ${Math.round(pos.y - 30)}px) translateX(-50%)`;
      }
      // grade popups
      const layer = layerRef.current;
      if (layer) {
        for (const p of engine.popups) {
          if (shownPopups.has(p.id) || now - p.born > 900) continue;
          shownPopups.add(p.id);
          const at = renderer.project(p.x, p.y, 2.3);
          const el = document.createElement("div");
          el.className = `grade-pop grade-${p.kind}`;
          el.textContent = p.text.toUpperCase();
          el.style.left = `${Math.round(at.x)}px`;
          el.style.top = `${Math.round(at.y)}px`;
          layer.appendChild(el);
          window.setTimeout(() => el.remove(), 950);
        }
      }
    };

    const onVis = () => {
      // Online the match can't pause, so hiding the tab changes nothing.
      if (document.hidden && !link && stageRef.current === "playing" && !menuRef.current) openMenu(true);
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      disposed = true;
      stopLoop?.();
      detachKeys?.();
      ro?.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      rendererRef.current?.dispose();
      rendererRef.current = null;
      engineRef.current = null;
      kbRef.current = null;
    };
  }, [round, cfgSetup, opponent, tutorial, hudStore, openMenu, tutorialEvent, link, practice, bestId]);

  // Ping, for the rail and the high-ping warning.
  useEffect(() => {
    if (!link) return;
    const id = window.setInterval(() => setPingMs(link.net.stats.rttMs), 1000);
    return () => window.clearInterval(id);
  }, [link]);

  // Sound settings follow the store.
  useEffect(() => {
    soundRef.current?.apply({ volume: s.volume, umpire: s.umpire, crowd: s.crowd });
  }, [s.volume, s.umpire, s.crowd]);

  useEffect(() => () => soundRef.current?.close(), []);

  // Ready → playing on the first key or click (also the gesture that unlocks audio).
  useEffect(() => {
    if (stage !== "ready") return;
    const go = (e: Event) => {
      if (e instanceof KeyboardEvent && (e.code === "Escape" || e.code === "Tab" || e.metaKey || e.ctrlKey || e.altKey)) return;
      if (document.querySelector("[data-slot=dialog-content]")) return;
      const sound = soundRef.current;
      sound?.unlock();
      sound?.apply({ volume: settings.get().volume, umpire: settings.get().umpire, crowd: settings.get().crowd });
      sound?.startBed();
      sound?.setRain(cfgSetup.weather === "rain");
      const engine = engineRef.current;
      if (!engine) return;
      engine.resume(performance.now());
      setStage("playing");
      e.preventDefault();
    };
    window.addEventListener("keydown", go);
    return () => window.removeEventListener("keydown", go);
  }, [stage, cfgSetup.weather]);

  const rematch = () => {
    setResult(null);
    setTStep(tutorial ? 0 : tStep);
    moveRef.current = { x: NaN, y: NaN, dist: 0 };
    setStage("loading");
    setRound((r) => r + 1);
  };

  if (stage === "narrow") return <NarrowNotice />;
  if (stage === "nogl") return <NoWebGL />;

  const serving = hud.phase === "serve" && hud.server === hud.you;
  return (
    <main className="relative grid h-dvh grid-cols-[1fr] gap-4 overflow-hidden bg-background p-4 min-[1100px]:grid-cols-[1fr_17.5rem]">
      <h1 className="sr-only">
        Tinyslam match: {hud.names[0]} against {hud.names[1]}
      </h1>
      <div className="relative min-h-0 min-w-0">
        <canvas ref={canvasRef} className="absolute inset-0 size-full transition-opacity duration-150" aria-label="The court. Use the keyboard to play." role="img" />
        <div ref={layerRef} className="pointer-events-none absolute inset-0" aria-hidden>
          <div ref={meterRef} className="serve-meter" style={{ display: "none" }}>
            <div className="serve-meter-band" />
            <div ref={meterFillRef} className="serve-meter-fill" />
          </div>
          <div ref={powerRef} className="pixel power-tag" style={{ display: "none" }}>
            POWER
          </div>
        </div>
        <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-center">
          <div ref={scoreRef}>{practice ? <DrillBoard d={hud.drill} best={Math.max(savedBest, hud.drill?.best ?? 0)} serveKmh={hud.serveKmh} /> : <Scoreboard hud={hud} led={opponent.bot && !link ? [undefined, opponent.name.split(" ").slice(1).join(" ") || opponent.name] : undefined} />}</div>
        </div>
        {hud.replay ? <div className="pixel pointer-events-none absolute top-24 left-1/2 -translate-x-1/2 rounded-[4px] bg-led px-3 py-2 text-[16px] text-led-on">CLOSE CALL · REPLAY</div> : null}
        {s.hints && keys ? (
          <div ref={hintsRef} className="absolute bottom-0 left-0">
            <Keycaps keys={keys} powerArmed={hud.powerArmed} serving={serving} drill={!!practice} />
          </div>
        ) : null}
        <p className="sr-only" aria-live="polite">
          {practice ? "" : hud.winner >= 0 ? "" : hud.call}
        </p>
        {link ? <div ref={countRef} className="pixel pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-[48px] text-primary empty:hidden" aria-live="assertive" /> : null}
        {online ? <OnlineBanner online={online} pingMs={pingMs} /> : null}
        {!link && (stage === "ready" || stage === "loading") ? <ReadyCard stage={stage} opponent={opponent.name} level={opponent.level} tutorial={tutorial} practice={practice} resetKey={keys?.reset[0]} onStart={() => window.dispatchEvent(new KeyboardEvent("keydown", { code: "Enter" }))} /> : null}
        {tutorial && stage === "playing" ? <TutorialCoach step={tStep} keys={keys} onFinish={() => updateSettings({ tutorialDone: true })} /> : null}
        {stage === "over" && result ? (
          <PostMatch
            result={online?.end ? { ...result, winner: online.end.winner } : result}
            you={hud.you}
            onRematch={rematch}
            online={online ? { reason: online.end?.reason ?? "played", ratings: online.end?.ratings, again: { href: `/online/${online.mode}`, label: online.mode === "private" ? "Make another link" : "Queue again" } } : undefined}
          />
        ) : null}
      </div>
      <div className="hidden min-h-0 min-[1100px]:block">
        <Rail
          hud={hud}
          opponentLevel={opponent.level}
          bot={opponent.bot && !link && !practice ? { name: opponent.name, ...opponent.bot } : undefined}
          surface={cfgSetup.surface}
          time={cfgSetup.time}
          weather={cfgSetup.weather}
          rainCounts={online?.mode !== "ranked"}
          settings={s}
          onRotate={(d) => (yawRef.current.steps += d * 2)}
          match={online ? { players: online.players, you: hud.you, pingMs, mode: online.mode } : undefined}
          ladder={ladder}
          top={practice ? <DrillRailTop d={hud.drill} partner={PARTNER_NAME} /> : undefined}
          quiet={practice ? (practice.drill.focus === "serve" ? "Serve when you're ready." : "First ball coming.") : undefined}
        />
      </div>
      <Dialog open={menuOpen} onOpenChange={(o) => openMenu(o)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-xl">{link ? "Settings" : "Paused"}</DialogTitle>
            <DialogDescription>{link ? "The match keeps going while this is open: online play never pauses." : practice ? "Rally practice pauses while this is open." : "Practice against the CPU pauses while this is open."}</DialogDescription>
          </DialogHeader>
          <SettingsPanel onKeys={(k) => (kbRef.current?.setKeys(k), setKeys(k))} />
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            {practice ? (
              <Button variant="outline" className="h-11" render={<Link href="/practice" />}>
                Change the drill
              </Button>
            ) : null}
            <Button variant="outline" className="h-11" render={<Link href="/" />}>
              {link ? "Leave (forfeit after 30 s)" : practice ? "Leave practice" : "Leave match"}
            </Button>
            <Button className="h-11" onClick={() => openMenu(false)} autoFocus>
              {link ? "Back to the match" : "Resume"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}

function OnlineBanner({ online, pingMs }: { online: OnlineMatch; pingMs: number }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(performance.now()), 500);
    return () => window.clearInterval(id);
  }, []);
  let text = "";
  if (online.end) text = "";
  else if (online.connection === "gone") text = "Lost the connection to the match.";
  else if (online.connection === "retrying") text = "Reconnecting… you have 30 seconds before the match is forfeited.";
  else if (online.reconnectBy !== null) {
    const left = Math.max(0, Math.ceil((online.reconnectBy - (now - online.heardAt)) / 1000));
    text = `Your opponent dropped out. They have ${left} s to come back before they forfeit.`;
  } else if (pingMs > 150) text = `High ping: ${Math.round(pingMs)} ms. Lag above 150 ms counts against you.`;
  if (!text) return null;
  return (
    <p role="status" className="pointer-events-none absolute top-24 left-1/2 max-w-[90%] -translate-x-1/2 rounded-[6px] bg-led px-3 py-2 text-center text-[15px] text-led-on">
      {text}
    </p>
  );
}

function ReadyCard({ stage, opponent, level, tutorial, practice, resetKey, onStart }: { stage: Stage; opponent: string; level: number; tutorial: boolean; practice?: Practice; resetKey?: string; onStart: () => void }) {
  const d = practice?.drill;
  const kicker = tutorial ? "LEARN TO PLAY" : d ? "RALLY PRACTICE" : `PRACTICE · LEVEL ${level}`;
  const title = tutorial ? "Two minutes to your first rally" : d ? (d.focus === "serve" ? "Serve practice" : d.feeder === "machine" ? "The ball machine" : `Rally with ${PARTNER_NAME}`) : `You against ${opponent}`;
  const reset = resetKey ? `, ${keyLabel(resetKey)} resets the count` : "";
  return (
    <div className="absolute inset-0 flex items-center justify-center">
      <div className="w-[22rem] rounded-[12px] bg-card/95 p-5 text-center shadow-[0_0_0_1px_var(--rule),0_12px_32px_-16px_var(--scrim)]">
        <p className="pixel text-[8px] text-ink-2">{kicker}</p>
        <h2 className="mt-2 text-2xl">{title}</h2>
        {d ? <p className="mt-2 text-[15px]">No score. Keep the ball going; a miss brings a new ball after a second.</p> : null}
        <p className="mt-2 text-[15px] text-muted-foreground">{stage === "loading" ? "Setting up the court…" : `Press any key to start. Esc pauses${d ? reset : ""}.`}</p>
        <Button className="mt-4 h-11 w-full" onClick={onStart} disabled={stage === "loading"}>
          Start
        </Button>
      </div>
    </div>
  );
}

function NarrowNotice() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <p className="pixel text-[8px] text-ink-2">TINYSLAM</p>
      <h1 className="text-3xl">Tinyslam needs a keyboard</h1>
      <p className="text-muted-foreground">You play with W A S D to move and J K L I to swing, so there are no touch controls yet. Open this page on a laptop or desktop, at least 700 pixels wide.</p>
      <Button variant="outline" className="h-11 self-start" render={<Link href="/" />}>
        Back to the clubhouse
      </Button>
    </main>
  );
}

function NoWebGL() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-4 p-6">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/still-day.png" alt="The Tinyslam island: a pixel-art tennis club floating on a cream page." className="w-full rounded-[10px] [image-rendering:pixelated] outline-1 -outline-offset-1 outline-[var(--rule)]" />
      <h1 className="text-3xl">This browser can&apos;t draw the island</h1>
      <p className="text-muted-foreground">Tinyslam draws the court with WebGL2, and this browser has it turned off or doesn&apos;t support it. Try a current Chrome, Firefox, Safari or Edge, and check that hardware acceleration is on.</p>
      <Button variant="outline" className="h-11 self-start" render={<Link href="/" />}>
        Back to the clubhouse
      </Button>
    </main>
  );
}

function resultOf(s: MatchState, log: InputLog): MatchResult {
  return {
    names: [s.cfg.players[0].name, s.cfg.players[1].name],
    winner: s.score.winner,
    sets: s.score.sets.map((x) => [x[0], x[1]] as [number, number]),
    stats: [structuredClone(s.stats[0]), structuredClone(s.stats[1])],
    minutes: s.tick / 60 / 60,
    format: s.cfg.format,
    logBytes: log.data.length,
    seed: s.cfg.seed,
  };
}

function playSound(sound: Sound, e: SimEvent, s: MatchState, you: number): void {
  const name = (p: number) => s.cfg.players[p].name;
  switch (e.t) {
    case "hit":
      sound.hit(e.kmh / 3.6, e.grade);
      break;
    case "serve":
      sound.hit(e.kmh / 3.6 / 1.4, e.grade);
      break;
    case "dash":
      sound.dash(s.cfg.surface);
      break;
    case "feed":
      if (s.cfg.drill?.feeder === "machine") sound.thunk();
      else sound.hit(e.kmh / 3.6, "good");
      break;
    case "rallyEnd":
      if (e.best && e.count >= 10) sound.applause(Math.min(1, 0.3 + e.count / 60));
      break;
    case "swing":
      if (e.p !== you) sound.swish();
      break;
    case "bounce":
      sound.bounce(s.cfg.surface, 1);
      if (e.close) sound.gasp();
      break;
    case "net":
      sound.net();
      break;
    case "fault":
      sound.call(e.double ? "Double fault" : "Fault");
      break;
    case "let":
      sound.call("Let. First serve");
      break;
    case "clockWarning":
      sound.call("Time violation. Warning");
      break;
    case "point": {
      const r = e.res;
      sound.applause(Math.min(1, 0.25 + e.rally / 12 + (e.reason === "winner" || e.reason === "ace" ? 0.25 : 0)));
      let call: string;
      if (r.match) call = `Game, set and match, ${name(e.w)}`;
      else if (r.set) call = `Game and set, ${name(e.w)}`;
      else if (r.game) call = `Game, ${name(e.w)}`;
      else call = spokenCall(pointCall(s.score));
      const prefix = e.reason === "out" ? "Out. " : e.reason === "net" ? "" : "";
      window.setTimeout(() => sound.call(prefix + call), 350);
      break;
    }
  }
}
