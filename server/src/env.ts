import type { Matchmaker } from "./matchmaker";
import type { Room } from "./room";

export interface Env {
  ROOM: DurableObjectNamespace<Room>;
  MM: DurableObjectNamespace<Matchmaker>;
  DB?: D1Database;
  VERSION?: string;
  ORIGINS?: string; // comma-separated web origins allowed to call the API and open sockets
  TICKET_SECRET?: string; // signs queue tickets and keys the rate-limit hash (wrangler secret)
}
