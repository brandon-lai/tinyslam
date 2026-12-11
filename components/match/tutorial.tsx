"use client";

import Link from "next/link";
import { keyLabel, type Keymap } from "@/game/input";
import { Kbd } from "@/components/ui/kbd";
import { Button } from "@/components/ui/button";

export const TUTORIAL_STEPS = [
  { id: "move", title: "Move", body: (k: Keymap) => <>Hold <Kbd>{keyLabel(k.up[0])}</Kbd><Kbd>{keyLabel(k.left[0])}</Kbd><Kbd>{keyLabel(k.down[0])}</Kbd><Kbd>{keyLabel(k.right[0])}</Kbd> to run, and tap a direction twice to dash. You are the player with the green ring, at the near end.</> },
  { id: "hit", title: "Hold, then release", body: (k: Keymap) => <>When the ball comes, hold <Kbd>{keyLabel(k.topspin[0])}</Kbd> to wind up and let go as it reaches you. The ring on the ground shows where it will bounce.</> },
  { id: "perfect", title: "Time it", body: () => <>Let go just as the ball meets your racket. Within 30 ms is Perfect, and the ball flies faster. Watch the word that pops up.</> },
  { id: "aim", title: "Aim", body: (k: Keymap) => <>Hold <Kbd>{keyLabel(k.left[0])}</Kbd> or <Kbd>{keyLabel(k.right[0])}</Kbd> as you let go to aim across the court. Hold the direction longer to go closer to the line.</> },
  { id: "serve", title: "Serve", body: (k: Keymap) => <>On your serve, press <Kbd>{keyLabel(k.topspin[0])}</Kbd> to toss and press it again at the top of the meter. Get one in.</> },
] as const;

export function TutorialCoach({ step, keys, onFinish }: { step: number; keys: Keymap | null; onFinish: () => void }) {
  if (!keys) return null;
  const done = step >= TUTORIAL_STEPS.length;
  const s = TUTORIAL_STEPS[Math.min(step, TUTORIAL_STEPS.length - 1)];
  return (
    <aside aria-live="polite" className="absolute top-28 left-4 w-72 rounded-[10px] bg-card/95 p-4 text-[15px] shadow-[0_0_0_1px_var(--rule),0_8px_24px_-12px_var(--scrim)]">
      <p className="pixel text-[8px] text-ink-2">{done ? "ALL SET" : `STEP ${step + 1} OF ${TUTORIAL_STEPS.length}`}</p>
      {done ? (
        <>
          <h2 className="mt-1 text-lg">You can rally.</h2>
          <p className="mt-1 text-muted-foreground">Finish this set, or pick an opponent at the clubhouse.</p>
          <Button className="mt-3 h-11 w-full" onClick={onFinish} render={<Link href="/" />}>
            Go to the clubhouse
          </Button>
        </>
      ) : (
        <>
          <h2 className="mt-1 text-lg">{s.title}</h2>
          <p className="mt-1 leading-relaxed text-muted-foreground [&_kbd]:mx-0.5">{s.body(keys)}</p>
        </>
      )}
    </aside>
  );
}
