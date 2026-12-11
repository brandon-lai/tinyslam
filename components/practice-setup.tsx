"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ARCHETYPES, ARCHETYPE_IDS, type ArchetypeId } from "@/sim/constants";
import { DEFAULT_DRILL, type DrillConfig } from "@/sim/drill";
import { DEFAULT_SETUP, PARTNER_NAME, practiceToQuery, type Setup } from "@/lib/club";
import { Choice } from "@/components/clubhouse";
import { DEPTH_LABEL, FOCUS_LABEL, PACE_LABEL, SIDE_LABEL } from "@/components/match/drill-hud";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

const SETUP_KEY = "tinyslam.setup.v1";
const DRILL_KEY = "tinyslam.drill.v1";

function entries<T extends string>(o: Record<T, string>): [T, string][] {
  return Object.entries(o) as [T, string][];
}

export function PracticeSetup() {
  const router = useRouter();
  const [setup, setSetup] = useState<Setup>(DEFAULT_SETUP);
  const [drill, setDrill] = useState<DrillConfig>(DEFAULT_DRILL);
  useEffect(() => {
    // Both live in localStorage, which only exists after hydration.
    try {
      const v = JSON.parse(localStorage.getItem(SETUP_KEY) ?? "null");
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (v && typeof v === "object") setSetup({ ...DEFAULT_SETUP, ...v });
      const d = JSON.parse(localStorage.getItem(DRILL_KEY) ?? "null");
      if (d && typeof d === "object") setDrill({ ...DEFAULT_DRILL, ...d });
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
  const setD = (p: Partial<DrillConfig>) =>
    setDrill((cur) => {
      const next = { ...cur, ...p };
      try {
        localStorage.setItem(DRILL_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  const start = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(`/practice/rally?${practiceToQuery(setup, drill)}`);
  };
  const serve = drill.focus === "serve";

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-6 pt-10 pb-16">
      <div>
        <Link href="/" className="pixel text-[16px] leading-none text-primary">
          TINYSLAM
        </Link>
        <h1 className="mt-4 text-3xl">Rally practice</h1>
        <p className="max-w-[56ch] text-muted-foreground">No score, no opponent trying to win. Groove your timing against {PARTNER_NAME}, who keeps every ball in play, or a ball machine on a steady rhythm. A miss brings a new ball after a second.</p>
        <p className="mt-3 rounded-[10px] bg-moss-tint p-3 text-[15px] min-[700px]:hidden">Practice needs a physical keyboard, so it won&apos;t start on a phone. You can still set up a drill here and open it on a laptop.</p>
      </div>
      <form onSubmit={start} aria-labelledby="drill" className="flex flex-col gap-5 rounded-[16px] bg-moss-tint p-6 shadow-[0_0_0_1px_var(--rule)]">
        <h2 id="drill" className="text-2xl">
          The drill
        </h2>
        <Choice label="Who feeds you" value={drill.feeder} options={[["partner", `${PARTNER_NAME}, a partner`], ["machine", "Ball machine"]]} onChange={(v) => setD({ feeder: v })} />
        <Choice label="Focus" value={drill.focus} options={entries(FOCUS_LABEL)} onChange={(v) => setD({ focus: v })} />
        {serve ? (
          <p className="text-[15px] text-muted-foreground">You serve from the baseline, alternating deuce and ad boxes. Every serve in adds one; a fault ends the run.</p>
        ) : (
          <>
            <Choice label="Pace" value={drill.pace} options={entries(PACE_LABEL)} onChange={(v) => setD({ pace: v })} />
            <Choice label="Feeds to your" value={drill.side} options={entries(SIDE_LABEL)} onChange={(v) => setD({ side: v })} />
            <Choice label="Depth" value={drill.depth} options={entries(DEPTH_LABEL)} onChange={(v) => setD({ depth: v })} />
          </>
        )}
        <div className="flex min-h-11 items-center justify-between gap-4">
          <Label htmlFor="stamina" className="grid gap-0.5 text-[15px] font-normal">
            Tire as in a match
            <span className="text-[13px] text-muted-foreground">Off: stamina stays full, so only timing counts.</span>
          </Label>
          <Switch id="stamina" checked={drill.stamina} onCheckedChange={(v) => setD({ stamina: v })} />
        </div>
        <h2 className="mt-2 border-t border-[var(--rule)] pt-5 text-2xl">You and the court</h2>
        <Choice label="Your style" value={setup.archetype} options={ARCHETYPE_IDS.map((a) => [a, ARCHETYPES[a].name] as [ArchetypeId, string])} onChange={(v) => set({ archetype: v })} />
        <div className="flex min-h-11 items-center justify-between gap-4">
          <Label htmlFor="lefty" className="text-[15px] font-normal">
            Left-handed
          </Label>
          <Switch id="lefty" checked={setup.lefty} onCheckedChange={(v) => set({ lefty: v })} />
        </div>
        <Choice label="Court" value={setup.surface} options={[["clay", "Clay"], ["hard", "Hard"], ["grass", "Grass"]]} onChange={(v) => set({ surface: v })} />
        <Choice label="Time" value={setup.time} options={[["day", "Day"], ["dusk", "Dusk"], ["night", "Night"]]} onChange={(v) => set({ time: v })} />
        <Choice label="Weather" value={setup.weather} options={[["dry", "Dry"], ["rain", "Rain"]]} onChange={(v) => set({ weather: v })} />
        <Button type="submit" className="h-11 text-[15px]">
          Start practising
        </Button>
      </form>
      <Button variant="outline" className="h-11 self-start" render={<Link href="/" />}>
        Back to the clubhouse
      </Button>
    </main>
  );
}
