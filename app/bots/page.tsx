import type { Metadata } from "next";
import { BotsGallery } from "@/components/bots-gallery";

export const metadata: Metadata = {
  title: "Play a style",
  description: "Tinyslam opponents that play the way famous players do: legends and the current top 20 men and women, at any level from 1 to 5.",
};

export default function Page() {
  return <BotsGallery />;
}
