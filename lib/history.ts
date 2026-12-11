// Every finished match keeps its seed and input log (a few KB) so Phase 5 replays can
// rebuild it exactly. Offline matches live in this browser only.
import type { InputLog } from "@/sim/log";
import type { MatchResult } from "@/components/match/post-match";

const KEY = "tinyslam.matches.v1";
const KEEP = 20;

export interface SavedMatch {
  at: number;
  result: MatchResult;
  log: InputLog;
}

export function loadMatches(): SavedMatch[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function saveMatch(log: InputLog, result: MatchResult): void {
  try {
    const all = [{ at: Date.now(), result, log }, ...loadMatches()].slice(0, KEEP);
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Storage full or blocked: the match still counts on screen.
  }
}
