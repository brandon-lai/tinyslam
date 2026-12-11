import type { Metadata } from "next";
import { Suspense } from "react";
import { RoomRoute } from "./room-route";

export const metadata: Metadata = { title: "Online match" };

export default function Page() {
  return (
    <Suspense>
      <RoomRoute />
    </Suspense>
  );
}
