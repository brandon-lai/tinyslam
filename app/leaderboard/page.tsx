import type { Metadata } from "next";
import { Leaderboard } from "@/components/ranked/leaderboard";

export const metadata: Metadata = { title: "Leaderboard" };

export default function Page() {
  return <Leaderboard />;
}
