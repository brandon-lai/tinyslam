// Headless bots against a real Tinyslam server, with injected latency and jitter.
//   npx tsx scripts/net-bot.ts <server-url> [rooms=1] [format=short] [oneWayMs=60] [jitterMs=20]
// Creates private rooms, puts two HUMAN-profile bots in each, plays to the end and prints
// points, desyncs (state hash mismatches) and fast-hit mismatches per room.
import { NetClient } from "../net/client";
import { cpuInput, HUMAN, newCpu } from "../sim/cpu";
import type { SimEvent } from "../sim/match";

const [base = "http://127.0.0.1:8790", roomsArg = "1", format = "short", owArg = "60", jitArg = "20"] = process.argv.slice(2);
const ORIGIN = process.env.ORIGIN ?? "http://localhost:5240";
const oneWay = Number(owArg);
const jitter = Number(jitArg);

function token(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// An ordered link: each message waits oneWay ± jitter, never overtaking the previous one.
// An ordered link (WebSockets never reorder): a FIFO drained by one timer, so jitter only
// ever delays a message, never lets a later one overtake it.
function link() {
  let last = 0;
  const q: { at: number; fn: () => void }[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  const pump = () => {
    timer = null;
    const now = performance.now();
    while (q.length && q[0].at <= now + 0.5) q.shift()!.fn();
    if (q.length) timer = setTimeout(pump, Math.max(0, q[0].at - performance.now()));
  };
  return (fn: () => void) => {
    const at = Math.max(last, performance.now() + oneWay + (Math.random() * 2 - 1) * jitter);
    last = at;
    q.push({ at, fn });
    if (!timer) timer = setTimeout(pump, Math.max(0, at - performance.now()));
  };
}

interface Result {
  late: number[];
  ageHist: number[][];
  room: string;
  points: number;
  desyncs: number;
  hashChecks: number;
  hitChecks: number;
  hitMismatches: number;
  winner: number;
  reason: string;
  ms: number;
  rtt: number[];
}

async function playRoom(i: number): Promise<Result> {
  const r = await fetch(`${base}/api/rooms`, { method: "POST", headers: { Origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify({ format, surface: ["hard", "clay", "grass"][i % 3] }) });
  if (!r.ok) throw new Error(`create room: ${r.status} ${await r.text()}`);
  const { id } = (await r.json()) as { id: string };
  const t0 = performance.now();
  if (process.env.DIAG) console.log(`room ${id}`);
  let points = 0;
  let end: { winner: number; reason: string } | null = null;
  return await new Promise<Result>((resolve, reject) => {
    const clients: NetClient[] = [];
    const timers: ReturnType<typeof setInterval>[] = [];
    let done = 0;
    for (let seat = 0; seat < 2; seat++) {
      const up = link();
      const down = link();
      const wsUrl = `${base.replace(/^http/, "ws")}/room/${id}/ws?token=${token()}&name=Bot${seat}&archetype=baseliner`;
      const ws = new WebSocket(wsUrl, { headers: { Origin: ORIGIN } } as unknown as string[]);
      ws.binaryType = "arraybuffer";
      const cpu = newCpu(HUMAN, 100 + i * 2 + seat);
      const c = new NetClient((d) => up(() => ws.readyState === 1 && ws.send(d)), {
        onSettled(e: SimEvent) {
          if (e.t === "point" && c === clients[0]) points++;
        },
        onText(m) {
          if (m.t === "end") {
            end = { winner: m.winner, reason: m.reason };
            if (++done === 2) finish();
          }
          if (m.t === "error") reject(new Error(m.message));
        },
      });
      clients.push(c);
      ws.onmessage = (ev) => down(() => c.onMessage(ev.data as ArrayBuffer | string, performance.now()));
      ws.onerror = () => reject(new Error(`socket error room ${id}`));
      if (process.env.DIAG)
        timers.push(
          setInterval(async () => {
            const h = await (await fetch(`${base}/health?room=${id}`)).json();
            console.log(`seat ${c.seat} rtt ${Math.round(c.stats.rttMs)} off ${Math.round(c.offset)} local-conf ${c.localTick - (c.conf?.tick ?? 0)} age ${JSON.stringify(h.core?.seats?.[c.seat]?.age)} late ${h.core?.seats?.[c.seat]?.late} hits ${h.core?.hits} phase ${h.core?.phase}`);
          }, 5000),
        );
      timers.push(
        setInterval(() => {
          c.tick(performance.now(), () => cpuInput(c.pred!, c.seat, cpu));
        }, 16),
      );
      void seat;
    }
    async function finish() {
      for (const t of timers) clearInterval(t);
      const s = clients.map((c) => c.stats);
      const h = (await (await fetch(`${base}/health?room=${id}`)).json().catch(() => ({}))) as { core?: { seats?: { late: number; applied: number; age: number[] }[] } };
      resolve({
        late: (h.core?.seats ?? []).map((x) => x.late),
        ageHist: (h.core?.seats ?? []).map((x) => x.age),
        room: id,
        points,
        desyncs: s[0].desyncs + s[1].desyncs,
        hashChecks: s[0].hashChecks + s[1].hashChecks,
        hitChecks: s[0].hitChecks + s[1].hitChecks,
        hitMismatches: s[0].hitMismatches + s[1].hitMismatches,
        winner: end!.winner,
        reason: end!.reason,
        ms: Math.round(performance.now() - t0),
        rtt: s.map((x) => Math.round(x.rttMs)),
      });
    }
  });
}

async function main() {
  const n = Number(roomsArg);
  const t0 = Date.now();
  const res = await Promise.all(Array.from({ length: n }, (_, i) => playRoom(i)));
  for (const r of res) console.log(JSON.stringify(r));
  const sum = (k: keyof Result) => res.reduce((a, r) => a + (r[k] as number), 0);
  console.log(
    JSON.stringify({ server: base, rooms: n, oneWay, jitter, points: sum("points"), hashChecks: sum("hashChecks"), desyncs: sum("desyncs"), hitChecks: sum("hitChecks"), hitMismatches: sum("hitMismatches"), late: res.reduce((a, r) => a + r.late.reduce((x, y) => x + y, 0), 0), desyncsPer100Points: (100 * sum("desyncs")) / Math.max(1, sum("points")), wallS: Math.round((Date.now() - t0) / 1000) }),
  );
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
