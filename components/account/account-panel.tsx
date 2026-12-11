"use client";

import Link from "next/link";
import { useState } from "react";
import { signIn, signOut, signUp, type Account } from "@/lib/account";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";

const NAME_RULE = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{2,15}$/u; // the server's rule (cleanAccountName)

// Sign up or sign in with a passkey. No password, no email, no other company in the loop.
export function SignInPanel({ onDone }: { onDone?: (a: Account) => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<"up" | "in" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const supported = typeof window === "undefined" || "PublicKeyCredential" in window;

  const run = async (k: "up" | "in") => {
    setBusy(k);
    setError(null);
    try {
      const a = k === "up" ? await signUp(name.trim()) : await signIn();
      onDone?.(a);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (!supported) return <p className="rounded-[10px] bg-moss-tint p-4 text-[15px]">This browser can&apos;t use passkeys, which Tinyslam accounts are made of. Casual and private matches still work without an account.</p>;

  return (
    <div className="flex flex-col gap-6">
      <form
        className="flex flex-col gap-4 rounded-[16px] bg-moss-tint p-6 shadow-[0_0_0_1px_var(--rule)]"
        onSubmit={(e) => {
          e.preventDefault();
          if (NAME_RULE.test(name.trim())) void run("up");
          else setError("Pick a name of 3 to 16 characters that starts with a letter or digit.");
        }}
      >
        <h2 className="text-xl">New here</h2>
        <div className="grid gap-1.5">
          <Label htmlFor="acct-name" className="text-[15px] font-normal">
            Your name on the ladder
          </Label>
          <Input id="acct-name" value={name} maxLength={16} autoComplete="username webauthn" aria-invalid={error !== null && busy === null && !NAME_RULE.test(name.trim()) ? true : undefined} aria-describedby="acct-name-help" onChange={(e) => setName(e.target.value)} />
          <p id="acct-name-help" className="text-[13px] text-muted-foreground">
            3 to 16 characters, starting with a letter or digit; spaces, dots, dashes and underscores are fine after that. Everyone sees it, and it can&apos;t be changed yet.
          </p>
        </div>
        <Button type="submit" className="h-11 text-[15px]" disabled={busy !== null}>
          {busy === "up" ? <Spinner /> : null}
          Make an account with a passkey
        </Button>
      </form>
      <div className="flex flex-col gap-3">
        <h2 className="text-xl">Played ranked before</h2>
        <Button variant="outline" className="h-11 self-start text-[15px]" disabled={busy !== null} onClick={() => void run("in")}>
          {busy === "in" ? <Spinner /> : null}
          Sign in with your passkey
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-[15px] text-destructive">
          {error}
        </p>
      ) : null}
      <p className="text-[13px] text-muted-foreground">
        A passkey is a key your device keeps, unlocked with your fingerprint, face or screen lock. Tinyslam stores only its public half: no password, no email address, and no other company signs you in. Sync it through your password manager to play from another device.
      </p>
    </div>
  );
}

export function AccountSummary({ account }: { account: Account }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-col gap-4 rounded-[16px] bg-moss-tint p-6 shadow-[0_0_0_1px_var(--rule)]">
      <p className="text-[15px]">
        Signed in as <strong className="font-semibold">{account.name}</strong>.
      </p>
      <p className="text-2xl tabular-nums">
        {account.rating !== null ? `Rating ${account.rating}` : account.placement}
        {account.tier ? <span className="text-muted-foreground"> · {account.tier}</span> : null}
      </p>
      <p className="text-[15px] text-muted-foreground tabular-nums">
        {account.matches} ranked {account.matches === 1 ? "match" : "matches"}, {account.wins} won, {account.losses} lost.{account.rating === null ? " Your rating shows after 10 placement matches." : ""}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="h-11" render={<Link href={`/profile/${encodeURIComponent(account.name)}`} />}>
          Your profile
        </Button>
        <Button
          variant="ghost"
          className="h-11"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void signOut().finally(() => setBusy(false));
          }}
        >
          Sign out
        </Button>
      </div>
    </div>
  );
}
