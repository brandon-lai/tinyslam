# Tinyslam: build report

Built from Brandon's PRD "Rally Island: Pixel Diorama Tennis", phases 1 to 4 (the MVP),
in the PRD's order. Every decision and its reason is in the [README](../README.md).

## 1. Where it is

- **Live:** https://tinyslam.vercel.app (Vercel, deployed only by `git push` to `main`)
- **Match server:** https://tinyslam-server.flockfield-server.workers.dev (`/version`, `/health`)
- **Repo:** https://github.com/brandon-lai/tinyslam (public)
- **Production commit:** see §11; Vercel's live deployment SHA and the Worker's `/version` were
  checked against `HEAD` after the last push.

## 2. What works, and what doesn't exist

**Working, in production:**
- **Offline against the CPU.** Five club members (levels 1 to 5), three surfaces, day, dusk,
  night, rain, and the three formats: short set, best of 3, full set. Also a two-minute
  tutorial, rally practice (Coach Moss or a ball machine), and the 58 player-style bots.
- **The pixel diorama.** A low-res pipeline: 32-colour palette, depth and normal outlines,
  optional dither, pixel size 2 to 6, and Raw 3D. Court view and Classic diagonal, the 180°
  changeover turn (a cross-fade under reduced motion), the close-call 2 s pixel replay, and
  synthesised sound and umpire calls.
- **Online.**
  - Private link matches and the casual queue.
  - Lag-compensated hits through the Cloudflare match server: Durable Objects, one per room
    plus one matchmaker.
- **Ranked.**
  - Passkey accounts, the rating-band matchmaker and Glicko-2.
  - Placement (the number stays hidden for 10 matches).
  - Ladder tiers, leaderboards (all, your region, this week's movers), profiles with match
    stats, and the anti-abuse rules.
  - All in Cloudflare D1.
- **Each match's seed and input log** are stored at match end: in the room's storage and in
  D1 for online matches, and on the device for offline ones.

**Not built (out of scope per the PRD and spec):**
- **Phase 5 and v2:** seasons as a running system (the soft-reset formula is built and
  tested), cosmetics and XP, training drills beyond rally practice, spectating, whole-match
  replays, doubles, gamepad, touch controls and monetisation.
- **A friends leaderboard:** there is no friends system in v1.

**Stubbed:** nothing. Nothing in production serves demo data. The leaderboard lists only real
accounts, which today are the test accounts named in §3.

## 3. What's left for Brandon

None of these block the product; all are optional.

1. **Connect Cloudflare's GitHub app** so the Worker deploys on push, like the web client does.
   It needs your Cloudflare dashboard sign-in: Workers & Pages → tinyslam-server → Settings →
   Builds → Connect → brandon-lai/tinyslam, root directory `server`, deploy command
   `npm run deploy`. Until then, deploy by hand from a clean, pushed tree:
   `cd server && npm run deploy` (it refuses a dirty or unpushed tree and checks `/version`).
2. **Delete the test accounts from production D1.** These are the ten accounts my production
   e2e runs made, and they show on the public leaderboard: Gate 00dc A/B, Gate dc48 A/B,
   Lob/Volley e8yb, Lob/Volley rq3r and Lob/Volley pmlj. No other accounts exist yet. From the
   repo root:
   ```bash
   cd server && npx wrangler@4 d1 execute tinyslam-db --remote --command "
   DELETE FROM match_players WHERE account_id IN (SELECT id FROM accounts WHERE name IN ('Gate 00dc A','Gate 00dc B','Gate dc48 A','Gate dc48 B','Lob e8yb','Volley e8yb','Lob rq3r','Volley rq3r','Lob pmlj','Volley pmlj'));
   DELETE FROM sessions      WHERE account_id IN (SELECT id FROM accounts WHERE name IN ('Gate 00dc A','Gate 00dc B','Gate dc48 A','Gate dc48 B','Lob e8yb','Volley e8yb','Lob rq3r','Volley rq3r','Lob pmlj','Volley pmlj'));
   DELETE FROM passkeys      WHERE account_id IN (SELECT id FROM accounts WHERE name IN ('Gate 00dc A','Gate 00dc B','Gate dc48 A','Gate dc48 B','Lob e8yb','Volley e8yb','Lob rq3r','Volley rq3r','Lob pmlj','Volley pmlj'));
   DELETE FROM accounts      WHERE name IN ('Gate 00dc A','Gate 00dc B','Gate dc48 A','Gate dc48 B','Lob e8yb','Volley e8yb','Lob rq3r','Volley rq3r','Lob pmlj','Volley pmlj');
   DELETE FROM matches WHERE mode = 'ranked' AND id NOT IN (SELECT match_id FROM match_players);"
   ```
3. **Playtest** (§8), and tell me what the gates can't measure.

## 4. The PRD's open questions

| Question | Shipped answer |
| --- | --- |
| Final name | **Tinyslam.** Netcord, Courtlet, Skylob, Rallyrock and Tennisle were taken; TinySLAM is a robotics algorithm, not a product. |
| Default camera | **Court-aligned**, with you always at the near end, so screen-relative keys map one to one onto the court. Classic diagonal is one switch away. |
| Sprites or low-poly players | **Low-poly through the pixel pass.** One model serves every camera step, the changeover turn and every pose, and is outlined and shaded like the island. |
| Glicko-2 or Elo first | **Glicko-2 from day one.** Placement, inactivity and the soft reset are all about uncertainty, which Elo lacks. τ 0.5, one rating period per match, RD floor 50. |
| Doubles rating (v2) | **Separate Glicko-2 per mode.** A team's matchmaking rating is the mean of its two players. |
| Gamepad (v2) | **Yes, in v2.** Input is already abstract; release timing needs a polling-rate test first. |
| Hosting | **Cloudflare Workers + Durable Objects**: one object per room and one matchmaker. A single-threaded authoritative loop with WebSockets that runs the same TypeScript sim, on the free plan, next to D1. |

**The chord conflict.**
- **The conflict:** the PRD's default map makes W + D + Shift + J the busiest chord, but its
  risk table says to keep the map within 3 keys.
- **The reading:** Tinyslam keeps the 3-key limit. **Tapping Shift arms the next shot as a
  power shot** (the POWER tag and the lit keycap show it). Holding Shift through the swing
  still works.
- **Why:**
  - A four-key chord ghosts on many laptop keyboards, and a dropped key mid-swing is the
    worst bug a timing game can have.
  - Power is decided before the swing, not during it.
- **Where:** README "The four-key chord" and the comment in `sim/match.ts` `handleInput`.
- **The dash** keeps the same rule. Brandon's sprint request became a double tap on a
  direction, not a held key, so it adds no key to any chord.

## 5. Design

- **The direction in one line:** a pixel-art club on a floating island, on cream paper with
  ink green and a stadium LED board. The posture is restrained. The signature is
  hold-and-release timing made visible: the grade word that pops at contact and the target
  ring on the far court.
- **Lowest measured contrast:** 5.05:1, muted text (#525f4f) on moss-tint (#dbe2c8). This is
  production, every route at 1440 and 390, with 0 failing pairs (`contrast.mjs`).
- **Fresh-eyes reviewer:** see §9 for the verdict.
- **Marked slots waiting for real material:** none. Every number shown is measured or comes
  from the PRD. There are no testimonials, prices or invented metrics.

## 6. Each phase's gate

| Phase | PRD gate | What was measured | What only real players can show |
| --- | --- | --- | --- |
| 1. Offline prototype | 8 of 10 playtesters ask for another match | Scripted player with human release noise: **29.1%** Perfect (PRD 20–40%), and 27% in a real browser through the real keys. Swing drawn the next frame after keyup in **28 of 29** swings. Median match lengths: ranked **11.95 min** (8–12), short set **5.5** (4–6), full set **9.2** (PRD 12–18; it gives way to ranked, see README). CPU ladder over 24 seeded matches per pair: L2 v L1 **23/24**, L3 v L2 **24/24**, L4 v L3 **22/24**, L5 v L4 **22/24**. | Whether hold-and-release is fun; whether the 30 ms Perfect window feels fair; whether the power latch reads naturally. |
| 2. Pixel diorama | A still reads as pixel art at 1080p | **0** off-palette pixels in 1080p frames of day, night, rain, dusk on clay and night on grass (27 to 30 of the 32 colours used). Players **17.5** art px at 1080p, and **14.2 to 17.9** from 1024×700 to 2560×1440 (PRD 14–18). **No shimmer:** 12 sub-pixel pans equal the still shifted by whole art pixels (100%). Brandon approved the side-by-sides at checkpoint B. | Whether the island reads as one place at a glance; whether the ball stays easy to follow at speed. |
| 3. Online alpha | Fair at 120 ms ping, under 1 desync per 100 points | **0 desyncs** in 420 local points and 1,589 production points. That covers Node bots in 12 rooms at about 120 ms RTT with jitter and 10 rooms at about 230 ms, plus Firefox and WebKit seats through Playwright. **0** of 1,278 own hits graded differently when the input arrived within the 150 ms rewind. The same state hash in Node, a Worker, Chrome, Firefox and WebKit. | Whether 100 ms of opponent delay feels smooth, and how often real latency spikes turn a swing late (3–6% of inputs here arrived after 150 ms with 90 ms injected). |
| 4. Ranked beta | Median queue under 60 s at peak | Synthetic population through the real matchmaker functions: 200 players, median **7 s**; 100 players, 10 s; 40 players, 21 s (five seeds each). Each has a test: the band (100 +50 per 10 s, cap 400), the region rule, two meetings per pair per hour, the 2 min decline cooldown, 30 s reconnect then forfeit, placement 3/10, the 14-day rule and the soft reset. Glicko-2 matches Glickman's worked example. The one-transaction D1 update was tested against a real D1 for a replay, a race and a rollback. Production: two browser sessions with passkeys played a ranked match, and D1 holds the update **1200 → 1362.3 and 1200 → 1037.7**. A second pair seeded past placement shows the number move on both post-match screens (§11). | The real peak size and rating spread; whether passkey sign-up feels as quick as it measures. |

**Frame time on the GPU** (production, `GPU=1`, 86 W charger, battery 80%, load 3.2–5.2, three
runs each, median reported):
- 1920×1080 at DPR 1 and 1440×900 at DPR 2;
- on hard, clay and grass by day, hard at night, and clay in rain;
- p95 **16.7–16.8 ms** in every row (vsync), 60 fps throughout, no console errors.

Details: [docs/evidence/timing.md](evidence/timing.md).

## 7. Changes from the PRD

**Starting values** (the PRD calls them "starting values for playtesting"; its table values
for timing windows, stamina, surfaces and serve bands are unchanged):
- **Scatter:** 0.56 m per unit of pace, launch scatter 1.1, so Good-timed rallies stopped
  spraying long.
- **Shot pace:** raised for every shot (topspin 22–30 m/s, flat 26–36) so rallies stopped
  floating.
- **Time between points:** the dead ball, call, changeover and CPU serve wait were all
  trimmed so ranked lands in 8–12 min.
- **Shot solving:** adds topspin before cutting pace; net margin 0.45 m.
- **CPU:** steering hysteresis; levels 4 and 5 aim nearer the lines; level 4 reacts at 160 ms.
- **The easy levels** (1 and 2) serve kick at the body and slower, after checkpoint A.
- **Body serves** allow for their own curl.
- **Base run** ×1.1 for every archetype (Brandon). The dash (Brandon) is a double tap at
  1.35× for 0.4 s, for 5 stamina.
- **The full-set length conflict:** the PRD's 12–18 min can't hold with ranked inside 8–12,
  so ranked wins.

Every row and its reason is in the README's "Tuning" table.

**Architecture:**
- **Cloudflare D1 instead of Postgres.** Both free Supabase slots run live products. The SQL
  stays portable to Postgres.
- **The matchmaker queue is one Durable Object's SQLite table instead of Redis.** It is
  single-threaded, so it needs no locks and no second service.
- **Durable Objects instead of Colyseus on Fly.io.** This answers the hosting question.
- **Passkeys for accounts.** They need no third-party account, paid service or email provider.
- **Sessions are bearer tokens, not cookies,** because a cross-site cookie to workers.dev
  would be blocked.
- **Rain changes the bounce in every unrated mode.** The PRD says casual only; practice and
  private share casual's rules because they're also unrated. Ranked is always dry.

## 8. Play script

**Offline, two minutes** (a laptop with a keyboard):
1. Open https://tinyslam.vercel.app and press **Learn in two minutes**. Hold J as the ball
   comes, let go as it arrives, and watch the grade word (Perfect, Good, Early, Late).
2. Back at the clubhouse, play **Pip (L1)** on Hard. Try:
   - holding A or D while you release to aim;
   - **tapping Shift** before a shot to arm power;
   - K for slice, L for lob and I for a drop;
   - **double-tapping a direction** to dash for a wide ball.
3. Change Court, Time and Weather and play **Wren (L2)** on clay at night in rain. Press Esc
   for settings (Pixel art or Raw 3D, pixel size, dither, Classic view) and watch the island
   turn at a changeover.

**Online with a second person or a second browser:**
4. **Private link:** Play people → Make a link → send it (or open it in another browser
   profile). The match starts when you're both in. Close one tab mid-match: the other wins by
   forfeit after 30 s.
5. **Casual:** both press Find a match on Casual; accept within the countdown.
6. **Ranked:** both sign up on Ranked with a passkey (a different name each, in different
   browsers or profiles), then queue. Your number stays hidden for 10 matches ("Placement
   n/10"); the leaderboard and profile update at match end.

**Tell me back:**
- Is hold-and-release fun against Pip and Wren, and does the 30 ms Perfect feel fair or
  stingy?
- Does the Shift latch feel natural?
- Is the dash useful or twitchy?
- Is the faster run right?
- Does the island read as the reference look on your screen?
- Online: did the opponent look smooth, and did any of your swings feel judged late?
- Ranked: did passkey sign-up work first time in your browser?

## 9. Review

**Fresh-eyes reviewer, round 1** (a subagent with no history; better-interface; production
captures at 1440, 768 and 390, the match at 1920 and 1440×900, contrast output). It answered:
"designed for this product", and it honours DESIGN.md with two drifts. Its verdict was
**fix**, for one HIGH:
- **HIGH:** shadcn's half-opacity focus ring measured 2.45:1 on paper (WCAG 1.4.11 needs 3:1).
  Fixed: buttons and toggles use the global 2 px green-700 outline (about 8:1); the other
  controls use a solid ring.
- **MEDIUM:** switch, radio and input edges were under 3:1. Fixed: `--input` L 0.58 gives
  3.19:1 on moss-tint.
- **MEDIUM:** unselected choice options read as plain labels. Fixed: choice groups sit on a
  muted track.
- **MEDIUM:** the queue's seconds counter was in a live region and re-announced every second.
  Fixed: only the band and region sentence and a minute-level cooldown line are announced.
- **LOW, all fixed:** curly apostrophes and no-break W A S D; the post-match footnote became
  "Saved on this device."; one "Back to the clubhouse" label; the rating line is now a divider,
  not a card inside the card; the rail's turn buttons only show in Classic view; on wide
  screens "Play people" moved under the island still to fill the empty column.
- **The two DESIGN.md drifts** (LED numbers, outline button borders) were reconciled in
  DESIGN.md.

**Round 2** (the same reviewer, on the fixes only, with production captures after the fix, the
Court view rail, a real ranked post-match screen and the new contrast run): **ship**.
- It confirmed all nine findings fixed and found nothing new.
- It noted two things it could not verify: the focus ring in production (it saw it in local
  captures only), and a screen-reader pass of the queue (it judged that from the code).

**Fixed but never re-reviewed:** none. Round 2 asked for no changes. The only later change is
the selector in `scripts/e2e-ranked.ts` (§11), a test script, not UI.

## 10. Paths

- **Credits:** [CREDITS.md](../CREDITS.md). Fonts (OFL), libraries, Glicko-2, the outline and
  dither methods, Mulberry32 and FNV, and the two "Love All" builds as inspiration only.
- **Real names and marks, for a lawyer:** [NAMES.md](../NAMES.md).
- **Design:** [DESIGN.md](../DESIGN.md).
- **Gate evidence:**
  - Phase 1: README "Phase 1 gate", `tests/gate.test.ts`, [evidence/phase1-browser.json](evidence/phase1-browser.json)
  - Phase 2: [evidence/phase2.md](evidence/phase2.md)
  - Phase 3: [evidence/phase3.md](evidence/phase3.md)
  - Phase 4: [evidence/phase4.md](evidence/phase4.md)
  - Frame time: [evidence/timing.md](evidence/timing.md)
  - The bots: [evidence/bots.md](evidence/bots.md)
  - Raw logs: [evidence/raw/](evidence/raw/)
- **Side-by-sides** (not committed, because they contain the reference images), in
  `/Users/brandon/.copilot/session-state/4ea5b369-6e44-4101-8740-5c0440a06097/files/`:
  - checkpoint B: `checkpoint-b/sbs-1-night-classic-vs-ref1.png`,
    `checkpoint-b/sbs-2-rain-rotated-vs-ref2.png`, and the round 2 copies in `checkpoint-b/r2/`;
  - the look refine: `look-refine/sbs-classic-vs-ref.png`, `look-refine/court-before-after.png`.

## 11. Final verification

Checked on 11 Dec 2026, about 10:30 UTC, on the 86 W charger.

- **Production:**
  - Vercel's live deployment SHA is **9c4184b**, the last code and evidence commit, and
    GitHub's commit status is success.
  - The Worker's `/version` and `/health` answer **9c4184b**, deployed by
    `server/deploy.mjs` from a clean, pushed tree (20 matching answers in a row).
  - The only commit after it adds this report (docs only). Vercel builds it from the push,
    and the Worker has no reason to redeploy.
- **Route smoke** ([evidence/raw/smoke-prod.txt](evidence/raw/smoke-prod.txt)):
  - Every page answers 200 and an unknown path 404. That covers `/`, `/play`, `/practice`,
    `/practice/rally`, `/settings`, `/bots`, the three online pages, the room page,
    `/account`, `/leaderboard`, a profile, the og image and both icons.
  - The Worker's `/version`, `/health`, ladder, leaderboard and profile answer 200.
  - **Refusals:**
    - writes to `/api/ratings`, `/api/matches`, `/api/score` and `/api/calls`, and both
      `/api/admin/*` routes (with and without a bearer token), answer **403**;
    - `/api/me` and `/api/ticket` answer **401** with no session or a bad one;
    - room creation answers **403** without the app's Origin or with another site's;
    - a forged passkey registration answers **400**;
    - a write to the leaderboard answers **405**;
    - a non-WebSocket request to the queue answers **426**.

    No route accepts a score, a line call or a rating from a client.
- **End to end on production:**
  - **Private link and casual:** two Chrome sessions, through the real pages, passed again
    at 91cd87d after Phase 4 shipped ([evidence/raw/phase3-e2e-ui-prod.txt](evidence/raw/phase3-e2e-ui-prod.txt)).
  - **Ranked, in placement:** a full match. D1 holds 1200 → 1362.3 and 1200 → 1037.7, and
    both screens show "Placement 1/10" ([evidence/raw/phase4-e2e-prod.txt](evidence/raw/phase4-e2e-prod.txt)).
  - **Ranked, placed** ([evidence/raw/phase4-e2e-prod-placed.txt](evidence/raw/phase4-e2e-prod-placed.txt)):
    - the setup: two new passkey accounts, seeded to 10 matches in remote D1, played a full
      match by real key events on clay, 4–1, 5–4, in 9 min;
    - **A's screen:** "Rating 1200 → 1038 (−162). Volley pmlj: 1200 → 1362.";
    - **B's screen:** "Rating 1200 → 1362 (+162). Lob pmlj: 1200 → 1038.";
    - D1 agrees, and the profile and leaderboard update.

    Captures: [placed-ranked-post-match-a.png](evidence/phase4/placed-ranked-post-match-a.png),
    [placed-ranked-post-match-b.png](evidence/phase4/placed-ranked-post-match-b.png),
    [placed-leaderboard.png](evidence/phase4/placed-leaderboard.png).
  - **The failed first attempt:** the first placed run played its match, and both screens
    showed the change. Its last check then timed out on a stale CSS selector: the review
    fix turned the rating card into a divider. The script now matches the sentence, and the
    rerun passed.
  - **Netcode after the Worker redeploy:** one production room of headless bots at about
    120 ms RTT with jitter played **29 points, 0 desyncs, 0 hit mismatches** across 8,612
    hash checks.
- **Tests:** vitest **114/114**. The gate numbers in §6 are from that run.
- **Contrast:** production, every route at 1440 and 390, **0 failing**; lowest 5.05:1.
- **Clean-up:** every shell I started is stopped, I closed every headless Chrome I started,
  and no dev server or `wrangler dev` is left running.

**Fixed but never re-reviewed:** none (see §9).
