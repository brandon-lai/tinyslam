import type { Metadata } from "next";
import Link from "next/link";
import { SettingsPanel } from "@/components/settings-panel";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 px-6 pt-10 pb-16">
      <div>
        <Link href="/" className="pixel text-[16px] leading-none text-primary">
          TINYSLAM
        </Link>
        <h1 className="mt-4 text-3xl">Settings</h1>
        <p className="text-muted-foreground">Saved in this browser. In a match, Esc opens the same panel.</p>
      </div>
      <SettingsPanel />
      <Button variant="outline" className="h-11 self-start" render={<Link href="/" />}>
        Back to the clubhouse
      </Button>
    </main>
  );
}
