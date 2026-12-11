import type { Metadata } from "next";
import { RankedScreen } from "@/components/online/ranked-screen";

export const metadata: Metadata = { title: "Ranked" };

export default function Page() {
  return <RankedScreen />;
}
