"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import type { PlayerStats } from "@/sim/match";
import type { FormatId } from "@/sim/rules";
import { Button } from "@/components/ui/button";

export interface MatchResult {
  names: [string, string];
  winner: number;
  sets: [number, number][];
  stats: [PlayerStats, PlayerStats];
  minutes: number;
  format: FormatId;
  logBytes: number;
  seed: number;
}

const FORMAT_LABEL: Record<FormatId, string> = { ranked: "Best of three short sets", short: "One short set", full: "One full set" };

function signed(n: number): string {
  const r = Math.round(n);
  return r > 0 ? `+${r}` : r < 0 ? `−${-r}` : "±0";
}

function pct(a: number, b: number): string {
  return b > 0 ? `${Math.round((a / b) * 100)}%` : "–";
}

// During the 10 placement matches the number stays hidden (PRD), here as everywhere else.
function RatingLine({ r, you, names }: { r: NonNullable<OnlineEnd["ratings"]>; you: number; names: [string, string] }) {
  // matches after this one; old servers sent no count, and every rating then was shown.
  const n = (i: number) => r.matches?.[i] ?? 99;
  const opp = 1 - you;
  const other =
    n(opp) > 10 ? `${Math.round(r.before[opp])} → ${Math.round(r.after[opp])}` : n(opp) === 10 ? `placed at ${Math.round(r.after[opp])}` : `placement ${n(opp)}/10`;
  return (
    <p className="mt-3 rounded-[8px] bg-card px-3 py-2 text-[15px] tabular-nums">
      {n(you) > 10 ? (
        <>
          Rating {Math.round(r.before[you])} → <strong className="font-semibold">{Math.round(r.after[you])}</strong> ({signed(r.after[you] - r.before[you])}).{" "}
        </>
      ) : n(you) === 10 ? (
        <>
          Placement done: <strong className="font-semibold">you&apos;re rated {Math.round(r.after[you])}</strong>.{" "}
        </>
      ) : (
        <>
          <strong className="font-semibold">Placement {n(you)}/10.</strong> Your rating shows after 10 matches.{" "}
        </>
      )}
      <span className="text-muted-foreground">
        {names[opp]}: {other}.
      </span>
    </p>
  );
}

// The post-match card: serif and muted greens, after the reference build's menus.
export interface OnlineEnd {
  reason: "played" | "forfeit";
  ratings?: { before: [number, number]; after: [number, number]; matches?: [number, number] };
  again: { href: string; label: string };
}

export function PostMatch({ result, you, onRematch, online }: { result: MatchResult; you: number; onRematch: () => void; online?: OnlineEnd }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const won = result.winner === you;
  const [a, b] = result.stats;
  const rows: [string, string, string][] = [
    ["Points won", String(a.points), String(b.points)],
    ["Winners", String(a.winners), String(b.winners)],
    ["Unforced errors", String(a.unforced), String(b.unforced)],
    ["Aces", String(a.aces), String(b.aces)],
    ["Double faults", String(a.doubleFaults), String(b.doubleFaults)],
    ["First serves in", pct(a.firstServesIn, a.firstServes), pct(b.firstServesIn, b.firstServes)],
    ["Fastest serve", a.fastestServe ? `${Math.round(a.fastestServe)} km/h` : "–", b.fastestServe ? `${Math.round(b.fastestServe)} km/h` : "–"],
    ["Perfect timing", pct(a.grades.perfect, a.shots), pct(b.grades.perfect, b.shots)],
  ];
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-[var(--scrim-soft)] p-4">
      <section aria-labelledby="pm-title" className="motion-safe:animate-[enter_300ms_ease-out_both] w-full max-w-lg rounded-[14px] bg-moss-tint p-6 font-serif shadow-[0_0_0_1px_var(--rule),0_16px_40px_-20px_var(--scrim)]">
        <p className="pixel font-pixel text-[8px] text-ink-2">{FORMAT_LABEL[result.format].toUpperCase()} · {Math.max(1, Math.round(result.minutes))} MIN</p>
        <h2 id="pm-title" className="mt-2 text-3xl text-balance">
          {won ? "Game, set and match to you." : `${result.names[result.winner]} takes it.`}
        </h2>
        <p className="mt-1 text-lg text-muted-foreground tabular-nums">
          {[
            result.sets.map((s) => `${s[you]}–${s[1 - you]}`).join(", "),
            online?.reason === "forfeit" ? (won ? "Your opponent didn't come back within 30 seconds." : "You were away for more than 30 seconds, so the match was forfeited.") : "",
          ]
            .filter(Boolean)
            .join(". ")}
        </p>
        {online?.ratings ? <RatingLine r={online.ratings} you={you} names={result.names} /> : null}
        <table className="mt-5 w-full text-[15px] tabular-nums">
          <caption className="sr-only">Match statistics</caption>
          <thead>
            <tr className="text-left text-muted-foreground">
              <th scope="col" className="pb-2 font-normal" />
              <th scope="col" className="pb-2 text-right font-normal">{result.names[0]}</th>
              <th scope="col" className="pb-2 text-right font-normal">{result.names[1]}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([k, x, y]) => (
              <tr key={k} className="border-t border-[var(--rule)]">
                <th scope="row" className="py-1.5 text-left font-normal">{k}</th>
                <td className="py-1.5 text-right">{x}</td>
                <td className="py-1.5 text-right">{y}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-4 text-sm text-muted-foreground">{online ? "Kept by the match server and on this device" : "Saved on this device"}: seed {result.seed >>> 0} and a {Math.max(1, Math.round(result.logBytes / 1024))} KB input log, so this match can be replayed later.</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2 font-sans">
          <Button variant="outline" className="h-11" render={<Link href="/" />}>
            Clubhouse
          </Button>
          {online ? (
            <Button ref={ref} className="h-11" render={<Link href={online.again.href} />}>
              {online.again.label}
            </Button>
          ) : (
            <Button ref={ref} className="h-11" onClick={onRematch}>
              Play again
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}
