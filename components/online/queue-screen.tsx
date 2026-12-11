"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { band } from "@/net/matchmaker";
import { rankedTicket, type Account } from "@/lib/account";
import { newToken, saveSeatToken, SERVER_URL, wsUrl } from "@/lib/online";
import { Button } from "@/components/ui/button";
import { LoadoutFields, NarrowOnline, OnlineShell, useLoadout } from "./shell";

type QText =
  | { t: "queued"; since: number; ranked: boolean }
  | { t: "found"; opp: { name: string; rating?: number; placement?: boolean }; surface: string; crossRegion: boolean; acceptMs: number }
  | { t: "go"; room: string }
  | { t: "requeued" }
  | { t: "cooldown"; ms: number; reason: string }
  | { t: "error"; message: string };

type Stage =
  | { k: "setup" }
  | { k: "searching"; since: number }
  | { k: "found"; m: Extract<QText, { t: "found" }>; until: number; answered: boolean }
  | { k: "cooldown"; until: number; reason: string }
  | { k: "error"; message: string };

const SURFACE: Record<string, string> = { clay: "clay", hard: "a hard court", grass: "grass" };

async function measurePing(): Promise<number> {
  const xs: number[] = [];
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    await fetch(`${SERVER_URL}/version`, { cache: "no-store" }).catch(() => null);
    xs.push(performance.now() - t);
  }
  return Math.min(...xs);
}

// account: the signed-in account, which ranked needs; casual needs none.
export function QueueScreen({ ranked, account, children }: { ranked: boolean; account?: Account; children?: React.ReactNode }) {
  const router = useRouter();
  const [loadout, set] = useLoadout();
  const [stage, setStage] = useState<Stage>({ k: "setup" });
  const [now, setNow] = useState(0);
  const [ping, setPing] = useState<number | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const tokenRef = useRef("");

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => () => wsRef.current?.close(1000, "left"), []);

  const join = async () => {
    const token = newToken();
    tokenRef.current = token;
    const q: Record<string, string> = { token, name: account?.name ?? (loadout.name || "Player"), ranked: ranked ? "1" : "0" };
    setStage({ k: "searching", since: Date.now() });
    if (ranked) {
      // A short-lived signed ticket instead of the session itself, so the session never sits in a URL.
      try {
        q.ticket = await rankedTicket();
      } catch (e) {
        setStage({ k: "error", message: (e as Error).message === "not signed in" ? "Your sign-in has expired. Sign in again to queue." : (e as Error).message });
        return;
      }
    }
    const ws = new WebSocket(wsUrl("/queue/ws", q));
    wsRef.current = ws;
    void measurePing().then(setPing);
    ws.onmessage = (ev) => {
      if (typeof ev.data !== "string") return;
      const m = JSON.parse(ev.data) as QText;
      if (m.t === "queued") setStage((s) => (s.k === "searching" ? s : { k: "searching", since: Date.now() }));
      else if (m.t === "requeued") setStage((s) => ({ k: "searching", since: s.k === "searching" ? s.since : Date.now() }));
      else if (m.t === "found") setStage({ k: "found", m, until: Date.now() + m.acceptMs, answered: false });
      else if (m.t === "cooldown") setStage({ k: "cooldown", until: Date.now() + m.ms, reason: m.reason });
      else if (m.t === "error") setStage({ k: "error", message: m.message });
      else if (m.t === "go") {
        saveSeatToken(m.room, tokenRef.current);
        router.push(`/online/room?id=${m.room}`);
      }
    };
    ws.onclose = (ev) => {
      if (wsRef.current !== ws) return;
      setStage((s) => (s.k === "cooldown" || s.k === "error" ? s : ev.code === 4000 ? { k: "error", message: "You queued from another tab, so this one stopped." } : s.k === "setup" ? s : { k: "error", message: "Lost the connection to the matchmaker." }));
    };
  };

  const leave = () => {
    const ws = wsRef.current;
    wsRef.current = null;
    ws?.close(1000, "left");
    setStage({ k: "setup" });
  };

  const answer = (accept: boolean) => {
    wsRef.current?.send(JSON.stringify({ t: accept ? "accept" : "decline" }));
    setStage((s) => (s.k === "found" ? { ...s, answered: true } : s));
  };

  const waited = stage.k === "searching" ? Math.max(0, now - stage.since) : 0;

  return (
    <OnlineShell title={ranked ? "Ranked" : "Casual match"} lede={ranked ? "Best of three short sets, no-ad, on a random surface. Rain is scenery only. Rated with Glicko-2." : "One short set against whoever is near your level. No rating changes hands."}>
      <NarrowOnline />
      {stage.k === "setup" ? (
        <form
          className="flex flex-col gap-5 rounded-[16px] bg-moss-tint p-6 shadow-[0_0_0_1px_var(--rule)]"
          onSubmit={(e) => {
            e.preventDefault();
            void join();
          }}
        >
          <LoadoutFields loadout={loadout} set={set} nameLocked={account?.name} />
          {ranked && account ? <p className="text-[15px] tabular-nums">{account.rating !== null ? `Your rating: ${account.rating}${account.tier ? ` (${account.tier})` : ""}` : `${account.placement}: your rating shows after 10 matches.`}</p> : null}
          <Button type="submit" className="h-11 text-[15px]">
            Find a match
          </Button>
        </form>
      ) : null}
      {stage.k === "setup" ? children : null}
      {stage.k === "searching" ? (
        <div className="flex flex-col gap-4">
          {/* The seconds tick four times a second, so they stay out of the live region; only the band and region sentences (which change every 10 s at most) are announced. */}
          <p className="text-xl tabular-nums">Looking for a player… {Math.floor(waited / 1000)} s</p>
          <p className="text-[15px] text-muted-foreground" role="status">
            {ranked ? `Within ${band(waited)} rating points of you; the search widens every 10 seconds. ` : "Near your level first; the search widens every 10 seconds. "}
            {waited > 45_000 ? "Now looking in other regions too, so the ping may be higher." : "Same region first, for a low ping."}
          </p>
          <Button variant="outline" className="h-11 self-start" onClick={leave}>
            Stop looking
          </Button>
        </div>
      ) : null}
      {stage.k === "found" ? (
        <div className="flex flex-col gap-4 rounded-[16px] bg-moss-tint p-6 shadow-[0_0_0_1px_var(--rule)]" role="alertdialog" aria-labelledby="found-title" aria-describedby="found-body">
          <h2 id="found-title" className="text-2xl">
            Match found: {stage.m.opp.name}
            {stage.m.opp.rating ? <span className="text-muted-foreground"> ({stage.m.opp.rating})</span> : stage.m.opp.placement ? <span className="text-muted-foreground"> (in placement)</span> : null}
          </h2>
          <p id="found-body" className="text-[15px]">
            On {SURFACE[stage.m.surface] ?? stage.m.surface}. Your ping to the court: {ping === null ? "measuring…" : `${Math.round(ping)} ms`}.{stage.m.crossRegion ? " Your opponent is in another region, so expect more lag than usual." : ""}
          </p>
          {stage.answered ? (
            <p className="text-[15px] text-muted-foreground">Waiting for {stage.m.opp.name} to accept…</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button className="h-11" autoFocus onClick={() => answer(true)}>
                Accept ({Math.max(0, Math.ceil((stage.until - now) / 1000))} s)
              </Button>
              <Button variant="outline" className="h-11" onClick={() => answer(false)}>
                Decline
              </Button>
            </div>
          )}
          <p className="text-[13px] text-muted-foreground">Declining or letting the timer run out keeps you out of the queue for 2 minutes.</p>
        </div>
      ) : null}
      {stage.k === "cooldown" ? (
        <div className="flex flex-col gap-4">
          <p className="sr-only" role="status">
            You {stage.reason}, so you can queue again in {Math.max(1, Math.ceil((stage.until - now) / 60_000))} {Math.ceil((stage.until - now) / 60_000) > 1 ? "minutes" : "minute"}.
          </p>
          <p className="text-[15px]" aria-hidden>
            You {stage.reason}, so you can queue again in {Math.max(0, Math.ceil((stage.until - now) / 1000))} s.
          </p>
          <Button variant="outline" className="h-11 self-start" disabled={now < stage.until} onClick={() => setStage({ k: "setup" })}>
            Queue again
          </Button>
        </div>
      ) : null}
      {stage.k === "error" ? (
        <div className="flex flex-col gap-4">
          <p role="alert" className="text-[15px] text-destructive">
            {stage.message}
          </p>
          <Button variant="outline" className="h-11 self-start" onClick={() => setStage({ k: "setup" })}>
            Try again
          </Button>
        </div>
      ) : null}
    </OnlineShell>
  );
}
