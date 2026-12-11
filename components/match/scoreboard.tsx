import type { HudState } from "@/game/engine";
import { cn } from "@/lib/utils";

// The LED board, top centre: names, sets, games, point, and the last serve's speed.
// `led` overrides a name on the board only (a bot shows its surname, as scoreboards do).
export function Scoreboard({ hud, led }: { hud: HudState; led?: (string | undefined)[] }) {
  const sets = hud.sets;
  const row = (p: number) => (
    <tr key={p} className="h-7">
      <td className="w-4 pr-1 text-center" aria-label={hud.server === p ? "serving" : undefined}>
        {hud.server === p && hud.winner < 0 ? <span className="inline-block size-2 bg-led-on" aria-hidden /> : null}
      </td>
      <th scope="row" title={hud.names[p]} className={cn("max-w-[10.5rem] truncate pr-4 text-left font-normal", p === hud.you ? "text-led-on" : "text-led-dim")}>
        {led?.[p] ? (
          <>
            <span aria-hidden>{led[p]}</span>
            <span className="sr-only">{hud.names[p]}</span>
          </>
        ) : (
          hud.names[p]
        )}
        {p === hud.you ? <span className="sr-only"> (you)</span> : null}
      </th>
      {sets.map((s, i) => (
        <td key={i} className={cn("w-6 text-center tabular-nums", s[p] > s[1 - p] ? "text-led-on" : "text-led-dim")}>
          {s[p]}
        </td>
      ))}
      <td className="w-7 text-center text-led-on tabular-nums">{hud.winner >= 0 ? "" : hud.games[p]}</td>
      <td className="w-10 bg-led-cell text-center text-led-on tabular-nums">{hud.winner >= 0 ? (hud.winner === p ? "WIN" : "") : hud.points[p]}</td>
    </tr>
  );
  return (
    <div className="pixel pointer-events-none flex items-stretch gap-0 rounded-[6px] bg-led p-1.5 text-[16px] leading-none text-led-on shadow-led">
      <table className="border-separate border-spacing-x-0 border-spacing-y-0.5" aria-label="Score">
        <tbody>
          {row(0)}
          {row(1)}
        </tbody>
      </table>
      <div className="ml-1.5 flex w-[4.5rem] flex-col items-center justify-center rounded-[3px] bg-led-cell px-1 text-center" aria-label="Last serve speed">
        <span className="text-[16px] text-led-on tabular-nums">{hud.serveKmh || "—"}</span>
        <span className="mt-1 text-[8px] text-led-dim">KM/H</span>
      </div>
    </div>
  );
}
