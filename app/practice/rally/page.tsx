import type { Metadata } from "next";
import { Suspense } from "react";
import { RallyRoute } from "./rally-route";

export const metadata: Metadata = { title: "Rally practice" };

export default function Page() {
  return (
    <Suspense>
      <RallyRoute />
    </Suspense>
  );
}
