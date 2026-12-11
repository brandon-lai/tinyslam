import { notFound } from "next/navigation";
import { PortraitSheet } from "./sheet";

// Dev only: renders every bot portrait for scripts/portraits.ts to save as PNGs.
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <PortraitSheet />;
}
