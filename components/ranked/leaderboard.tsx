"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount } from "@/lib/account";
import { api } from "@/lib/online";
import { cn } from "@/lib/utils";
import { OnlineShell } from "@/components/online/shell";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type Scope = "global" | "region" | "movers";
interface Row {
  rank: number;
  name: string;
  rating: number | null;
  tier?: string;
  wins?: number;
  losses?: number;
  gain?: number;
  played?: number;
}

const CONTINENT: Record<string, string> = { NA: "North America", SA: "South America", EU: "Europe", AS: "Asia", AF: "Africa", OC: "Oceania", AN: "Antarctica" };

function Board({ scope, you }: { scope: Scope; you: string | null }) {
  const [data, setData] = useState<{ rows: Row[]; region?: string | null } | { error: string } | null>(null);
  useEffect(() => {
    let live = true;
    api<{ rows: Row[]; region?: string | null }>(`/api/leaderboard?scope=${scope}`)
      .then((d) => live && setData(d))
      .catch((e: Error) => live && setData({ error: e.message }));
    return () => {
      live = false;
    };
  }, [scope]);
  if (!data)
    return (
      <p className="flex items-center gap-2 py-4 text-[15px] text-muted-foreground" role="status">
        <Spinner /> Loading…
      </p>
    );
  if ("error" in data)
    return (
      <p role="alert" className="py-4 text-[15px] text-destructive">
        Couldn&apos;t load the board: {data.error}
      </p>
    );
  const where = scope === "region" ? (CONTINENT[data.region ?? ""] ?? "your region") : null;
  return (
    <div className="pt-3">
      {where ? <p className="pb-2 text-[15px] text-muted-foreground">Players in {where}.</p> : null}
      {data.rows.length === 0 ? (
        <p className="py-4 text-[15px]">
          {scope === "movers" ? "No one has gained rating this week yet." : "No one is listed yet. Players appear after 10 placement matches, and drop off after 14 days without a ranked match."}{" "}
          <Link href="/online/ranked" className="underline underline-offset-4">
            Play ranked
          </Link>
        </p>
      ) : (
        <table className="w-full text-[15px] tabular-nums">
          <caption className="sr-only">{scope === "movers" ? "Biggest rating gains this week" : "Ratings"}</caption>
          <thead>
            <tr className="text-left text-muted-foreground">
              <th scope="col" className="w-10 pb-2 font-normal">#</th>
              <th scope="col" className="pb-2 font-normal">Player</th>
              <th scope="col" className="pb-2 text-right font-normal">{scope === "movers" ? "Gain" : "Rating"}</th>
              <th scope="col" className="hidden pb-2 text-right font-normal min-[480px]:table-cell">{scope === "movers" ? "Matches" : "W–L"}</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.name} className={cn("border-t border-[var(--rule)]", r.name === you && "bg-moss-tint")} aria-current={r.name === you ? "true" : undefined}>
                <td className="py-1.5">{r.rank}</td>
                <td className="py-1.5">
                  <Link href={`/profile/${encodeURIComponent(r.name)}`} className="underline-offset-4 hover:underline">
                    {r.name}
                  </Link>
                  {r.name === you ? <span className="text-muted-foreground"> (you)</span> : null}
                  {r.tier ? <span className="text-muted-foreground"> · {r.tier}</span> : null}
                </td>
                <td className="py-1.5 text-right">{scope === "movers" ? `+${r.gain}` : r.rating}</td>
                <td className="hidden py-1.5 text-right min-[480px]:table-cell">{scope === "movers" ? r.played : `${r.wins}–${r.losses}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function Leaderboard() {
  const [scope, setScope] = useState<Scope>("global");
  const you = useAccount().account?.name ?? null;
  return (
    <OnlineShell title="Leaderboard" lede="Placed players who have played ranked in the last 14 days.">
      <Tabs value={scope} onValueChange={(v) => setScope(v as Scope)}>
        <TabsList className="w-full">
          <TabsTrigger value="global">Everyone</TabsTrigger>
          <TabsTrigger value="region">Your region</TabsTrigger>
          <TabsTrigger value="movers">This week&apos;s movers</TabsTrigger>
        </TabsList>
        <TabsContent value="global">{scope === "global" ? <Board scope="global" you={you} /> : null}</TabsContent>
        <TabsContent value="region">{scope === "region" ? <Board scope="region" you={you} /> : null}</TabsContent>
        <TabsContent value="movers">{scope === "movers" ? <Board scope="movers" you={you} /> : null}</TabsContent>
      </Tabs>
    </OnlineShell>
  );
}
