"use client"

import type { HudState } from "@/game/engine"
import { CLUB } from "@/lib/club"
import type { LadderRow } from "@/lib/account"
import { updateSettings, type Settings } from "@/lib/settings"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const SURFACE_LABEL = {
  clay: "Clay",
  hard: "Hard court",
  grass: "Grass",
} as const
const SURFACE_NOTE = {
  clay: "Slow and high. You can slide.",
  hard: "Medium pace, true bounce.",
  grass: "Fast and low. Slice skids.",
} as const
const TIME_LABEL = { day: "Day", dusk: "Dusk", night: "Night" } as const

function Section({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="border-t border-[var(--rule)] px-4 py-3 first:border-t-0">
      <h2 className="pixel mb-2 text-[8px] leading-none text-ink-2">{title}</h2>
      {children}
    </section>
  )
}

// The right rail: club ladder, court, time and weather, commentary, view controls.
export interface RailMatch {
  players: { name: string; rating?: number; connected: boolean }[]
  you: number
  pingMs: number
  mode: string
}

export function Rail({
  hud,
  opponentLevel,
  surface,
  time,
  weather,
  rainCounts,
  settings,
  onRotate,
  match,
  top,
  quiet = "Quiet on court. First serve coming.",
  bot,
  ladder,
}: {
  hud: HudState
  opponentLevel: number
  surface: keyof typeof SURFACE_LABEL
  time: keyof typeof TIME_LABEL
  weather: "dry" | "rain"
  rainCounts: boolean
  settings: Settings
  onRotate: (d: number) => void
  match?: RailMatch
  top?: React.ReactNode // replaces the ladder (rally practice)
  quiet?: string
  bot?: { name: string; style: string; rank: string | null; sigs: string[] }
  ladder?: LadderRow[] | null // ranked: you with two above and two below
}) {
  return (
    <aside
      className="flex h-full flex-col overflow-hidden rounded-[10px] bg-rail/90 text-[15px] shadow-[0_0_0_1px_var(--rule)]"
      aria-label="Match details"
    >
      {top ? (
        top
      ) : match ? (
        <Section title={`${match.mode.toUpperCase()} MATCH`}>
          <ol className="space-y-0.5">
            {match.players.map((p, i) => (
              <li
                key={i}
                className={cn(
                  "flex items-baseline gap-2 rounded-[4px] px-1.5 py-0.5",
                  i === match.you && "bg-moss-tint"
                )}
              >
                <span className="flex-1">
                  {p.name}
                  {i === match.you ? (
                    <span className="text-muted-foreground"> (you)</span>
                  ) : null}
                </span>
                {p.rating ? (
                  <span className="pixel text-[8px] text-ink-2">
                    {Math.round(p.rating)}
                  </span>
                ) : null}
                {!p.connected ? (
                  <span className="pixel text-[8px] text-destructive">
                    AWAY
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
          <p
            className={cn(
              "mt-1 text-[14px] tabular-nums",
              match.pingMs > 150 ? "text-destructive" : "text-muted-foreground"
            )}
          >
            Ping {Math.round(match.pingMs)} ms
            {match.pingMs > 150
              ? ": above 150 ms your late swings count against you."
              : ""}
          </p>
        </Section>
      ) : null}
      {match && ladder?.length ? (
        <Section title="CLUB LADDER">
          <ol className="space-y-0.5">
            {ladder.map((r) => (
              <li
                key={r.name}
                className={cn(
                  "flex items-baseline gap-2 rounded-[4px] px-1.5 py-0.5",
                  r.you && "bg-moss-tint"
                )}
              >
                <span className="pixel w-6 text-[8px] text-ink-2">
                  {r.rank ?? "–"}
                </span>
                <span className="flex-1 truncate">{r.name}</span>
                <span className="pixel text-[8px] text-ink-2">
                  {r.rating ?? "PLACING"}
                </span>
              </li>
            ))}
          </ol>
        </Section>
      ) : null}
      {top || match ? null : bot ? (
        <Section title="OPPONENT">
          <p>
            {bot.name}
            <span className="pixel ml-2 text-[8px] text-ink-2">LV {opponentLevel}</span>
          </p>
          {bot.rank ? <p className="text-[14px] text-muted-foreground">{bot.rank}</p> : null}
          <p className="mt-1 text-[14px] text-muted-foreground">{bot.style}</p>
          {bot.sigs.length ? <p className="mt-1 text-[14px]">{bot.sigs.join(" · ")}</p> : null}
        </Section>
      ) : (
        <Section title="CLUB LADDER">
          <ol className="space-y-0.5">
            {[...CLUB].reverse().map((m) => (
              <li
                key={m.level}
                className={cn(
                  "flex items-baseline gap-2 rounded-[4px] px-1.5 py-0.5",
                  m.level === opponentLevel && "bg-moss-tint"
                )}
              >
                <span className="pixel w-4 text-[8px] text-ink-2">
                  {6 - m.level}
                </span>
                <span className="flex-1">{m.name}</span>
                <span className="pixel text-[8px] text-ink-2">
                  LV {m.level}
                </span>
              </li>
            ))}
          </ol>
        </Section>
      )}
      <Section title="COURT">
        <p>{SURFACE_LABEL[surface]}</p>
        <p className="text-[14px] text-muted-foreground">
          {SURFACE_NOTE[surface]}
        </p>
      </Section>
      <Section title="TIME AND WEATHER">
        <p>
          {TIME_LABEL[time]}, {weather === "rain" ? "rain" : "dry"}
        </p>
        {weather === "rain" ? (
          <p className="text-[14px] text-muted-foreground">
            {rainCounts
              ? "Wet court: lower, quicker bounce."
              : "Ranked plays dry whatever the sky."}
          </p>
        ) : null}
      </Section>
      <Section title="COMMENTARY">
        <ol
          className="min-h-[7.5rem] space-y-1 text-[14px] italic"
          aria-live="polite"
          aria-atomic="false"
        >
          {hud.commentary.length === 0 ? (
            <li className="text-muted-foreground not-italic">
              {quiet}
            </li>
          ) : null}
          {hud.commentary.map((c, i) => (
            <li key={c.id} className={cn(i > 0 && "text-muted-foreground")}>
              {c.text}
            </li>
          ))}
        </ol>
      </Section>
      <Section title="VIEW">
        <ToggleGroup
          value={[settings.view]}
          onValueChange={(v: string[]) =>
            v[0] && updateSettings({ view: v[0] as Settings["view"] })
          }
          className="w-full"
          aria-label="Camera"
        >
          <ToggleGroupItem value="court" className="h-11 flex-1">
            Court
          </ToggleGroupItem>
          <ToggleGroupItem value="classic" className="h-11 flex-1">
            Classic
          </ToggleGroupItem>
        </ToggleGroup>
        <div className="mt-2 flex gap-2">
          <Button
            variant="outline"
            className="h-11 flex-1"
            onClick={() => onRotate(-1)}
            disabled={settings.view !== "classic"}
            aria-label="Turn view left"
          >
            ⟲
          </Button>
          <Button
            variant="outline"
            className="h-11 flex-1"
            onClick={() =>
              updateSettings({
                zoom: Math.max(0.8, +(settings.zoom - 0.1).toFixed(2)),
              })
            }
            aria-label="Zoom out"
          >
            −
          </Button>
          <Button
            variant="outline"
            className="h-11 flex-1"
            onClick={() =>
              updateSettings({
                zoom: Math.min(1.6, +(settings.zoom + 0.1).toFixed(2)),
              })
            }
            aria-label="Zoom in"
          >
            +
          </Button>
          <Button
            variant="outline"
            className="h-11 flex-1"
            onClick={() => onRotate(1)}
            disabled={settings.view !== "classic"}
            aria-label="Turn view right"
          >
            ⟳
          </Button>
        </div>
      </Section>
    </aside>
  )
}
