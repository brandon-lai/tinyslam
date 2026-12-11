# Tinyslam

**Tinyslam is keyboard tennis on a tiny floating club island: you hold a shot key to wind
up and let go as the ball arrives, and the timing of that release decides the shot.**
Play the club's CPU members offline, a friend by link, a casual queue, or the ranked ladder.

Live: https://tinyslam.vercel.app · Design: [DESIGN.md](DESIGN.md) · Credits: [CREDITS.md](CREDITS.md) · Real names: [NAMES.md](NAMES.md)

Built from Brandon's PRD "Rally Island: Pixel Diorama Tennis". The MVP is the PRD's phases
1 to 4, built in its order: offline prototype, pixel diorama, online alpha, ranked beta.

## Status

| Phase | State |
| --- | --- |
| 1. Offline prototype: court, movement, hold-and-release, serving, shared sim, CPU 1–5 | Done. Tests and gate evidence below. |
| 2. Pixel diorama: low-res pipeline, palette, outlines, dither; the floating club, crowd, surfaces, time and weather | Done. Gate evidence below; Brandon approved the look at checkpoint B. |
| 3. Online alpha: match server, prediction, lag-compensated hits, private link matches, casual queue | Live. The match server runs on Cloudflare at https://tinyslam-server.flockfield-server.workers.dev. Gate evidence below. |
| 4. Ranked beta: passkey accounts, matchmaker, Glicko-2, the club ladder, profiles, match stats, anti-abuse | Live. Accounts, matches and ratings are in Cloudflare D1. Gate evidence below. |

Rally practice and the 58 player-style bots (Brandon's additions, below) are in. Out of scope, per the PRD: seasons as a
running system (the soft-reset formula is built and tested), a friends leaderboard (there's no friends system yet), cosmetics and XP, the other drills, spectating,
whole-match replays, doubles, gamepad, touch, monetisation. Two cheap exceptions are in: the
2 s close-call replay, and every finished match stores its seed and input log (a few KB) so
Phase 5 replays can rebuild it exactly.

## Run it

```bash
npm install
npm run dev -- -p 5240      # http://localhost:5240
npx vitest run              # 114 tests: rules, hitting, serving, surfaces, players, determinism, gate, drills, netcode, bots, ratings, results
```

With nothing configured the site plays fully offline against the CPU, and the online
cards say plainly that online play is unavailable. To play online locally:

```bash
(cd server && npm install && npm run dev)                  # match server on :8790
NEXT_PUBLIC_SERVER_URL=http://127.0.0.1:8790 npm run dev -- -p 5240
npx tsx scripts/net-bot.ts http://127.0.0.1:8790 10 short 60 20        # 10 bot rooms, 120 ms RTT
npx tsx scripts/e2e-browsers.ts http://127.0.0.1:8790 http://127.0.0.1:5240/settings 4 firefox
npx tsx scripts/engines.ts                                 # same hash in Node, Worker, Chrome, Firefox, WebKit
```

Ranked locally needs the D1 schema and a ticket secret:

```bash
cd server
npx wrangler d1 migrations apply tinyslam-db --local
echo "TICKET_SECRET=$(openssl rand -hex 32)" > .dev.vars     # git-ignored
cd .. && ORIGIN=http://localhost:5240 npx tsx scripts/ranked-gate.ts http://127.0.0.1:8790 forfeit
npx tsx scripts/e2e-ranked.ts http://localhost:5240 /tmp/e2e-ranked play   # two Chrome sessions with virtual passkeys
npx tsx scripts/queue-gate.ts                              # the queue-time population runs
```

Without a server URL, the Ranked screen says online play is unavailable, like the other
online modes. With a server but no D1 or secret, account routes answer 503 and sign-up says
"Accounts aren't set up on this server."; casual and private play are unaffected.

`scripts/engines.ts` needs a hash Worker first: `cd server && npx wrangler dev
../scripts/engines-worker.ts --port 8791 --ip 127.0.0.1 --name tinyslam-engines
--compatibility-date 2026-10-01`. Playwright is pinned at 1.65.0 for Firefox and WebKit;
Chrome runs through `channel: "chrome"` (the installed Google Chrome).
Deploy the server with `cd server && npm run deploy`: it refuses a dirty or unpushed tree,
stamps the commit's SHA, and checks that `/version` serves it.

## Layout

- `sim/`: the one deterministic simulation. 60 Hz fixed step, seeded random numbers
  (Mulberry32), state hash (FNV-1a). No dependencies, no DOM, runs in the browser, the
  Worker and Node. It uses only `+ − × ÷`, `Math.sqrt` (correctly rounded everywhere),
  `floor`, `abs`, `min`, `max` and `imul`, never `Math.sin`/`exp`/`pow`, whose results can
  differ between V8, SpiderMonkey and JavaScriptCore.
- `game/`: the browser side. `input.ts` (keys by `KeyboardEvent.code`, rebindable),
  `engine.ts` (the offline loop, interpolation, replay, island turn), `render.ts` (three.js
  scene and camera), `pixel.ts` (the pixel pipeline), `island.ts` (the floating club),
  `audio.ts` (Web Audio synthesis).
- `app/`, `components/`, `lib/`: the Next.js interface on shadcn/ui (Base UI).
- `data/roster.json`, `lib/roster.ts`, `sim/style.ts`: the player-style bots (below).
- `tests/`: Vitest. `scripts/browser/bot.js`: a scripted player that drives the real
  keyboard path in a browser.

## Decisions

### The name: Tinyslam

A tiny grand slam on a floating island. It answers the PRD's open question "Final name.
'Love All' is taken by the reference builds." Netcord (an arcade tennis app), Courtlet (a
padel scorer), Skylob (a NASA photo app), Rallyrock ("Rally Rock 'N Racing") and Tennisle
(a tennis quiz site) were taken. TinySLAM is a robotics algorithm, not a product.

### The PRD's open questions

| Question | Answer | Why |
| --- | --- | --- |
| Final name | Tinyslam | Above. |
| Court-aligned camera or classic diagonal by default? | Court-aligned, with you always at the near end; Classic diagonal is one switch away in settings and the rail. | Screen-relative keys (A is always left on screen) map one to one onto the court only when the court is square to the screen. In the diagonal, "up" runs at 45° to the lines, so aiming down the line needs two keys. The diagonal stays for players who want the look. |
| Hand-drawn sprites or low-poly models through the pixel shader? | Low-poly models through the pixel pass. | One model gives every camera step, the 180° changeover turn and the serve, swing and run poses without an eight-angle sprite sheet per pose; the outline and shading come from depth and normals, so players match the island. |
| Glicko-2 from day one, or Elo first? | Glicko-2 from day one (Phase 4). | The PRD's placement (10 matches with the number hidden), inactivity and soft-reset rules are all about rating uncertainty, which Elo doesn't have. |
| Doubles in v2: separate rating per mode? | Yes: a separate Glicko-2 rating per player for doubles, never mixed with singles. A team's rating for matchmaking is the mean of its two players. | Doubles skill differs from singles skill; sharing one number lets one mode's results distort the other. |
| Gamepad in v2? | Yes, in v2. | Actions are already abstract (`game/input.ts`); a Gamepad API source can feed the same per-tick sample. Analogue triggers suit hold-and-release, but release timing needs a polling-rate test first. |
| Hosting: Colyseus on Fly.io or Durable Objects? | Cloudflare Workers with Durable Objects: one object per match room, one matchmaker. | A Durable Object is a single-threaded authoritative loop with WebSockets, which is exactly a match room; the same TypeScript sim runs inside it; it runs on the free plan with SQLite storage; and D1 sits next to it. Colyseus would need a long-running VM to operate and pay for. |

### The four-key chord: power is a latch

The PRD's default controls make W + D + Shift + J the busiest chord, but its risk table
says to keep the default map within 3 keys at once. Both can't hold for a diagonal power
shot. Tinyslam keeps the 3-key limit: **tapping Shift arms the next shot as a power shot**
(the POWER tag and the lit keycap show it), so the busiest chord is direction + shot key.
Holding Shift through the swing still works for players who prefer it. Why this reading:
a four-key chord ghosts on many laptop keyboards (dropped keys mid-swing would be the worst
possible bug in a timing game), and power is a decision made before the swing, not during
it. The comment is in `sim/match.ts` `handleInput`.

### Dash: a double tap, not a sprint key

Brandon asked for a sprint, maybe on a held Space. It's not in the PRD, and a held sprint key
brings the four-key chord back (W + D + Space + J for a diagonal run into a shot), which is
exactly what the latch above avoids. So the burst comes from the keys you're already on:
**tap a direction, then press it again within 200 ms** to dash that way at 1.35× speed for
0.4 s, for 5 stamina (between a lunge's 4 and a power shot's 6). It adds no key to any chord,
follows any rebinding, and needs no change to the netcode, because the sim reads it from the
direction bits it already gets.

- The first tap must be short (150 ms or less), so letting go and re-pressing while running
  never dashes.
- No dash while winding up or swinging: the direction held then is aim, and a tap to aim
  must never spend stamina.
- Rally only, so not before the serve; one at a time; and you need 5 stamina in hand.
- The CPU uses the same double tap when a ball is a 4.5 m or longer chase it can't otherwise
  make: levels 3, 4 and 5 at 30%, 60% and 85% of those balls. Its steering used to make
  accidental short taps, so it now holds back any re-press that would complete a double tap.
- The values are ours, starting points for playtesting like the PRD's own.

### Rally practice

Brandon asked for a rally practice mode on 11 Dec, so "training drills" left the out-of-scope
list for this one mode. It's at `/practice`, next to Play in the clubhouse. There's no score.
A missed ball brings a new feed after about a second, with no menu. **R** resets the count
(rebindable), and Esc pauses.

- **Who feeds you:** Coach Moss, a partner (an invented club coach), or a ball machine. Coach
  Moss is the CPU with a cooperative profile: it reaches every ball it can, never goes for a
  winner, and sends a safe ball to the side and depth you picked, at Gentle, Steady or Brisk
  pace. The ball machine is the PRD's Timing trainer: it stands still at the far baseline and
  feeds on a fixed rhythm.
- **Focus:** any shot, or one of topspin, slice, lob, drop, volleys (the feeds come to you at
  the net), or serves (alternating boxes; every serve in counts, and a fault ends the run).
- **HUD:** the LED board shows your rally and your best for this setup, saved in localStorage.
  The rail shows the grade split and a tally of shot types. Stamina doesn't drain unless you
  switch "Tire as in a match" on.
- **Counting:** with the partner, every shot that lands in counts, yours and Coach Moss's. With
  the machine, it's your in-returns in a row.
- **Gate:** at Steady, a scripted player with our human timing noise rallies a median of
  **23** (176 rallies over 30 seeds; Gentle 23, Brisk 20). Coach Moss returned **3352 of 3352**
  reachable balls. Real-key play on the GPU at 1920×1080 had no console errors and a p95 frame
  time of 16.7 ms, with both the partner and the machine.
- **A rally player's habit:** the scripted player winds up for only 60–180 ms and mixes topspin
  and slice. At a full charge, a Good-timed topspin floats long often enough to cap the median
  near 15, and holding back is what a player grooving a rally does anyway.
- **Not built:** the PRD's other two drills (serve targets, aim ladder).
- Cmd and Ctrl chords now pass through to the browser in every mode, so Cmd+R and Ctrl+W are
  never read as game keys.

### Player-style bots

Brandon asked on 11 Dec for CPU opponents that play like real players: 20 legends, and the
ATP and WTA top 20 of 7 Dec 2026. Alcaraz and Djokovic are in both lists and keep one bot
each, so there are 58. Pick one at `/bots` (a filter, three groups, a level 1–5 picker), or
replay the last one from the clubhouse. The gate is in
[docs/evidence/bots.md](docs/evidence/bots.md); the player-to-source map is
[docs/players.md](docs/players.md).

- **A bot is a style on top of a CPU level.** The level (1–5) sets how well it times, reads
  and places the ball, exactly as for the club's CPU. The style (`sim/style.ts`) sets what it
  chooses: serve mix and placement, shot mix, return stance, recovery depth, net share,
  patience, risk, defence, dash, and 2–4 signature habits. Tendencies come from the Match
  Charting Project's counts on Tennis Abstract.
- **Balance is per-level execution noise, not stats.** Before balancing, level-4 win rates
  ran from 19% to 78%, because in CPU play accuracy beats pace. The stat budget and the
  sim's pace and scatter rules are shared with people and were signed off in Phase 1, so I
  left them alone. Each bot instead carries one noise multiplier per level, fitted by round
  robin (`scripts/bots-balance.ts`). Result: no bot wins more than 61% of its matches against
  the field at any level. The fit never touches a style choice.
- **CPU changes** (bots only; the club CPU and the golden hash are unchanged): earlier
  direction changes for redirectors, patience timing the flat ball, earlier inside-out
  forehands, approach habits tied to net share, retriever dashes, and the "wide" serve
  favouring each hand's natural slice court. Each is listed with its reason in the evidence.
- **Names:** Brandon chose real names (11 Dec). Only the name is real. Every bot has an
  invented `fallbackName`; `useFallbackNames` in `data/roster.json` switches all of them, and
  `useFallback` switches one, so a takedown request is a data change. The gallery and the
  clubhouse footer carry the line "Play styles inspired by public match data. Not affiliated
  with or endorsed by any player, the ATP or the WTA." Every name is in [NAMES.md](NAMES.md).
- **Portraits** are original 40×48 pixel figures (`game/portrait.ts`), rendered through the
  game's own pixel pipeline and palette and baked to `public/bots/<id>.png` by
  `scripts/portraits.ts` (needs `npm run dev`). They share only handedness and hair colour
  with the player: no faces, outfits or logos. Each stands on its favourite surface.
- **Accents from the palette:** each bot's cap and wristband colour is one of the game's 32
  palette colours. The research's blues and purples all snapped to the same slate in the
  pixel pass, and two greens sat too close to your own shirt, so I picked 12 palette colours
  that stay apart from yours and from each other.
- **In the match:** the LED board shows the surname, the rail shows an Opponent panel (level,
  ranking, style line, habits) in place of the club ladder, and the ready card names them.
- **Not in ranked.** Bots play only offline matches against you; ranked is people only.

### Online play

The PRD's Netcode section, as built (`net/`, `server/`):

| Decision | Why |
| --- | --- |
| The server settles tick *t* once both players' inputs up to *t* have arrived, or once *t* is 150 ms old, and never rolls back | A release that reaches the server within 150 ms is judged at the tick the player pressed it, against the ball they saw: the ball's flight is deterministic, so every machine shows the same ball at the same tick. That is the PRD's lag-compensated hit with a 150 ms rewind. Because nothing is ever rolled back, every hit, line call and score the server sends is final. |
| A later input moves to the first unsettled tick and counts against the late player | The PRD's rule. A direction-only change folds into the queued input instead of stacking up. |
| Inputs go up every tick at 60 Hz (8 bytes each, under 0.5 KB/s), so the server knows when a tick is complete. Settled inputs come down at 20 Hz in batches of three ticks, each with the server's state hash. Hits come down at once, with position, velocity, spin and the random seed | The client steps the same sim with the settled inputs, so its copy of the match is bit-identical to the server's, and every batch's hash checks that. Both clients run each hit's whole flight locally from the hit message. That needs every engine to compute the same thing, which `scripts/engines.ts` checks. |
| Your own movement and swing are predicted, and drawn the frame you press. The opponent is drawn from the settled state, about 100 ms behind | The PRD's "opponent shown about 100 ms behind": half the round trip plus up to 50 ms of batching. |
| The client never sends a score, a line call or a rating | The protocol has only inputs and pings. `/api/score`, `/api/ratings`, `/api/matches` and `/api/admin/*` answer 403. |
| Room creation and sockets are accepted only from tinyslam.vercel.app, its preview deployments (`tinyslam-*-brandon-lais-projects.vercel.app`) and `localhost:5240`; other origins get 403 | So another site can't open rooms on this server. The preview rule is a pattern, so a branch deploy can play online without a config change. |
| A dropped player pauses the match clock; after 30 s away they forfeit | The PRD's reconnect rule. Nobody loses points to a dropped connection while it's paused. |
| The matchmaker queue is a table in one Durable Object's SQLite storage, not Redis | **A change from the PRD's architecture figure.** One Matchmaker object is single-threaded, so pairing needs no locks. It runs on Cloudflare's free plan, and it removes a second service to host. The rules are pure functions in `net/matchmaker.ts`, shared by the Durable Object and the population simulation. |
| A pair matches when their rating gap fits the band of whichever of the two has waited longer | The PRD gives one widening band per search but not how two searches meet. The longer wait keeps the queue moving, without letting a newcomer pull in a far-off match the moment they arrive. |
| "Your ping to the court" on the match-found screen is your own round trip to the match room | That's the lag you'll actually play with. A cross-region match adds a plain warning. |
| Every finished match keeps its seed and input log, in the room's storage and in D1 (`matches.log`) | A few KB per match, so Phase 5 replays can rebuild it exactly (`sim/log.ts`). Casual and private matches are stored too, without account ids. |
| The test bots' injected latency is an ordered queue | WebSockets never reorder messages. An early version gave each message its own timer, and Node's whole-millisecond timers let two close messages swap, which showed up as false desyncs. |

### Ranked (Phase 4)

| Decision | Why |
| --- | --- |
| **Accounts are passkeys** (WebAuthn, through simplewebauthn) | Ranked needs a signed-in account, and passkeys need no third-party account, paid service or email provider: no password to leak, no email to verify, no OAuth app to register. The server stores only the public key. A passkey synced by a password manager signs in on another device. The cost: a browser without passkeys can't play ranked (casual and private still work), and a lost passkey means a new account, since there's no email to recover with. |
| Sessions are 30-day bearer tokens in `localStorage`, stored on the server only as SHA-256 | The API is on another site (workers.dev), so a cookie would be a third-party cookie that Safari and Firefox block. |
| Joining the ranked queue takes a 60-second signed ticket, not the session | WebSocket URLs end up in logs; a ticket that expires in a minute is harmless there. |
| Sign-up is limited to 6 accounts an hour and sign-in to 30 attempts an hour per address (an HMAC of the IP and the day with a server secret, never the IP itself) | Cheap brakes on smurf farms and passkey-guessing, with no raw IP stored. |
| **Cloudflare D1 instead of the PRD's Postgres** | **A change from the PRD's architecture.** Both free Supabase projects on the account are live products, so a hosted Postgres wasn't available. D1 sits next to the Worker, needs no connection pool, and is free at this size. The SQL in `server/migrations/0001_init.sql` sticks to types and statements Postgres also accepts (`TEXT`, `INTEGER`, `BIGINT`, `DOUBLE PRECISION`, `ON CONFLICT`, `RETURNING`), so moving later is a dump and a connection string. |
| The rating update is one D1 batch at match end, run only by the match room | D1 runs a batch as one transaction. It writes the match row, both accounts and both history rows together. A unique index on (account, ranked match number) means a replayed result or two results racing for one account can't both commit; the loser retries from the fresh rating. Tested against a real local D1 (`tests/results.test.ts`). No route accepts a rating, score or result from a client. |
| Glicko-2 with τ = 0.5, each match its own rating period, and an RD floor of 50 | Glickman's method as published. One period per match is how online games run it, so the number moves after every match. The RD floor keeps a settled player's even-match swing near 7 points, like Elo with K = 16, the PRD's settled rate. Without the floor, RD sinks toward 30 and ratings freeze. |
| After 14 days without ranked, each idle day adds one empty rating period when you return, and you leave the leaderboard until you play | The PRD's "certainty drops", using Glickman's rule for a period with no games. |
| Placement hides the number everywhere, not only on your own screen | The PRD's "Placement 3/10". The match-found card says "in placement", the rail and the post-match card say "Placement n/10", and the profile chart starts at match 10, so nothing reveals the hidden number. |
| Ranked is the PRD's format on a random surface; time and weather are scenery | Rain changes the bounce only in casual (PRD). The surface is random so ratings reflect all-court play, and the profile shows W–L by surface. |
| Repeat quitters: the first quit in 24 hours is free; then 1, 2, 4, 8… minutes out of the ranked queue | Connections drop, so one is forgiven. A forfeit is still a full loss every time (PRD). |
| Sanity flags: releases under 100 ms after the opponent's shot on 90% of 12+ shots, or Perfect on 85% of 30+ shots | The PRD's "releases faster than human reaction time on every shot". A flag is stored with the match for review; it doesn't block anyone automatically, because a false positive would punish a good player. |
| Leaderboards: everyone, your region (your continent, as the matchmaker uses) and this week's movers. No friends board | The PRD lists a friends board, but Tinyslam has no friends system in v1. That's a Phase 5 item. |
| Tiers: Ball Kid, Club, County, Satellite, Challenger, Tour, Centre Court | The PRD's table. |

### Tuning: changes from the PRD's starting values

The PRD calls its numbers "starting values for playtesting". The table values (timing
windows, stamina costs, surface speeds, serve bands) are unchanged; these are the values
the PRD leaves open or that measurement moved:

| Value | Now | Why |
| --- | --- | --- |
| Scatter at full pace (`SCATTER_M`) | 0.56 m per unit | At the first guess, Good-timed rallies sprayed long; Perfect has to visibly land where aimed. |
| Launch-angle scatter | 1.1 | Same reason, vertical. |
| Shot pace | raised for every shot type (now topspin 22–30 m/s and flat 26–36, from no charge to full) | Rallies felt floaty at the first values; these keep a baseline exchange near 1 s per shot. |
| Dead ball / umpire call | 0.3 s / 0.45 s (first 0.4 / 0.5) | Long enough to read the call, short enough that ranked lands in 8–12 min. Trimmed after the faster base run lengthened rallies. |
| Changeover / set break | 1.8 s / 2.4 s (first 2.4 / 3.0) | The 1.5 s island turn still finishes; trimmed with the dead ball. |
| CPU's wait before serving | 0.15–0.35 s (first 0.25–0.65) | Same trim. |
| Shot solving | adds topspin (up to 1.8) before cutting pace to keep a ball in | Otherwise a hard deep shot became a slow loop; topspin is what a real player does. |
| Net clearance margin | 0.45 m | Fewer cheap net errors on Good timing. |
| CPU | steering hysteresis; levels 4–5 aim nearer the lines and use power more; level 4 reacts faster (160 ms) with steadier timing | Without them the ladder didn't climb cleanly: L5 didn't beat L4 often enough. |
| CPU serves, levels 1–2 | Pip and Wren serve kick only, at your body, released early on purpose (175 / 95 ms) so the sim's own early-release pace loss slows them: Pip tops out near 90 km/h, Wren near 106, with no aces in the test | Brandon's playtest (checkpoint A): the two easy levels served aces, so a beginner never got to rally. |
| Body serves | a serve aimed at no side now allows for its own kick or slice curl, landing at the receiver | Kick and slice curled the ball about 1.5 m off the body, so "at the body" became an ace down the T. |
| Base run speed (`RUN_SPEED`) | every archetype ×1.1: big server 4.84 m/s, baseliner 5.28, serve and volley 5.50, counterpuncher 6.60 | Brandon, after trying the dash: the base run should be faster. The archetype spread is kept, and the dash still multiplies on top (1.35×). |
| Dash (not in the PRD) | double tap: first tap ≤ 150 ms, second press within 200 ms; 1.35× for 0.4 s; 5 stamina | Brandon asked for a sprint; see "Dash" above for why it isn't a held key. |
| Close calls | the point holds 2 s (`REPLAY_S`) for the pixel replay | The replay is in the match rules, so the sim waits for it, and every client agrees on the timing. |

**Match length conflict.** The PRD estimates ranked 8–12 min, short set 4–6, full set
12–18. Tuned for ranked (the format the PRD's goals name), the simulated medians are
ranked 12.5, short 5.9, full set 9.6 minutes (63 matches each). Stretching full sets to 12+
would push ranked well past 12. Ranked wins; the full-set estimate is the one that gives.
Ranked sits at the top of its estimate. The gate once read 10.9 from 21 matches, but single
matches run 5 to 27 min, and 63 matches put the median at 12.0 before the dash and 12.3
with it. The dash leaves points the same length (7.4 s of rally and 4.8 shots a point either
way); the seeded matches just fall differently. The 10% faster base run then did lengthen
points: 5.2 shots a point instead of 4.4, and 10.1 s a point instead of 9.0, which puts ranked
at 12.5 and short sets at 5.9. So the time between points was trimmed to its floor: from
a point's end to the next serve being struck now takes about 1.7 s (it was 2.0), and a
changeover 1.8 s (it was 2.4; the island's turn takes 1.5). That leaves the medians at ranked
**11.95**, short set **5.5** and full set **9.2** minutes. The coordinator asked for about 11.5,
but with rallies at 7.3 s a point, reaching it would need under 1.2 s between points, below
the 1.6 s floor that keeps the call readable. The floor won. The test allows 12.5 for ranked
(a bound of 12 against a median of 11.95 would fail on any seed shift) and 6 for short sets.
Real players take longer to serve than the CPU's 0.15–0.35 s, so expect real ranked matches
to run a little longer than this.

**Rain.** It changes the bounce in every unranked mode (practice, private, casual); ranked
is always dry. The PRD says "casual only"; practice and private share casual's rules here
because they are also unrated.

### The pixel diorama

| Decision | Why |
| --- | --- |
| Render at 1/3 resolution (pixel size 3, a slider from 2 to 6) and upscale nearest-neighbour; the art pixel scales with the framing | The PRD's pipeline. At 1080p this gives a 640×360 art canvas, close to the reference's pixel density. A fixed 3 screen px shrank players to 12 art px at 1440×900, so the pixel size is now "size at 1080p": each screen picks the whole number of device pixels per art pixel that keeps players near 16 art px (and shrinks the island a few percent rather than pass 18). |
| A fixed 32-colour palette, fitted to the scene by weighted k-means in OKLab, matched in OKLab | Nearest-colour in OKLab keeps hue under shading (RGB matching turned shadowed clay brown and dusk courts grey). The palette is fitted to unquantised frames across seven conditions, with six anchors held fixed (ball, line paint, lamp, skin, two near-blacks); a hand palette snapped the hard court into olive and teal speckle and the cream walls to peach. Mean OKLab error fell from 0.029 to 0.022. A fixed palette is what makes a frame read as pixel art; the gate counts it. |
| 1 px outlines from depth and normal edges: depth steps (silhouettes) darken hard, normal creases lightly | Silhouettes plus creases (roof ridges, steps) without outlining every texture edge. Court lines and the ball are left unoutlined so they stay crisp. |
| Optional 4×4 Bayer dither, off by default | It reads as noise on a moving court at pixel size 3; on, it gives gradients in the sky-lit rock. |
| Players 14–18 px read as art pixels: 17.5 at 1080p in both views, 14.2 to 17.9 from 1024×700 to 2560×1440 | The PRD's number only means something at the art resolution. The close view zooms up to 1.6×. |
| Orthographic camera, frustum snapped to the art grid, rotation only in steps; Court view pitched at 42°, Classic at 30° | No shimmer while the camera moves (the PRD's risk table). At 30° the court view foreshortened the 23.8 m court to about its own width, so it read as a square (Brandon: "check the proportions"); 42° gives it back its length, about 1.45:1 on screen. Classic stays at 30°, where diagonal ground lines step cleanly 2:1. |
| Night is one stepped light pool over the court, with warm lamps, lit windows and a lit stand, and near-black green beyond | Four corner floods made banded rings and a dark band across the net once quantised; one pool with a stepped cookie falls off in clean palette steps, as in the reference. |
| Chain-link is an alpha-tested diamond texture, near-black, with a 1 m dark windscreen at its base | You see the court through it from every camera step, and it quantises cleanly (no blending). The windscreen replaced a hedge when Brandon moved the look toward the second reference build. |
| Muted olive island, voxel tiered trees and box shrubs, a cream clubhouse with a brick gable roof, a plank deck with cream umbrellas, mowing stripes on grass | After checkpoint B, Brandon sent two close captures of the second "Love All" build and asked for a look closer to them: muted olive and slate, blocky trees, a club terrace. Trees stand only behind the stand and along the island's edges, so nothing comes between the camera and the court. |
| Dusk keeps a high, warm sun | A low sun threw the stand's shadow across half the court. |
| A dead ball past the fence isn't drawn | The sim rolls the ball out until the point ends; drawn, it floated over the island's face. |

## Phase 1 gate

The PRD's gate is "8 of 10 playtesters ask for another match". That needs people; this is
what can be measured (all from `tests/gate.test.ts` unless noted):

- **Perfect rate:** a scripted player with human-like release noise (SD 60 ms, 240 ms
  reaction) lands Perfect on **29.1%** of 447 hits (PRD target 20–40%). In a real browser through
  the real keyboard path, the same noise lands **27%** (8 of 30, `docs/evidence/phase1-browser.json`).
- **Input to swing start:** in the browser on a real GPU, the swing pose is drawn on the
  next frame after the keyup in **28 of 29** swings (one took two frames); the swing animation
  starts locally on keyup, before the sim confirms it.
- **Match lengths** (median over 63 seeded simulated matches): ranked **11.95 min** (8–12,
  see "Match length" above), short set **5.5** (4–6), full set **9.2** (12–18).
- **CPU ladder:** every level 1–5 plays full matches, and each beats the one below over 24
  seeded matches: L2 v L1 23/24, L3 v L2 24/24, L4 v L3 22/24, L5 v L4 22/24.
- **Returnable easy serves:** levels 1 and 2 serve no faster than 95 and 112 km/h, always
  within 2 m of the receiver (`scripts/serves.ts` measures a scripted rookie returning them:
  Pip averages 81 km/h, Wren 98, and the rookie's only missed return came from drifting
  while holding an aim key during the wind-up).

What only real players can show: whether hold-and-release is fun, whether the 30 ms Perfect
window feels fair or stingy, and whether the latch reads naturally.

## Phase 2 gate

The PRD's gate is "a still frame reads as pixel art at 1080p". Full numbers and frames in
[docs/evidence/phase2.md](docs/evidence/phase2.md):

- **Colours:** in 1080p frames of day, night, rain, dusk on clay and night on grass, every
  pixel is one of the 32 palette colours or the page cream (27 to 30 palette colours used,
  0 off-palette pixels).
- **Player height:** 17.5 art pixels at 1080p in both views; 14.2 to 17.9 at every screen
  size measured (PRD 14–18).
- **No shimmer:** 12 sub-pixel camera pans each equal the still frame moved by whole art
  pixels (100% of 6,000 sampled pixels per pan).
- **Checkpoint B:** Brandon compared side-by-sides with the target reference; round 2 was a
  go, and its six polish items are in.

What only real eyes can judge: whether the island reads as one place at a glance, and
whether the ball stays easy to follow at speed on every surface.

## Phase 3 gate

The PRD's gate is "fair at 120 ms ping, under 1 desync per 100 points". Full numbers in
[docs/evidence/phase3.md](docs/evidence/phase3.md):

- **Desyncs:** 0 in every run. That covers 420 points locally and 1,589 against the
  production server. Production ran Node bots in 12 rooms at about 120 ms and in 10 rooms
  at about 230 ms, plus a Firefox 159 and a WebKit 27.2 seat each playing a Node seat. A
  desync is any 50 ms batch where a client's state hash differs from the server's.
- **Fair:** each bot compares the grade its own prediction gave every one of its hits with
  the grade the server settled. Of 1,278 own hits from the Firefox and WebKit runs at
  about 120 ms, **none** was graded differently when the player's inputs had reached the
  server within the 150 ms window. Every difference followed an input that arrived later,
  which the PRD counts against the late player.
- **Same answer in every engine:** three input logs replay to the same hash every 10 s,
  and at the end, in Node, a Worker, Chrome, Firefox and WebKit (`scripts/engines.ts`).
- **Refusals:** score, rating, match-result and admin routes answer 403; other origins
  can't open rooms. The protocol has no message for a score, a call or a rating.

What only real players can show: whether the opponent's 100 ms delay feels smooth, and how
often a real connection's latency spikes turn a swing late. On this Mac's link (ping p95
106 ms to Cloudflare) with 90 ms injected on top, 3 to 6% of one room's inputs reached the
server more than 150 ms after they were pressed.

## Phase 4 gate

The PRD's gate is "median queue under 60 s at peak". Real peak can't be measured before
launch, so a synthetic population queues against the matchmaker's own pairing functions.
Full numbers in [docs/evidence/phase4.md](docs/evidence/phase4.md):

- **Queue:** 200 players at peak wait a median of **7 s**, 100 players 10 s, and 40
  players 21 s (five seeds each). No pair is matched outside the rating band, and no pair
  meets more than twice an hour.
- **Ratings:** Glicko-2 matches the worked example in Glickman's paper. Placement, the
  14-day rule, the soft reset, the tiers, the band, the region rule, the decline timeout
  and quit cooldowns each have a test.
- **One transaction, server only:** the result, both ratings and both history rows are
  written in one D1 batch, tested against a real local D1 for a replay, a race and a
  rollback. No route accepts a score, a call, a result or a rating.
- **End to end:** two passkey accounts play a whole ranked match through the real match
  room, with 0 desyncs, and both see the same rating change. In production, two browser
  sessions signed up, queued and played a full ranked match (decided 10–4 in the match
  tiebreak); production D1 holds the update, 1200 → 1362.3 and 1200 → 1037.7. A second
  production pair, seeded past placement in D1, played a full match, and both post-match
  screens show the number move: 1200 → 1362 (+162) and 1200 → 1038 (−162).

What only real players can show: the real peak size and rating spread, and whether a
passkey sign-up feels as quick as it measures.
