"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ARCHETYPES, ARCHETYPE_IDS, type ArchetypeId } from "@/sim/constants";
import { CLUB, DEFAULT_SETUP, setupToQuery, type Setup } from "@/lib/club";
import { initSettings, useSettings } from "@/lib/settings";
import { botById, botName, type Bot } from "@/lib/roster";
import { LAST_BOT_KEY, NOT_AFFILIATED } from "@/components/bots-gallery";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

const SETUP_KEY = "tinyslam.setup.v1";

export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="grid gap-1.5">
      <span className="text-[15px]" id={`l-${label}`}>
        {label}
      </span>
      <ToggleGroup value={[value]} onValueChange={(v: string[]) => v[0] && onChange(v[0] as T)} aria-labelledby={`l-${label}`} className="flex-wrap">
        {options.map(([v, l]) => (
          <ToggleGroupItem key={v} value={v} className="h-11 px-3">
            {l}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

export function Clubhouse({ online }: { online: boolean }) {
  const router = useRouter();
  const s = useSettings();
  const [setup, setSetup] = useState<Setup>(DEFAULT_SETUP);
  const [lastBot, setLastBot] = useState<{ bot: Bot; level: number } | null>(null);
  useEffect(() => {
    initSettings();
    try {
      const v = JSON.parse(localStorage.getItem(SETUP_KEY) ?? "null");
      // Saved setup lives in localStorage, which only exists after hydration.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (v && typeof v === "object") setSetup({ ...DEFAULT_SETUP, ...v });
      const b = botById(localStorage.getItem(LAST_BOT_KEY));
      const lv = Number(localStorage.getItem(LAST_BOT_KEY + ".level"));
      if (b) setLastBot({ bot: b, level: lv >= 1 && lv <= 5 ? lv : 4 });
    } catch {}
  }, []);
  const set = (p: Partial<Setup>) =>
    setSetup((cur) => {
      const next = { ...cur, ...p };
      try {
        localStorage.setItem(SETUP_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  const play = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(`/play?${setupToQuery({ ...setup, bot: undefined })}`);
  };

  return (
    <main className="mx-auto grid max-w-6xl gap-x-12 gap-y-10 px-6 pt-10 pb-16 md:px-10 lg:grid-cols-[1fr_26rem]">
      <section aria-labelledby="hero" className="flex flex-col gap-5">
        <p className="pixel text-[16px] leading-none text-primary">TINYSLAM</p>
        <h1 id="hero" className="max-w-[18ch] text-4xl leading-[1.1] md:text-5xl">
          Tennis on a floating island, played on the keyboard.
        </h1>
        <p className="max-w-[52ch] text-lg text-muted-foreground">
          Hold a shot key to wind up and let go as the ball arrives. Release within 30 ms of the perfect moment and the ball flies. Run with W A S D, aim by holding a direction, tap Shift for power.
        </p>
        <p className="rounded-[10px] bg-moss-tint p-3 text-[15px] min-[700px]:hidden">
          Tinyslam needs a physical keyboard, so there&apos;s no touch play on phones yet. Open it on a laptop or desktop to play; you can still look around here.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button className="h-11 px-5 text-[15px]" render={<Link href="/play?tutorial=1" />}>
            {s.tutorialDone ? "Run the two-minute lesson again" : "Learn in two minutes"}
          </Button>
          <Button variant="outline" className="h-11 px-5 text-[15px]" render={<Link href="/settings" />}>
            Keys and settings
          </Button>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/still-day.png" width={1200} height={675} alt="A Tinyslam match: two players rally on a hard court at the centre of a small club island." className="mt-2 w-full rounded-[10px] [image-rendering:pixelated] outline-1 -outline-offset-1 outline-[var(--rule)]" />
      </section>

      <form onSubmit={play} aria-labelledby="club" className="flex flex-col gap-5 self-start rounded-[16px] bg-moss-tint p-6 shadow-[0_0_0_1px_var(--rule)]">
        <div>
          <h2 id="club" className="text-2xl">
            Play the club
          </h2>
          <p className="text-[15px] text-muted-foreground">Five members, one per level. Each beats the one below more often than not.</p>
        </div>
        <RadioGroup value={String(setup.level)} onValueChange={(v) => set({ level: Number(v) })} aria-label="Opponent" className="gap-0">
          {CLUB.map((m) => (
            <Label key={m.level} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-[8px] px-2 py-2 font-normal hover:bg-[var(--rule)] has-data-checked:bg-card">
              <RadioGroupItem value={String(m.level)} className="mt-1" />
              <span className="grid gap-0.5">
                <span className="text-[15px]">
                  <span className="pixel mr-2 text-[8px] text-ink-2">L{m.level}</span>
                  {m.name}
                  <span className="text-muted-foreground">, {ARCHETYPES[m.archetype].name.toLowerCase()}</span>
                </span>
                <span className="text-[13px] text-muted-foreground">{m.blurb}</span>
              </span>
            </Label>
          ))}
        </RadioGroup>
        <div className="grid gap-1.5">
          <Label htmlFor="arch" className="text-[15px] font-normal">
            Your style
          </Label>
          <Select value={setup.archetype} onValueChange={(v) => v && set({ archetype: v as ArchetypeId })}>
            <SelectTrigger id="arch" className="h-11 w-full bg-card">
              <SelectValue>{(v: string) => ARCHETYPES[v as ArchetypeId]?.name}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {ARCHETYPE_IDS.map((a) => (
                <SelectItem key={a} value={a}>
                  {ARCHETYPES[a].name}: {ARCHETYPES[a].plays.toLowerCase()}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex min-h-11 items-center justify-between gap-4">
          <Label htmlFor="lefty" className="text-[15px] font-normal">
            Left-handed
          </Label>
          <Switch id="lefty" checked={setup.lefty} onCheckedChange={(v) => set({ lefty: v })} />
        </div>
        <Choice label="Court" value={setup.surface} options={[["clay", "Clay"], ["hard", "Hard"], ["grass", "Grass"]]} onChange={(v) => set({ surface: v })} />
        <Choice label="Time" value={setup.time} options={[["day", "Day"], ["dusk", "Dusk"], ["night", "Night"]]} onChange={(v) => set({ time: v })} />
        <Choice label="Weather" value={setup.weather} options={[["dry", "Dry"], ["rain", "Rain"]]} onChange={(v) => set({ weather: v })} />
        <Choice label="Match" value={setup.format} options={[["short", "Short set"], ["ranked", "Best of 3"], ["full", "Full set"]]} onChange={(v) => set({ format: v })} />
        <div className="grid gap-2 min-[420px]:grid-cols-[1fr_auto]">
          <Button type="submit" className="h-11 text-[15px]">
            Play {CLUB[setup.level - 1].name}
          </Button>
          <Button variant="outline" className="h-11 bg-card px-4 text-[15px]" render={<Link href="/practice" />}>
            Rally practice
          </Button>
        </div>
        <div className="grid gap-2 border-t border-[var(--rule)] pt-4">
          <h3 className="text-lg">Play a style</h3>
          <p className="text-[15px] text-muted-foreground">Legends and today&apos;s top 20 men and women, each with their own way of playing, at any level.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="h-11 bg-card px-4 text-[15px]" render={<Link href="/bots" />}>
              See all the styles
            </Button>
            {lastBot ? (
              <Button variant="outline" className="h-11 bg-card px-4 text-[15px]" render={<Link href={`/play?${setupToQuery({ ...setup, level: lastBot.level, bot: lastBot.bot.id })}`} />}>
                {botName(lastBot.bot)} again, level {lastBot.level}
              </Button>
            ) : null}
          </div>
        </div>
      </form>

      <section aria-labelledby="online" className="lg:col-span-2">
        <h2 id="online" className="text-2xl">
          Play people
        </h2>
        {online ? null : <p className="mt-1 max-w-[60ch] text-[15px] text-muted-foreground">Online play isn&apos;t switched on for this deployment yet. Practice against the club works fully offline.</p>}
        <ul className="mt-4 grid gap-x-8 gap-y-4 md:grid-cols-3">
          <OnlineMode title="Private match" body="Send a friend a link. Pick the court, time and weather. No rating." on={online} href="/online/private" />
          <OnlineMode title="Casual" body="Join the queue and play whoever is near your level. No rating." on={online} href="/online/casual" />
          <OnlineMode title="Ranked" body="Signed in with a passkey. Best of three short sets on a random surface, rated with Glicko-2." on={online} href="/online/ranked" />
        </ul>
      </section>

      <footer className="flex flex-wrap gap-x-6 gap-y-2 border-t border-[var(--rule)] pt-6 text-[15px] text-muted-foreground lg:col-span-2">
        <Link href="/settings" className="underline-offset-4 hover:underline">
          Settings
        </Link>
        <Link href="/bots" className="underline-offset-4 hover:underline">
          Play a style
        </Link>
        {online ? (
          <>
            <Link href="/leaderboard" className="underline-offset-4 hover:underline">
              Leaderboard
            </Link>
            <Link href="/account" className="underline-offset-4 hover:underline">
              Account
            </Link>
          </>
        ) : null}
        <a href="https://github.com/brandon-lai/tinyslam" className="underline-offset-4 hover:underline">
          Source and credits
        </a>
        <p className="basis-full text-[14px]">{NOT_AFFILIATED}</p>
      </footer>
    </main>
  );
}

function OnlineMode({ title, body, on, href }: { title: string; body: string; on: boolean; href: string }) {
  return (
    <li className="grid content-start gap-1 border-t border-[var(--rule)] pt-3">
      <h3 className="text-lg">{title}</h3>
      <p className="text-[15px] text-muted-foreground">{body}</p>
      {on ? (
        <Button variant="outline" className="mt-1 h-11 self-start" render={<Link href={href} />}>
          {title === "Ranked" ? "Sign in and queue" : title === "Casual" ? "Find a match" : "Make a link"}
        </Button>
      ) : (
        <p className="pixel mt-1 text-[8px] text-ink-2">NOT AVAILABLE YET</p>
      )}
    </li>
  );
}
