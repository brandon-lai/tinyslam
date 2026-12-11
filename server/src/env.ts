import type { Matchmaker } from "./matchmaker";
import type { Room } from "./room";

export interface Env {
  ROOM: DurableObjectNamespace<Room>;
  MM: DurableObjectNamespace<Matchmaker>;
  DB?: D1Database;
  VERSION?: string;
  ORIGINS?: string; // comma-separated web origins allowed to call the API and open sockets
  RP_ID?: string; // passkey relying party (the web app's host)
}
