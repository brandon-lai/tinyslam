"use client";

import { useSearchParams } from "next/navigation";
import { RoomScreen } from "@/components/online/room-screen";

export function RoomRoute() {
  const id = (useSearchParams().get("id") ?? "").replace(/[^a-z0-9]/g, "").slice(0, 24);
  return <RoomScreen key={id} id={id} />;
}
