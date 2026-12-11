"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ServerText } from "@/net/protocol";
import { api, newToken, RoomLink, saveSeatToken, seatToken, type RoomInfo } from "@/lib/online";
import { MatchScreen, type OnlineMatch } from "@/components/match/match-screen";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadoutFields, NarrowOnline, OnlineShell, useLoadout } from "./shell";

type Stage = { k: "loading" } | { k: "missing"; why: string } | { k: "join" } | { k: "waiting" } | { k: "match" };

const LABEL = {
  format: { ranked: "best of three short sets", short: "one short set", full: "one full set" },
  surface: { clay: "clay", hard: "hard court", grass: "grass" },
  time: { day: "day", dusk: "dusk", night: "night" },
} as const;

export function RoomScreen({ id }: { id: string }) {
  const [stage, setStage] = useState<Stage>({ k: "loading" });
  const [info, setInfo] = useState<RoomInfo | null>(null);
  const [loadout, set] = useLoadout();
  const [om, setOm] = useState<OnlineMatch | null>(null);
  const linkRef = useRef<RoomLink | null>(null);

  const patch = useCallback((p: Partial<OnlineMatch>) => setOm((cur) => (cur ? { ...cur, ...p } : cur)), []);

  const connect = useCallback(
    (token: string, room: RoomInfo) => {
      if (linkRef.current) return;
      const link = new RoomLink(id, token, loadout, {
        onWelcome: (c) => {
          setOm((cur) => cur ?? { link, mode: room.mode, players: room.players, reconnectBy: null, heardAt: performance.now(), connection: "open", end: null });
          void c;
          setStage({ k: "match" });
        },
        onText: (m: ServerText) => {
          if (m.t === "presence") {
            setInfo((cur) => (cur ? { ...cur, players: m.players } : cur));
            patch({ players: m.players, reconnectBy: m.reconnectBy, heardAt: performance.now() });
          } else if (m.t === "end") patch({ end: { winner: m.winner, reason: m.reason, ratings: m.ratings } });
          else if (m.t === "error") setStage({ k: "missing", why: m.message });
        },
      });
      link.onStatus = (s, why) => {
        patch({ connection: s });
        if (s === "gone" && !link.net.conf) setStage({ k: "missing", why: why ?? "Lost the connection." });
      };
      linkRef.current = link;
      link.connect();
      setStage((st) => (st.k === "match" ? st : { k: "waiting" }));
    },
    [id, loadout, patch],
  );

  useEffect(() => {
    let off = false;
    api<RoomInfo>(`/room/${id}`)
      .then((r) => {
        if (off) return;
        setInfo(r);
        const tok = seatToken(id);
        if (r.ended) return setStage({ k: "missing", why: "This match is over." });
        if (tok) return setStage({ k: "join" }); // auto-connects below once the loadout has loaded
        if (r.mode !== "private") return setStage({ k: "missing", why: "This match is for two other players." });
        if (r.started || r.players.every((p) => p.name !== "Waiting…")) return setStage({ k: "missing", why: "Both seats are taken." });
        setStage({ k: "join" });
      })
      .catch((e: Error) => !off && setStage({ k: "missing", why: /no such room|not found|404/.test(e.message) ? "There's no match at this link. Check it, or make a new one." : `Couldn't reach the match server: ${e.message}` }));
    return () => {
      off = true;
    };
  }, [id]);

  // A seat you already hold (you made the room, came from the queue, or reloaded) rejoins at once.
  useEffect(() => {
    if (stage.k === "join" && info && seatToken(id) && !linkRef.current) {
      const t = window.setTimeout(() => connect(seatToken(id)!, info), 50);
      return () => window.clearTimeout(t);
    }
  }, [stage, info, id, connect]);

  useEffect(() => () => linkRef.current?.close(), []);

  if (stage.k === "match" && om) return <MatchScreen online={om} />;

  const share = typeof window !== "undefined" ? `${location.origin}/online/room?id=${id}` : "";
  const conditions = info ? `${LABEL.format[info.format]}, ${LABEL.surface[info.surface]}, ${LABEL.time[info.time]}${info.weather === "rain" ? ", rain" : ""}` : "";
  const mine = seatToken(id);

  return (
    <OnlineShell title={stage.k === "waiting" ? (info?.mode === "private" ? "Waiting for your friend" : "Opening the court") : stage.k === "missing" ? "Can't open this match" : "Join the match"} lede={conditions ? `A ${info?.mode} match: ${conditions}.` : undefined}>
      <NarrowOnline />
      {stage.k === "loading" ? <p className="text-muted-foreground">Finding the match…</p> : null}
      {stage.k === "missing" ? (
        <div className="flex flex-col gap-4">
          <p className="text-[15px]">{stage.why}</p>
          <Button variant="outline" className="h-11 self-start" render={<Link href="/" />}>
            Back to the clubhouse
          </Button>
        </div>
      ) : null}
      {stage.k === "join" && !mine ? (
        <form
          className="flex flex-col gap-5 rounded-[16px] bg-moss-tint p-6 shadow-[0_0_0_1px_var(--rule)]"
          onSubmit={(e) => {
            e.preventDefault();
            const t = newToken();
            saveSeatToken(id, t);
            connect(t, info!);
          }}
        >
          <p className="text-[15px]">{info?.players.find((p) => p.name !== "Waiting…")?.name ?? "A friend"} sent you this link.</p>
          <LoadoutFields loadout={loadout} set={set} />
          <Button type="submit" className="h-11 text-[15px]">
            Join the match
          </Button>
        </form>
      ) : null}
      {stage.k === "waiting" || (stage.k === "join" && mine) ? (
        <div className="flex flex-col gap-4">
          {info?.mode === "private" ? <ShareLink url={share} /> : null}
          <ul className="grid gap-1 text-[15px]">
            {(info?.players ?? []).map((p, i) => (
              <li key={i} className="flex justify-between border-t border-[var(--rule)] pt-2">
                <span>{p.name}</span>
                <span className="text-muted-foreground">{p.connected ? "here" : p.name === "Waiting…" ? "" : "not connected"}</span>
              </li>
            ))}
          </ul>
          <p className="text-[15px] text-muted-foreground">The match starts by itself when you&apos;re both here, after a three-second count. Esc opens settings; online play never pauses.</p>
        </div>
      ) : null}
    </OnlineShell>
  );
}

function ShareLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid gap-1.5">
      <label htmlFor="share" className="text-[15px]">
        Send this link to the person you want to play
      </label>
      <div className="flex gap-2">
        <Input id="share" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
        <Button
          type="button"
          variant="outline"
          className="h-11 shrink-0"
          onClick={() => {
            void navigator.clipboard?.writeText(url).then(() => setCopied(true));
          }}
        >
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}
