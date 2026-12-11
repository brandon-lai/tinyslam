"use client";

import { useAccount } from "@/lib/account";
import { OnlineShell } from "@/components/online/shell";
import { Spinner } from "@/components/ui/spinner";
import { AccountSummary, SignInPanel } from "./account-panel";

export function AccountScreen() {
  const { account, loading } = useAccount();
  return (
    <OnlineShell title="Your account" lede="An account is only for ranked. Practice, casual and private matches never need one.">
      {loading ? (
        <p className="flex items-center gap-2 text-[15px] text-muted-foreground" role="status">
          <Spinner /> Checking your sign-in…
        </p>
      ) : account ? (
        <AccountSummary account={account} />
      ) : (
        <SignInPanel />
      )}
    </OnlineShell>
  );
}
