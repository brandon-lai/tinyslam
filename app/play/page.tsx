import type { Metadata } from "next";
import { Suspense } from "react";
import { PlayRoute } from "./play-route";

export const metadata: Metadata = { title: "Practice" };

export default function Page() {
  return (
    <Suspense>
      <PlayRoute />
    </Suspense>
  );
}
