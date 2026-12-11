import { keyLabel, type Keymap } from "@/game/input";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";

function Cap({ code, lit, wide }: { code: string; lit?: boolean; wide?: boolean }) {
  return <Kbd className={cn(wide && "min-w-11", lit && "bg-primary text-primary-foreground")}>{keyLabel(code)}</Kbd>;
}

// Control hints as keycaps, bottom left (PRD interface).
export function Keycaps({ keys, powerArmed, serving }: { keys: Keymap; powerArmed: boolean; serving: boolean }) {
  return (
    <div className="pixel pointer-events-none grid grid-cols-[auto_auto] items-center gap-x-3 gap-y-1.5 rounded-[10px] bg-background p-2 text-[8px] leading-none text-ink-2">
      <span className="flex gap-1">
        <Cap code={keys.up[0]} />
        <Cap code={keys.left[0]} />
        <Cap code={keys.down[0]} />
        <Cap code={keys.right[0]} />
      </span>
      <span>{serving ? "SLIDE / AIM SERVE" : "MOVE / AIM"}</span>
      <span className="flex gap-1">
        <Cap code={keys.topspin[0]} />
        <Cap code={keys.slice[0]} />
        <Cap code={keys.lob[0]} />
        <Cap code={keys.drop[0]} />
      </span>
      <span>{serving ? "TOSS: J KICK · K SLICE" : "HOLD, RELEASE: TOP · SLICE · LOB · DROP"}</span>
      <span className="flex gap-1">
        <Cap code={keys.power[0]} wide lit={powerArmed} />
      </span>
      <span>{powerArmed ? "POWER ARMED" : "TAP FOR POWER"}</span>
      <span className="flex gap-1">
        <Cap code={keys.menu[0]} />
      </span>
      <span>SETTINGS</span>
    </div>
  );
}
