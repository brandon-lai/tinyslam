// A throwaway Worker for scripts/engines.ts: POST an input log, get its replay hashes.
// Run under `wrangler dev` only; it is never deployed.
import { replayHashes } from "./engines-replay";

export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== "POST") return new Response("POST an input log", { status: 405 });
    return Response.json(replayHashes(await req.json()));
  },
};
