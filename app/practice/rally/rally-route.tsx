"use client";

import { useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { practiceFromParams } from "@/lib/club";
import { MatchScreen } from "@/components/match/match-screen";

export function RallyRoute() {
  const p = useSearchParams();
  const key = p.toString();
  const practice = useMemo(() => practiceFromParams(new URLSearchParams(key)), [key]);
  return <MatchScreen key={key} practice={practice} />;
}
