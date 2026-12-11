import type { Metadata } from "next";
import { PracticeSetup } from "@/components/practice-setup";

export const metadata: Metadata = { title: "Rally practice", description: "Groove your timing in Tinyslam: a partner who keeps every ball in play, or a ball machine on a rhythm. No score." };

export default function Page() {
  return <PracticeSetup />;
}
