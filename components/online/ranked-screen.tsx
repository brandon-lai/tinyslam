"use client";

import Link from "next/link";
import { useAccount } from "@/lib/account";
import { SignInPanel } from "@/components/account/account-panel";
import { Spinner } from "@/components/ui/spinner";
import { OnlineShell } from "./shell";
import { QueueScreen } from "./queue-screen";

// Ranked needs a signed-in account (PRD); guests are pointed at casual and private matches.
export function RankedScreen() {
  const { account, loading } = useAccount();
  if (loading)
    return (
      <OnlineShell title="Ranked">
        <p className="flex items-center gap-2 text-[15px] text-muted-foreground" role="status">
          <Spinner /> Checking your sign-in…
        </p>
      </OnlineShell>
    );
  if (!account)
    return (
      <OnlineShell title="Ranked" lede="Ranked needs an account, so your rating follows you. Guests can play casual and private matches without one.">
        <SignInPanel />
        <p className="text-[15px]">
          Or play without an account: <Link href="/online/casual" className="underline underline-offset-4">casual queue</Link> or a <Link href="/online/private" className="underline underline-offset-4">private link</Link>.
        </p>
      </OnlineShell>
    );
  return (
    <QueueScreen ranked account={account}>
      <p className="text-[15px] text-muted-foreground">
        Signed in as {account.name}. <Link href="/account" className="underline underline-offset-4">Account</Link> · <Link href="/leaderboard" className="underline underline-offset-4">Leaderboard</Link>
      </p>
    </QueueScreen>
  );
}
