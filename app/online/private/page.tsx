import type { Metadata } from "next";
import { PrivateSetup } from "@/components/online/private-setup";

export const metadata: Metadata = { title: "Play a friend" };

export default function Page() {
  return <PrivateSetup />;
}
