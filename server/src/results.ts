// Match results. Phase 3 keeps them in the room's own storage; ranked results and
// ratings land in D1 in one batch (see ratings.ts once accounts exist).
import type { Env } from "./env";
import type { RoomInit, SeatInit } from "./room";

export interface MatchResult {
  winner: number;
  reason: "played" | "forfeit";
  score: unknown;
  ticks: number;
  cfg: unknown;
  log: unknown;
  flags: boolean[];
  endedMs: number;
}

export async function recordMatch(env: Env, roomId: string, init: RoomInit, seats: SeatInit[], res: MatchResult): Promise<{ before: [number, number]; after: [number, number] } | undefined> {
  void env;
  void roomId;
  void init;
  void seats;
  void res;
  return undefined;
}
