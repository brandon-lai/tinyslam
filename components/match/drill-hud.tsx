import type { DrillHud } from "@/game/engine";
import type { DrillShot } from "@/sim/drill";
import { cn } from "@/lib/utils";

export const PACE_LABEL = { gentle: "Gentle", steady: "Steady", brisk: "Brisk" } as const;
export const SIDE_LABEL = { fh: "Forehand", bh: "Backhand", mixed: "Mixed" } as const;
export const DEPTH_LABEL = { short: "Short", mid: "Mid-court", deep: "Deep" } as const;
export const FOCUS_LABEL = { any: "Any shot", topspin: "Topspin", slice: "Slice", lob: "Lob", drop: "Drop shot", volley: "Volleys", serve: "Serves" } as const;
const SHOT_LABEL: Record<DrillShot, string> = { topspin: "Topspin", slice: "Slice", lob: "Lob", drop: "Drop", volley: "Volley", smash: "Smash", flat: "Flat", serve: "Serve" };

// The LED board in rally practice: the count where the score would be.
export function DrillBoard({ d, best, serveKmh }: { d: DrillHud | null; best: number; serveKmh: number }) {
  const serve = d?.cfg.focus === "serve";
  const unit = serve ? "IN A ROW" : "SHOTS";
  return (
    <div className="pixel pointer-events-none flex items-stretch rounded-[6px] bg-led p-1.5 text-[16px] leading-none text-led-on shadow-led">
      <table className="border-separate border-spacing-x-0 border-spacing-y-0.5" aria-label="Rally count">
        <tbody>
          <tr className="h-7">
            <th scope="row" className="pr-4 pl-1 text-left font-normal text-led-on">
              RALLY
            </th>
            <td className="w-12 bg-led-cell text-center tabular-nums">{d?.count ?? 0}</td>
          </tr>
          <tr className="h-7">
            <th scope="row" className="pr-4 pl-1 text-left font-normal text-led-dim">
              BEST
            </th>
            <td className="w-12 text-center text-led-dim tabular-nums">{best}</td>
          </tr>
        </tbody>
      </table>
      <div className="ml-1.5 flex w-[4.5rem] flex-col items-center justify-center rounded-[3px] bg-led-cell px-1 text-center" aria-label={serve ? "Last serve speed" : "Last rally"}>
        <span className="text-[16px] tabular-nums">{serve ? serveKmh || "—" : d?.rallies ? d.last : "—"}</span>
        <span className="mt-1 text-[8px] text-led-dim">{serve ? "KM/H" : `LAST · ${unit}`.slice(0, 11)}</span>
      </div>
    </div>
  );
}

// Rail section: the drill, your release split, and the shot tally.
export function DrillRailTop({ d, partner }: { d: DrillHud | null; partner: string }) {
  if (!d) return null;
  const g = d.grades;
  const total = g.perfect + g.good + g.early + g.late + g.miss;
  const rows: [string, number, string][] = [
    ["Perfect", g.perfect, "bg-primary"],
    ["Good", g.good, "bg-moss"],
    ["Early", g.early, "bg-ink-2"],
    ["Late", g.late, "bg-clay"],
    ["Miss", g.miss, "bg-destructive"],
  ];
  const shots = Object.entries(d.shots).filter(([, n]) => n) as [DrillShot, number][];
  return (
    <>
      <section className="px-4 py-3">
        <h2 className="pixel mb-2 text-[8px] leading-none text-ink-2">RALLY PRACTICE</h2>
        <p>{d.cfg.feeder === "machine" ? "Ball machine" : partner}</p>
        <p className="text-[14px] text-muted-foreground">
          {d.cfg.focus === "serve"
            ? "Serves, alternating boxes."
            : `${PACE_LABEL[d.cfg.pace]}, ${SIDE_LABEL[d.cfg.side].toLowerCase()}, ${DEPTH_LABEL[d.cfg.depth].toLowerCase()}. ${FOCUS_LABEL[d.cfg.focus]}.`}
        </p>
        {d.rallies ? (
          <p className="mt-1 text-[14px] text-muted-foreground tabular-nums">
            {d.rallies} {d.rallies === 1 ? "rally" : "rallies"}, average {d.avg.toFixed(1)}
          </p>
        ) : null}
      </section>
      <section className="border-t border-[var(--rule)] px-4 py-3">
        <h2 className="pixel mb-2 text-[8px] leading-none text-ink-2">YOUR TIMING</h2>
        <dl className="grid grid-cols-[4.5rem_1fr_2.75rem] items-center gap-x-2 gap-y-1 text-[14px]">
          {rows.map(([label, n, bar]) => (
            <div key={label} className="contents">
              <dt>{label}</dt>
              <dd className="h-2 rounded-[2px] bg-[var(--rule)]" aria-hidden>
                <div className={cn("h-full rounded-[2px]", bar)} style={{ width: `${total ? (100 * n) / total : 0}%` }} />
              </dd>
              <dd className="text-right tabular-nums">{total ? `${Math.round((100 * n) / total)}%` : "—"}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-[14px] text-muted-foreground">
          {shots.length ? shots.map(([k, n]) => `${SHOT_LABEL[k]} ${n}`).join(" · ") : "No shots yet."}
        </p>
      </section>
    </>
  );
}
