import type { Metadata } from "next";
import { OnlineShell } from "@/components/online/shell";

export const metadata: Metadata = { title: "Ranked" };

export default function Page() {
  return (
    <OnlineShell title="Ranked" lede="Ranked needs a signed-in account. Guests can play casual and private matches.">
      <p className="text-[15px]">Accounts open with the ranked beta.</p>
    </OnlineShell>
  );
}
