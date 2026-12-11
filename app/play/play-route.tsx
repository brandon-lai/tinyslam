"use client";

import { useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { setupFromParams } from "@/lib/club";
import { MatchScreen } from "@/components/match/match-screen";

export function PlayRoute() {
  const p = useSearchParams();
  const key = p.toString();
  const setup = useMemo(() => setupFromParams(new URLSearchParams(key)), [key]);
  return <MatchScreen key={key} setup={setup} tutorial={p.get("tutorial") === "1"} />;
}
