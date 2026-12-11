"use client";
// Accounts are passkeys: no password, email or third-party sign-in. The match server keeps
// the public key; this browser keeps a session token in localStorage (the API is on
// another site, so a cookie would be a blocked third-party cookie).
import { startAuthentication, startRegistration, WebAuthnError } from "@simplewebauthn/browser";
import { useCallback, useEffect, useState } from "react";
import { api, hasServer } from "@/lib/online";

export interface Account {
  name: string;
  rating: number | null; // null during placement
  placement: string | null; // "Placement 3/10"
  tier: string | null;
  matches: number;
  wins: number;
  losses: number;
  region: string;
  cooldownMs: number;
}

export interface LadderRow {
  rank: number | null;
  name: string;
  rating: number | null;
  placement: string | null;
  wins: number;
  losses: number;
  you?: boolean;
}

const KEY = "tinyslam.session.v1";
const EVENT = "tinyslam-session";

export function sessionToken(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function setSession(token: string | null) {
  try {
    if (token) localStorage.setItem(KEY, token);
    else localStorage.removeItem(KEY);
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

const auth = (): Record<string, string> => {
  const t = sessionToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
};

export function authed<T>(path: string, init?: RequestInit): Promise<T> {
  return api<T>(path, { ...init, headers: { ...auth(), ...(init?.headers ?? {}) } });
}

function explain(e: unknown): Error {
  if (e instanceof WebAuthnError && e.code === "ERROR_CEREMONY_ABORTED") return new Error("The passkey prompt was closed. Nothing was saved.");
  if (e instanceof Error && e.name === "NotAllowedError") return new Error("The passkey prompt was closed or timed out. Nothing was saved.");
  return e instanceof Error ? e : new Error(String(e));
}

export async function signUp(name: string): Promise<Account> {
  const o = await api<{ cid: string; options: Parameters<typeof startRegistration>[0]["optionsJSON"] }>("/api/auth/register/options", { method: "POST", body: JSON.stringify({ name }) });
  let response;
  try {
    response = await startRegistration({ optionsJSON: o.options });
  } catch (e) {
    throw explain(e);
  }
  const v = await api<{ token: string; account: Account }>("/api/auth/register/verify", { method: "POST", body: JSON.stringify({ cid: o.cid, response }) });
  setSession(v.token);
  return v.account;
}

export async function signIn(): Promise<Account> {
  const o = await api<{ cid: string; options: Parameters<typeof startAuthentication>[0]["optionsJSON"] }>("/api/auth/login/options", { method: "POST", body: "{}" });
  let response;
  try {
    response = await startAuthentication({ optionsJSON: o.options });
  } catch (e) {
    throw explain(e);
  }
  const v = await api<{ token: string; account: Account }>("/api/auth/login/verify", { method: "POST", body: JSON.stringify({ cid: o.cid, response }) });
  setSession(v.token);
  return v.account;
}

export async function signOut(): Promise<void> {
  await authed("/api/auth/logout", { method: "POST", body: "{}" }).catch(() => null);
  setSession(null);
}

export async function rankedTicket(): Promise<string> {
  return (await authed<{ ticket: string }>("/api/ticket", { method: "POST", body: "{}" })).ticket;
}

// The signed-in account, or null. `loading` until the first answer.
export function useAccount(): { account: Account | null; loading: boolean; refresh: () => void } {
  const [state, setState] = useState<{ account: Account | null; loading: boolean }>({ account: null, loading: true });
  const refresh = useCallback(() => {
    if (!hasServer || !sessionToken()) {
      setState({ account: null, loading: false });
      return;
    }
    authed<Account>("/api/me")
      .then((account) => setState({ account, loading: false }))
      .catch((e: Error) => {
        // An expired or revoked session: forget it.
        if (/not signed in/.test(e.message)) setSession(null);
        setState({ account: null, loading: false });
      });
  }, []);
  useEffect(() => {
    // The token is in localStorage, which only exists after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
    window.addEventListener(EVENT, refresh);
    return () => window.removeEventListener(EVENT, refresh);
  }, [refresh]);
  return { ...state, refresh };
}

export function useLadder(on: boolean): LadderRow[] | null {
  const [rows, setRows] = useState<LadderRow[] | null>(null);
  useEffect(() => {
    if (!on || !hasServer) return;
    let live = true;
    authed<{ rows: LadderRow[] }>("/api/ladder")
      .then((r) => live && setRows(r.rows))
      .catch(() => live && setRows([]));
    return () => {
      live = false;
    };
  }, [on]);
  return rows;
}
