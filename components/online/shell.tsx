"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ARCHETYPES, ARCHETYPE_IDS, type ArchetypeId } from "@/sim/constants";
import { hasServer, loadLoadout, saveLoadout, type Loadout } from "@/lib/online";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

// The frame every online menu sits in: an Operate surface in the menus' muted greens.
export function OnlineShell({ title, lede, children }: { title: string; lede?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 px-6 pt-10 pb-16">
      <div>
        <Link href="/" className="pixel text-[16px] leading-none text-primary">
          TINYSLAM
        </Link>
        <h1 className="mt-4 text-3xl text-balance">{title}</h1>
        {lede ? <p className="mt-1 text-muted-foreground">{lede}</p> : null}
      </div>
      {hasServer ? children : <Unavailable />}
    </main>
  );
}

export function Unavailable() {
  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-[10px] bg-moss-tint p-4 text-[15px]">Online play isn&apos;t switched on for this deployment: it has no match server configured. Practice against the club still works fully offline.</p>
      <Button variant="outline" className="h-11 self-start" render={<Link href="/" />}>
        Back to the clubhouse
      </Button>
    </div>
  );
}

export function NarrowOnline() {
  return <p className="rounded-[10px] bg-moss-tint p-3 text-[15px] min-[700px]:hidden">Matches need a physical keyboard, so there&apos;s no touch play on phones yet. Open this page on a laptop or desktop, at least 700 pixels wide, to play.</p>;
}

export function useLoadout(): [Loadout, (p: Partial<Loadout>) => void] {
  const [l, setL] = useState<Loadout>({ name: "", archetype: "baseliner", lefty: false });
  useEffect(() => {
    // localStorage only exists after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setL(loadLoadout());
  }, []);
  const set = (p: Partial<Loadout>) =>
    setL((cur) => {
      const next = { ...cur, ...p };
      saveLoadout(next);
      return next;
    });
  return [l, set];
}

export function LoadoutFields({ loadout, set, nameLocked }: { loadout: Loadout; set: (p: Partial<Loadout>) => void; nameLocked?: string }) {
  return (
    <>
      <div className="grid gap-1.5">
        <Label htmlFor="pname" className="text-[15px] font-normal">
          Your name on the scoreboard
        </Label>
        {nameLocked ? (
          <p id="pname" className="text-[15px]">
            {nameLocked} <span className="text-muted-foreground">(your account name)</span>
          </p>
        ) : (
          <Input id="pname" value={loadout.name} maxLength={16} autoComplete="nickname" placeholder="Player" onChange={(e) => set({ name: e.target.value.replace(/[^\p{L}\p{N} ._-]/gu, "") })} aria-describedby="pname-help" />
        )}
        {nameLocked ? null : (
          <p id="pname-help" className="text-[13px] text-muted-foreground">
            Up to 16 letters, numbers, spaces, dots, dashes or underscores.
          </p>
        )}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="oarch" className="text-[15px] font-normal">
          Your style
        </Label>
        <Select value={loadout.archetype} onValueChange={(v) => v && set({ archetype: v as ArchetypeId })}>
          <SelectTrigger id="oarch" className="h-11 w-full bg-card">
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
        <Label htmlFor="olefty" className="text-[15px] font-normal">
          Left-handed
        </Label>
        <Switch id="olefty" checked={loadout.lefty} onCheckedChange={(v) => set({ lefty: v })} />
      </div>
    </>
  );
}
