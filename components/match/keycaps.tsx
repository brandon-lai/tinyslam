import { keyLabel, type Keymap } from "@/game/input";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";

function Cap({ code, lit, wide }: { code: string; lit?: boolean; wide?: boolean }) {
  return <Kbd className={cn(wide && "min-w-11", lit && "bg-primary text-primary-foreground")}>{keyLabel(code)}</Kbd>;
}

// Both labels share one grid cell and the hidden one keeps its space, so the box is always as
// wide as the wider label. The court is framed around this box, and a box that resized when
// serving started or ended made the whole court jump (about 10% at 1440×900).
function Swap({ on, a, b }: { on: boolean; a: string; b: string }) {
  return (
    <span className="grid">
      <span className={cn("[grid-area:1/1]", !on && "invisible")}>{a}</span>
      <span className={cn("[grid-area:1/1]", on && "invisible")}>{b}</span>
    </span>
  );
}

// Control hints as keycaps, bottom left (PRD interface).
export function Keycaps({ keys, powerArmed, serving, drill = false }: { keys: Keymap; powerArmed: boolean; serving: boolean; drill?: boolean }) {
  return (
    <div className="pixel pointer-events-none grid grid-cols-[auto_auto] items-center gap-x-3 gap-y-1.5 rounded-[10px] bg-background p-2 text-[8px] leading-none text-ink-2">
      <span className="flex gap-1">
        <Cap code={keys.up[0]} />
        <Cap code={keys.left[0]} />
        <Cap code={keys.down[0]} />
        <Cap code={keys.right[0]} />
      </span>
      <Swap on={serving} a="SLIDE / AIM SERVE" b="MOVE · TAP TWICE: DASH" />
      <span className="flex gap-1">
        <Cap code={keys.topspin[0]} />
        <Cap code={keys.slice[0]} />
        <Cap code={keys.lob[0]} />
        <Cap code={keys.drop[0]} />
      </span>
      <Swap on={serving} a={`TOSS: ${keyLabel(keys.topspin[0])} KICK · ${keyLabel(keys.slice[0])} SLICE`} b="HOLD, RELEASE: TOP · SLICE · LOB · DROP" />
      <span className="flex gap-1">
        <Cap code={keys.power[0]} wide lit={powerArmed} />
      </span>
      <Swap on={powerArmed} a="POWER ARMED" b="TAP FOR POWER" />
      {drill && keys.reset[0] ? (
        <>
          <span className="flex gap-1">
            <Cap code={keys.reset[0]} />
          </span>
          <span>RESET COUNT</span>
        </>
      ) : null}
      <span className="flex gap-1">
        <Cap code={keys.menu[0]} />
      </span>
      <span>{drill ? "PAUSE · SETTINGS" : "SETTINGS"}</span>
    </div>
  );
}
