"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/online";
import { OnlineShell } from "@/components/online/shell";
import { Spinner } from "@/components/ui/spinner";

interface ProfileData {
  name: string;
  since: number;
  rating: number | null;
  placement: string | null;
  tier: string | null;
  matches: number;
  wins: number;
  losses: number;
  listed: boolean;
  history: { at: number; rating: number; won: boolean; opponent: string; surface: string }[];
  recent: { at: number; won: boolean; opponent: string; surface: string }[];
  bySurface: Record<"clay" | "hard" | "grass", { wins: number; losses: number }>;
  stats: { matches: number; aces: number; winners: number; unforced: number; doubleFaults: number; perfectRate: number | null; fastestServe: number | null };
}

const SURFACE = { clay: "Clay", hard: "Hard court", grass: "Grass" } as const;
const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short" });

// Rating after each ranked match since placement, as a pixel-stepped line.
function Chart({ h }: { h: ProfileData["history"] }) {
  if (h.length < 2) return <p className="text-[15px] text-muted-foreground">The rating chart starts after placement and needs two matches to draw.</p>;
  const W = 520;
  const H = 140;
  const lo = Math.min(...h.map((p) => p.rating));
  const hi = Math.max(...h.map((p) => p.rating));
  const span = Math.max(20, hi - lo);
  const x = (i: number) => 8 + (i * (W - 16)) / (h.length - 1);
  const y = (r: number) => 8 + ((hi - r) * (H - 16)) / span;
  const pts = h.map((p, i) => `${Math.round(x(i))},${Math.round(y(p.rating))}`).join(" ");
  return (
    <figure className="grid gap-1">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full text-primary" role="img" aria-label={`Rating over ${h.length} ranked matches, from ${h[0].rating} to ${h[h.length - 1].rating}; low ${lo}, high ${hi}.`} shapeRendering="crispEdges">
        <line x1="0" x2={W} y1={Math.round(y(hi))} y2={Math.round(y(hi))} stroke="var(--rule)" />
        <line x1="0" x2={W} y1={Math.round(y(lo))} y2={Math.round(y(lo))} stroke="var(--rule)" />
        <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="miter" />
        {h.map((p, i) => (
          <rect key={i} x={Math.round(x(i)) - 2} y={Math.round(y(p.rating)) - 2} width="4" height="4" fill={p.won ? "currentColor" : "var(--card)"} stroke="currentColor" />
        ))}
      </svg>
      <figcaption className="flex justify-between text-[13px] text-muted-foreground tabular-nums">
        <span>{day(h[0].at)}</span>
        <span>
          Low {lo} · high {hi}
        </span>
        <span>{day(h[h.length - 1].at)}</span>
      </figcaption>
    </figure>
  );
}

export function Profile({ name }: { name: string }) {
  const [d, setD] = useState<ProfileData | { error: string } | null>(null);
  useEffect(() => {
    let live = true;
    api<ProfileData>(`/api/profile/${encodeURIComponent(name)}`)
      .then((x) => live && setD(x))
      .catch((e: Error) => live && setD({ error: e.message }));
    return () => {
      live = false;
    };
  }, [name]);

  if (!d)
    return (
      <OnlineShell title={name}>
        <p className="flex items-center gap-2 text-[15px] text-muted-foreground" role="status">
          <Spinner /> Loading the profile…
        </p>
      </OnlineShell>
    );
  if ("error" in d)
    return (
      <OnlineShell title={name}>
        <p role="alert" className="text-[15px] text-destructive">
          {d.error}
        </p>
        <Link href="/leaderboard" className="text-[15px] underline underline-offset-4">
          Back to the leaderboard
        </Link>
      </OnlineShell>
    );

  const s = d.stats;
  return (
    <OnlineShell title={d.name} lede={`Playing ranked since ${new Date(d.since).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}.`}>
      <section aria-label="Rating" className="flex flex-col gap-3 rounded-[16px] bg-moss-tint p-6 shadow-[0_0_0_1px_var(--rule)]">
        <p className="text-3xl tabular-nums">
          {d.rating !== null ? d.rating : d.placement}
          {d.tier ? <span className="text-xl text-muted-foreground"> · {d.tier}</span> : null}
        </p>
        <p className="text-[15px] text-muted-foreground tabular-nums">
          {d.matches} ranked {d.matches === 1 ? "match" : "matches"}, {d.wins} won, {d.losses} lost.{d.rating !== null && !d.listed ? " Off the leaderboard until the next ranked match (14 days idle)." : ""}
        </p>
        <Chart h={d.history} />
      </section>

      <section aria-labelledby="surf">
        <h2 id="surf" className="text-xl">
          By surface
        </h2>
        <dl className="mt-2 grid grid-cols-3 gap-4 text-[15px] tabular-nums">
          {(["clay", "hard", "grass"] as const).map((k) => (
            <div key={k} className="border-t border-[var(--rule)] pt-2">
              <dt className="text-muted-foreground">{SURFACE[k]}</dt>
              <dd className="text-lg">
                {d.bySurface[k].wins}–{d.bySurface[k].losses}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="stats">
        <h2 id="stats" className="text-xl">
          Across {s.matches} ranked {s.matches === 1 ? "match" : "matches"}
        </h2>
        <dl className="mt-2 grid grid-cols-2 gap-x-6 text-[15px] tabular-nums min-[480px]:grid-cols-3">
          {[
            ["Aces", s.aces],
            ["Winners", s.winners],
            ["Unforced errors", s.unforced],
            ["Double faults", s.doubleFaults],
            ["Perfect timing", s.perfectRate === null ? "–" : `${Math.round(s.perfectRate * 100)}%`],
            ["Fastest serve", s.fastestServe ? `${s.fastestServe} km/h` : "–"],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-2 border-t border-[var(--rule)] py-1.5">
              <dt className="text-muted-foreground">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="recent">
        <h2 id="recent" className="text-xl">
          Last {d.recent.length === 1 ? "match" : `${d.recent.length} matches`}
        </h2>
        {d.recent.length ? (
          <ol className="mt-2 text-[15px]">
            {d.recent.map((m, i) => (
              <li key={i} className="flex gap-3 border-t border-[var(--rule)] py-1.5 tabular-nums">
                <span className={m.won ? "w-8 font-semibold text-primary" : "w-8 text-muted-foreground"}>{m.won ? "Won" : "Lost"}</span>
                <span className="flex-1">
                  v{" "}
                  <Link href={`/profile/${encodeURIComponent(m.opponent)}`} className="underline-offset-4 hover:underline">
                    {m.opponent}
                  </Link>
                  <span className="text-muted-foreground"> · {SURFACE[m.surface as keyof typeof SURFACE] ?? m.surface}</span>
                </span>
                <span className="text-muted-foreground">{day(m.at)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-[15px] text-muted-foreground">No ranked matches yet.</p>
        )}
      </section>
    </OnlineShell>
  );
}
