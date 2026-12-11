"use client";

import { useEffect, useRef } from "react";
import { BOTS } from "@/lib/roster";

declare global {
  interface Window {
    __portraits?: Record<string, string>;
  }
}

export function PortraitSheet() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true;
    void import("@/game/portrait").then(({ PortraitRenderer }) => {
      if (!live || !ref.current) return;
      const pr = new PortraitRenderer(ref.current);
      const out: Record<string, string> = {};
      for (const b of BOTS) {
        pr.draw({ accent: b.look.accent, hair: b.look.hair, hairStyle: b.look.hairStyle, hand: b.hand, surface: b.surface });
        out[b.id] = ref.current.toDataURL("image/png");
      }
      pr.dispose();
      window.__portraits = out;
    });
    return () => {
      live = false;
    };
  }, []);
  return <canvas ref={ref} aria-hidden />;
}
