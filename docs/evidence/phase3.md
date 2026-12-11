# Phase 3 gate: online alpha

The PRD's gate is **"fair at 120 ms ping, under 1 desync per 100 points"**. Everything here
runs against the real match server: locally under `wrangler dev`, and in production at
https://tinyslam-server.flockfield-server.workers.dev (Cloudflare Workers with Durable
Objects, one per room). Raw output is in `raw/`.

## What counts as a desync

Every 50 ms the server sends a batch of settled inputs and its state hash. Each client
steps its own copy of the sim with those inputs and compares hashes, so a desync is any
batch where a client's match state (ball, players, score, calls, everything the hash
covers) differs from the server's by a single bit. Separately, every hit message
(position, velocity, spin, seed) is checked against the hit the client's own settled sim
produced.

## Results

| Run | Where | Round trip | Points | Hash checks | Desyncs | Hit checks | Hit mismatches |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| Unit test, 2 clients, simulated time (`tests/net.test.ts`) | in-process | 120 ms ± 40 | 300+ | every batch | 0 | every hit | 0 |
| 10 rooms of Node bots (`raw/phase3-bots-local.jsonl`) | local `wrangler dev` | 120 ms ± 40 injected | 420 | 130,560 | **0** | 3,662 | 0 |
| 12 rooms of Node bots (`raw/phase3-bots-prod-120.jsonl`) | production | about 120 ms (90 ± 30 injected plus the real path; measured p50 99–237 ms per room) | 511 | 156,580 | **0** | 4,632 | 0 |
| 10 rooms of Node bots, stress (`raw/phase3-bots-prod.jsonl`) | production | about 230 ms (120 ± 40 injected plus the real path) | 289 | 85,278 | **0** | 2,492 | 0 |
| 4 rooms, Firefox 159 seat v Node seat (`raw/phase3-firefox-prod-120.jsonl`) | production | about 130 ms (p50), 210 ms (p95) | 184 | 50,636 | **0** | 1,490 | 0 |
| 4 rooms, WebKit 27.2 seat v Node seat (`raw/phase3-webkit-prod-120.jsonl`) | production | about 135 ms (p50), 230 ms (p95) | 193 | 61,520 | **0** | 1,876 | 0 |
| 4 rooms, WebKit, congested link (`raw/phase3-webkit-prod-120-congested.jsonl`) | production | about 185 ms (p50), 760 ms (p95) | 155 | 49,208 | **0** | 1,300 | 0 |
| 4 rooms each, Firefox and WebKit, stress (`raw/phase3-{firefox,webkit}-prod.jsonl`) | production | about 230 ms | 137 + 120 | 78,532 | **0** | 2,346 | 0 |

**Desyncs per 100 points: 0** in every run, across **1,589 production points**, and the
final state hash of every browser seat equals its Node opponent's. The gate is under 1.

## Fair: timing is judged against what each player saw

The server settles a tick once both players' inputs for it have arrived, or once it is
150 ms old. So a release that reaches the server within 150 ms is applied at the tick the
player pressed it, against the ball they saw. Every machine shows the same ball at the
same tick, because a hit's flight is deterministic from its message.

To check this end to end, each bot records the grade (Perfect, Good, Early, Late) and the
ms offset its own prediction gave every one of its hits, and compares them with the grade
the server settled. It also records every tick where the server applied something other
than what it sent, which only happens when an input arrives after its window.

| Run | Own hits | Graded differently | ...with every input in the 3 s before contact applied as sent |
| --- | ---: | ---: | ---: |
| Unit test, 120 ms (`tests/net.test.ts`) | all | 0 | 0 |
| Unit test, one player at 20 ms and one at 200 ms round trip | all | 0 | 0 |
| Firefox v Node, production, about 120 ms | 544 | 66 | **0** |
| WebKit v Node, production, about 120 ms | 734 | 137 | **0** |
| WebKit v Node, production, congested | 468 | 197 | **0** |

**Not one hit was graded differently when its inputs arrived in time.** Every difference
followed an input that reached the server more than 150 ms after it was pressed. The PRD
asks for that to count against the late player: the input moves to the first unsettled
tick, so a late release is judged late.

### How often inputs arrive late on a real link

"Arrived late" below means 150 ms or more after the player pressed it; "moved" adds the
inputs queued behind a late one, which move with it.

| Run | Inputs | Arrived late | Moved |
| --- | ---: | ---: | ---: |
| 10 rooms, local `wrangler dev`, 120 ms injected | 387,961 | 0.3% | 0.3% |
| 1 room, production, about 120 ms: two runs 10 minutes apart (the second is `raw/phase3-bots-prod-120-1room.jsonl`; the first was read from the console) | 33,244 and 24,399 | 2.9% and 5.9% | 7.1% and 10.4% |
| 12 rooms, production, about 120 ms | 464,922 | 12.8% | 18.0% |
| 10 rooms, production, about 230 ms | 253,245 | 14.0% | 25.3% |

The jump from one room to twelve is mostly this Mac: 24 bots predicting on one Node thread
send late when the thread falls behind. The rest is the network. A plain ping from this
Mac to Cloudflare (1.1.1.1) measured p50 29 ms, p95 106 ms, max 134 ms (stddev 31), so
with 90 ms injected on top, a spike past 150 ms one way is common. One late input also
moves the inputs queued behind it, which is why "moved" runs about twice "arrived late".

What this means for players: on a steady connection every release is judged at the tick
it was pressed. A swing made during a latency spike of 100 ms or more is judged late, as
the PRD intends. Real players on their own connections will show how often that happens.
If it's often, the next step is a "connection unstable" note in the match, not a wider
rewind, since a wider rewind lets a laggy player take back shots.

## The 150 ms rewind

- `tests/net.test.ts` "judges each player on what they saw when the links differ (10 ms vs
  100 ms one way)": no late inputs, no grade mismatches.
- "counts inputs older than the 150 ms rewind against the late player, and stays in sync":
  one player at 220 ms one way; late inputs counted, 0 desyncs.

## Same answer in every engine

`scripts/engines.ts` records three input logs in Node and replays each in Node, a Worker
(local `wrangler dev`), Chrome, Firefox and WebKit, comparing a hash every 10 s of sim time
and at the end (`raw/engines.json`):

| Log | Ticks | Node | Worker | Chrome 159 | Firefox 159 | WebKit 27.2 |
| --- | ---: | --- | --- | --- | --- | --- |
| Golden: ranked match, grass, rain | 14,400 | cddcfd1c | cddcfd1c | cddcfd1c | cddcfd1c | cddcfd1c |
| Clay full set, left-handed L5 v L3 | 33,876 | 4b61778e | 4b61778e | 4b61778e | 4b61778e | 4b61778e |
| Rally practice, brisk partner | 10,800 | 66acea03 | 66acea03 | 66acea03 | 66acea03 | 66acea03 |

All 98 intermediate hashes agree too.

## Refusals (production smoke)

| Request | Answer |
| --- | --- |
| `GET /version`, `GET /health` | 200 (`/version` serves the deployed commit) |
| `POST /api/rooms` with the production origin | 200 |
| `POST /api/rooms` with no origin, or another site's | 403 |
| `POST /api/score`, `/api/ratings`, `/api/matches`, `/api/admin/*` | 403 |
| `GET /room/<id>/ws` without a WebSocket upgrade | 426 (404 for a room that doesn't exist) |
| Unknown path | 404 |
| Malformed input frames (bad bits, out-of-range release offset, far-future ticks) | dropped and counted as rejected on `/health` (`tests/net.test.ts`) |
| A text frame during a match | dropped and counted as rejected |

The client protocol has only inputs and pings, so a client can't send a score, a line call
or a rating.

## The online screens, end to end

`scripts/e2e-ui.ts` drives two real Chrome tabs against production
(https://tinyslam.vercel.app with the live match server): make a private link, open it in
the second tab, play, the second player leaves, the first wins by forfeit after 30 s and
sees the post-match screen; then both join the casual queue, accept, and land in the same
room. It passed at af76188, with the rail showing a 28 ms ping to the court, and again at
91cd87d after Phase 4 shipped (17 ms ping; log in `raw/phase3-e2e-ui-prod.txt`).

## What only real players can show

Whether 100 ms of opponent delay feels smooth, whether late-input bursts on a spiky
connection feel fair or need a warning, and how the queue feels when real people are in it.
