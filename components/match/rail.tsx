"use client";

import type { HudState } from "@/game/engine";
import { CLUB } from "@/lib/club";
import { updateSettings, type Settings } from "@/lib/settings";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const SURFACE_LABEL = { clay: "Clay", hard: "Hard court", grass: "Grass" } as const;
const SURFACE_NOTE = { clay: "Slow and high. You can slide.", hard: "Medium pace, true bounce.", grass: "Fast and low. Slice skids." } as const;
const TIME_LABEL = { day: "Day", dusk: "Dusk", night: "Night" } as const;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-[var(--rule)] px-4 py-3 first:border-t-0">
      <h2 className="pixel mb-2 text-[8px] leading-none text-ink-2">{title}</h2>
      {children}
    </section>
  );
}

// The right rail: club ladder, court, time and weather, commentary, view controls.
export function Rail({ hud, opponentLevel, surface, time, weather, rainCounts, settings, onRotate }: { hud: HudState; opponentLevel: number; surface: keyof typeof SURFACE_LABEL; time: keyof typeof TIME_LABEL; weather: "dry" | "rain"; rainCounts: boolean; settings: Settings; onRotate: (d: number) => void }) {
  return (
    <aside className="flex h-full flex-col overflow-hidden rounded-[10px] bg-rail/90 text-[15px] shadow-[0_0_0_1px_var(--rule)]" aria-label="Match details">
      <Section title="CLUB LADDER">
        <ol className="space-y-0.5">
          {[...CLUB].reverse().map((m) => (
            <li key={m.level} className={cn("flex items-baseline gap-2 rounded-[4px] px-1.5 py-0.5", m.level === opponentLevel && "bg-moss-tint")}>
              <span className="pixel w-4 text-[8px] text-ink-2">{6 - m.level}</span>
              <span className="flex-1">{m.name}</span>
              <span className="pixel text-[8px] text-ink-2">LV {m.level}</span>
            </li>
          ))}
        </ol>
      </Section>
      <Section title="COURT">
        <p>{SURFACE_LABEL[surface]}</p>
        <p className="text-[14px] text-muted-foreground">{SURFACE_NOTE[surface]}</p>
      </Section>
      <Section title="TIME AND WEATHER">
        <p>
          {TIME_LABEL[time]}, {weather === "rain" ? "rain" : "dry"}
        </p>
        {weather === "rain" ? <p className="text-[14px] text-muted-foreground">{rainCounts ? "Wet court: lower, quicker bounce." : "Ranked plays dry whatever the sky."}</p> : null}
      </Section>
      <Section title="COMMENTARY">
        <ol className="min-h-[7.5rem] space-y-1 text-[14px] italic" aria-live="polite" aria-atomic="false">
          {hud.commentary.length === 0 ? <li className="text-muted-foreground not-italic">Quiet on court. First serve coming.</li> : null}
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
          onValueChange={(v: string[]) => v[0] && updateSettings({ view: v[0] as Settings["view"] })}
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
          <Button variant="outline" className="h-11 flex-1" onClick={() => onRotate(-1)} disabled={settings.view !== "classic"} aria-label="Turn view left">
            ⟲
          </Button>
          <Button variant="outline" className="h-11 flex-1" onClick={() => updateSettings({ zoom: Math.max(0.8, +(settings.zoom - 0.1).toFixed(2)) })} aria-label="Zoom out">
            −
          </Button>
          <Button variant="outline" className="h-11 flex-1" onClick={() => updateSettings({ zoom: Math.min(1.6, +(settings.zoom + 0.1).toFixed(2)) })} aria-label="Zoom in">
            +
          </Button>
          <Button variant="outline" className="h-11 flex-1" onClick={() => onRotate(1)} disabled={settings.view !== "classic"} aria-label="Turn view right">
            ⟳
          </Button>
        </div>
      </Section>
    </aside>
  );
}
