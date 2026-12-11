"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { DEFAULT_SETUP, setupToQuery, type Setup } from "@/lib/club";
import { BOTS, botById, botName, rankLabel, ROSTER, SIG_LABEL, styleLine, type Bot } from "@/lib/roster";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export const SETUP_KEY = "tinyslam.setup.v1";
export const LAST_BOT_KEY = "tinyslam.lastBot.v1";
export const NOT_AFFILIATED = "Play styles inspired by public match data. Not affiliated with or endorsed by any player, the ATP or the WTA.";

const STAT_NAMES = ["Serve", "Power", "Spin", "Speed", "Touch"];
const LEVEL_NOTE = ["Gentle", "Steady", "Club", "Strong", "Sharp"];

const GROUPS: { id: string; title: string; ids: string[] }[] = [
  { id: "legends", title: "Legends", ids: ROSTER.groups.legends },
  { id: "men", title: "Men's top 20", ids: ROSTER.groups.men.map((r) => r.id) },
  { id: "women", title: "Women's top 20", ids: ROSTER.groups.women.map((r) => r.id) },
];

const ASOF = new Date(ROSTER.rankingDate + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function BotsGallery() {
  const router = useRouter();
  const [setup, setSetup] = useState<Setup>(DEFAULT_SETUP);
  const [level, setLevel] = useState(4);
  const [q, setQ] = useState("");
  useEffect(() => {
    // The saved setup lives in localStorage, which only exists after hydration.
    try {
      const v = JSON.parse(localStorage.getItem(SETUP_KEY) ?? "null");
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (v && typeof v === "object") setSetup({ ...DEFAULT_SETUP, ...v });
      const lv = Number(localStorage.getItem(LAST_BOT_KEY + ".level"));
      if (lv >= 1 && lv <= 5) setLevel(lv);
    } catch {}
  }, []);

  const needle = q.trim().toLowerCase();
  const groups = useMemo(
    () =>
      GROUPS.map((g) => ({
        ...g,
        bots: g.ids.map((id) => botById(id)).filter((b): b is Bot => !!b && (!needle || botName(b).toLowerCase().includes(needle))),
      })),
    [needle]
  );
  const shown = groups.reduce((n, g) => n + g.bots.length, 0);

  const play = (b: Bot) => {
    try {
      localStorage.setItem(LAST_BOT_KEY, b.id);
      localStorage.setItem(LAST_BOT_KEY + ".level", String(level));
    } catch {}
    router.push(`/play?${setupToQuery({ ...setup, level, bot: b.id })}`);
  };

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-8 px-6 pt-10 pb-16 md:px-10">
      <div className="flex flex-col gap-3">
        <Link href="/" className="pixel self-start text-[16px] leading-none text-primary">
          TINYSLAM
        </Link>
        <h1 className="text-3xl md:text-4xl">Play a style</h1>
        <p className="max-w-[60ch] text-lg text-muted-foreground">
          {BOTS.length} opponents, each playing the way a famous player does: where they serve, how often they come in, what they do with a short ball. Pick how sharp they are separately; at the same level no style wins much more than its share.
        </p>
        <p className="max-w-[60ch] text-[15px] text-muted-foreground">{NOT_AFFILIATED}</p>
        <p className="rounded-[10px] bg-moss-tint p-3 text-[15px] min-[700px]:hidden">Matches need a physical keyboard, so they won&apos;t start on a phone. You can still browse the styles here.</p>
      </div>

      <div className="grid gap-5 rounded-[16px] bg-moss-tint p-5 shadow-[0_0_0_1px_var(--rule)] md:grid-cols-[1fr_auto] md:items-end">
        <div className="grid gap-1.5">
          <Label htmlFor="find" className="text-[15px] font-normal">
            Find a player
          </Label>
          <Input id="find" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name" autoComplete="off" spellCheck={false} />
        </div>
        <div className="grid gap-1.5">
          <span id="lvl" className="text-[15px]">
            Level: {LEVEL_NOTE[level - 1].toLowerCase()}
          </span>
          <ToggleGroup value={[String(level)]} onValueChange={(v: string[]) => v[0] && setLevel(Number(v[0]))} aria-labelledby="lvl" className="flex-wrap">
            {[1, 2, 3, 4, 5].map((l) => (
              <ToggleGroupItem key={l} value={String(l)} className="h-11 min-w-11 px-3" aria-label={`Level ${l}, ${LEVEL_NOTE[l - 1].toLowerCase()}`}>
                {l}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </div>

      <p className="sr-only" aria-live="polite">
        {needle ? `${shown} ${shown === 1 ? "match" : "matches"}` : ""}
      </p>
      {shown === 0 ? (
        <p className="text-lg">
          No player called &ldquo;{q.trim()}&rdquo;.{" "}
          <button type="button" className="underline underline-offset-4" onClick={() => setQ("")}>
            Show everyone
          </button>
        </p>
      ) : null}

      {groups.map((g) =>
        g.bots.length ? (
          <section key={g.id} aria-labelledby={`g-${g.id}`} className="flex flex-col gap-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-[var(--rule)] pb-2">
              <h2 id={`g-${g.id}`} className="text-2xl">
                {g.title}
              </h2>
              {g.id !== "legends" ? <p className="text-[15px] text-muted-foreground">Rankings as of {ASOF}</p> : null}
            </div>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {g.bots.map((b) => (
                <BotCard key={g.id + b.id} b={b} level={level} rank={g.id === "legends" ? null : rankLabel(b)} onPlay={() => play(b)} />
              ))}
            </ul>
          </section>
        ) : null
      )}

      <div className="flex flex-wrap gap-2 border-t border-[var(--rule)] pt-6">
        <Button variant="outline" className="h-11" render={<Link href="/" />}>
          Back to the clubhouse
        </Button>
      </div>
    </main>
  );
}

function BotCard({ b, level, rank, onPlay }: { b: Bot; level: number; rank: string | null; onPlay: () => void }) {
  const name = botName(b);
  return (
    <li className="grid grid-cols-[80px_1fr] gap-x-4 gap-y-3 rounded-[14px] bg-card p-4 shadow-[0_0_0_1px_var(--rule)]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/bots/${b.id}.png`} width={80} height={96} alt="" loading="lazy" className="row-span-2 rounded-[6px] bg-paper-2 [image-rendering:pixelated]" />
      <div className="grid content-start gap-0.5">
        <h3 className="text-lg leading-tight">{name}</h3>
        <p className="text-[14px] text-muted-foreground">
          {rank ?? "Legend"} · {b.hand === "L" ? "left-handed" : "right-handed"}
        </p>
      </div>
      <dl className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-0.5 text-[13px]">
        {STAT_NAMES.map((s, k) => (
          <div key={s} className="contents">
            <dt className="text-muted-foreground">{s}</dt>
            <dd className="h-1.5 rounded-full bg-[var(--rule)]" aria-hidden>
              <div className="h-full rounded-full bg-moss" style={{ width: `${Math.min(100, (b.stats[k] / 32) * 100)}%` }} />
            </dd>
            <dd className="text-right tabular-nums">{b.stats[k]}</dd>
          </div>
        ))}
      </dl>
      <p className="col-span-2 text-[15px]">{styleLine(b)}</p>
      {b.sigs.length ? (
        <ul className="col-span-2 flex flex-wrap gap-1.5" aria-label="Plays like">
          {b.sigs.map((g) => (
            <li key={g} className="rounded-[6px] bg-moss-tint px-2 py-0.5 text-[13px]">
              {SIG_LABEL[g]}
            </li>
          ))}
        </ul>
      ) : null}
      <Button className="col-span-2 mt-1 h-11 self-end" onClick={onPlay} aria-label={`Play ${name} at level ${level}`}>
        Play at level {level}
      </Button>
    </li>
  );
}
