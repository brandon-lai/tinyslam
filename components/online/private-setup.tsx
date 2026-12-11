"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Surface } from "@/sim/constants";
import type { TimeOfDay, Weather } from "@/sim/match";
import type { FormatId } from "@/sim/rules";
import { api, newToken, saveSeatToken } from "@/lib/online";
import { Choice } from "@/components/clubhouse";
import { Button } from "@/components/ui/button";
import { LoadoutFields, NarrowOnline, OnlineShell, useLoadout } from "./shell";

export function PrivateSetup() {
  const router = useRouter();
  const [loadout, set] = useLoadout();
  const [c, setC] = useState<{ surface: Surface; time: TimeOfDay; weather: Weather; format: FormatId }>({ surface: "hard", time: "day", weather: "dry", format: "short" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const r = await api<{ id: string }>("/api/rooms", { method: "POST", body: JSON.stringify(c) });
      saveSeatToken(r.id, newToken());
      router.push(`/online/room?id=${r.id}`);
    } catch (x) {
      setErr(`Couldn’t make the match: ${(x as Error).message} Try again in a moment.`);
      setBusy(false);
    }
  };
  return (
    <OnlineShell title="Play a friend" lede="Pick the court and the match, then send the link. No rating changes hands.">
      <NarrowOnline />
      <form onSubmit={create} className="flex flex-col gap-5 rounded-[16px] bg-moss-tint p-6 shadow-[0_0_0_1px_var(--rule)]">
        <LoadoutFields loadout={loadout} set={set} />
        <Choice label="Court" value={c.surface} options={[["clay", "Clay"], ["hard", "Hard"], ["grass", "Grass"]]} onChange={(v) => setC({ ...c, surface: v })} />
        <Choice label="Time" value={c.time} options={[["day", "Day"], ["dusk", "Dusk"], ["night", "Night"]]} onChange={(v) => setC({ ...c, time: v })} />
        <Choice label="Weather" value={c.weather} options={[["dry", "Dry"], ["rain", "Rain"]]} onChange={(v) => setC({ ...c, weather: v })} />
        <Choice label="Match" value={c.format} options={[["short", "Short set"], ["ranked", "Best of 3"], ["full", "Full set"]]} onChange={(v) => setC({ ...c, format: v })} />
        {err ? (
          <p role="alert" className="text-[15px] text-destructive">
            {err}
          </p>
        ) : null}
        <Button type="submit" className="h-11 text-[15px]" disabled={busy}>
          {busy ? "Making the link…" : "Make the link"}
        </Button>
      </form>
    </OnlineShell>
  );
}
