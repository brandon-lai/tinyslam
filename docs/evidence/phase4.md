# Phase 4 gate: ranked beta

The PRD's gate is **"median queue under 60 s at peak"**. Real peak can't be measured
before launch, so a synthetic population queues against the real matchmaker rules. Each
of the PRD's rating, matchmaking and abuse rules also has a test or a measured run, listed
below. Raw output is in `raw/`.

## Queue time (the gate)

`scripts/queue-gate.ts` runs `net/queue-sim.ts`. Players arrive at random over 15 minutes,
with ratings drawn from N(1200, 200) and regions split 40 / 25 / 35. Each match lasts 8 to
12 minutes. Afterwards 60% queue again, and 5% of found matches are declined. Pairing
calls the same `pairQueue` and `canPair` functions as the Matchmaker Durable Object:

- the band starts at 100 and widens by 50 every 10 s, to 400 at 60 s;
- you stay in your own region for 45 s;
- the same pair can meet at most twice an hour.

The table covers five seeds per size (`raw/phase4-queue.jsonl`).

| Players at peak | Queue entries per run | Median wait (median of 5 seeds) | Range of medians | p90 | Pairs outside the band | Pairs over 2 an hour |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 40 | 68–76 | 21 s | 19–35 s | 49–60 s | 0 | 0 |
| 60 | 108–118 | 19 s | 12–22 s | 46–60 s | 0 | 0 |
| 100 | 166–186 | 10 s | 10–15 s | 45 s | 0 | 0 |
| **200** | 362–376 | **7 s** | 5–7 s | 40–44 s | 0 | 0 |
| 400 | 738–766 | 2 s | 2–3 s | 25–30 s | 0 | 0 |

**The median is under 60 s at every size, down to 40 players online at once.** The longest
single waits (up to 8 minutes at 40 players) are outliers, rated far from everyone else,
whom the 400 cap keeps waiting. That's the PRD's rule: the band stops widening at 400.
`tests/rating.test.ts` runs the 200-player case in CI.

What only launch can show: the real peak size and the real rating spread. The simulation
covers the matchmaker's rules, not how many people turn up.

## Rules, each with a test

| PRD rule | Where it's proved | Result |
| --- | --- | --- |
| Glicko-2, against the worked example in Glickman's paper (1500 / 200 / 0.06 against three opponents → 1464.06 / 151.52 / 0.05999) | `tests/rating.test.ts` | Matches to 0.1 rating and 0.0001 volatility |
| Moves new players quickly, settles experienced ones like Elo | same | A new player's first win is +162; a settled player (RD 50) winning an even match gains 7.3 (Elo K = 16 gives 8) |
| Only the result counts; a forfeit or disconnect is a full loss | same, plus `tests/results.test.ts` and the forfeit run below | The forfeit run's loser lost exactly what the played run's loser lost (−162.31) |
| Placement: "Placement 3/10" instead of a number for the first 10 | same; both gate runs; the e2e post-match | The number shows from match 10. It's hidden in every API answer and on every screen until then |
| 14 days away: certainty drops, and you leave the leaderboard | same | RD unchanged at 13 days and higher at 14; listed at 13 days and gone at 14 |
| Season soft reset: 1200 + half of (old − 1200) | same | 1800 → 1500, 1000 → 1100 (seasons as a running system are Phase 5) |
| Tiers at their boundaries | same | All twelve boundary values |
| Band 100, +50 every 10 s, 400 cap at 60 s | same | Exact at 0, 9.999, 10, 30, 59.999, 60 and 600 s |
| Region first, then cross-region with a warning | same | Same-region partner preferred; cross-region allowed from 45 s and flagged |
| At most two meetings per pair per hour | same; population runs | 0 violations in 25 runs |
| 2-minute decline timeout | `scripts/ranked-gate.ts` against the real Durable Object | The decliner is refused with a 120,000 ms cooldown; the other player is requeued |
| 30 s reconnect, then forfeit | `tests/net.test.ts` (Phase 3); the forfeit gate run below; `scripts/e2e-ui.ts` | The clock pauses while a player is away; forfeit at 30 s |
| Repeat quitters get growing cooldowns | `tests/results.test.ts` | First quit free; then 1, 2, 4 minutes and doubling, counted over 24 hours |
| One transaction, exactly once, only the server changes ratings | `tests/results.test.ts` against a real local D1 | A replayed result counts once; two results racing for one account serialise; a failure anywhere rolls back everything; no route accepts a score, call, result or rating (403) |
| Ranked needs an account; guests play casual and private | `scripts/ranked-gate.ts` | Ranked queue without a ticket or with a forged one: refused. A guest queues casual |
| Sanity checks for impossible inputs | `net/room.ts` `suspicious()` (Phase 3) | Flags are stored with each match (`matches.flags`) for review |

## End to end against the real server

`scripts/ranked-gate.ts` makes two accounts with software passkeys (real WebAuthn
signatures, checked by the server), signs one in again, and puts both in the ranked queue.
They play a whole ranked match through the real match room as bots, or one leaves to test
the forfeit. Then it checks the accounts, profile, ladder and leaderboard.

| Run | Where | Result |
| --- | --- | --- |
| Played (`raw/phase4-ranked-local-play.txt`) | local `wrangler dev` + D1 | A whole ranked match: 74 points in 11.4 min, **0 desyncs**. Both clients got the same rating change (1200 → 1362.3 / 1037.7) and both accounts show Placement 1/10. One check failed: the duplicate-name probe got 429, not 409, because this machine had already used the hour's 6 sign-ups in earlier runs. That's the limiter working. The check now prints the status, and the forfeit run below passed it. |
| Forfeit (`raw/phase4-ranked-local-forfeit.txt`) | local | All 32 checks pass, including the new decline check. |
| Browser, played (`scripts/e2e-ranked.ts`, `raw/phase4-e2e-local.txt`) | local `next dev` + `wrangler dev` | Two Chrome sessions, each with a virtual passkey authenticator, sign up through the real pages. One signs out and back in, both queue, accept and play a whole ranked match with real key presses (4–2, 4–1 in 6 min). Both post-match cards show "Placement 1/10". The profile lists the match under Hard court, and the leaderboard renders. |
| Forfeit (`raw/phase4-ranked-prod-forfeit.txt`) | production (Worker c78c3e5, D1 remote) | All 32 checks pass. The first attempt ran seconds after `wrangler deploy` and 6 checks failed with 404s: some requests still reached the previous Worker version, which had no account routes. `server/deploy.mjs` now waits for 20 matching `/version` answers in a row before it reports success. |
| Browser, played (`raw/phase4-e2e-prod.txt`) | production (tinyslam.vercel.app, Worker c78c3e5) | Passed. Two Chrome sessions signed up with soft passkeys, one signed out and back in, both queued, accepted and played a full best-of-three-short-sets match by real key events: 1–4, 5–3, 4–10 after a match tiebreak, 8 min. Both post-match screens show Placement 1/10 (the rating is hidden in placement). The server's update in production D1: winner 1200 → 1362.3, loser 1200 → 1037.7, RD 350 → 290.3 on both, written in one batch with the match row. Captures: `phase4/ranked-found.png`, `phase4/ranked-post-match-a.png`. |
| Browser, placed (`PLACED=1`, `raw/phase4-e2e-prod-placed.txt`) | production (tinyslam.vercel.app f41354c, Worker c78c3e5) | Passed. Same flow, but after sign-up the script sets both accounts to 10 matches in remote D1, so they're past placement and the number shows. They played a full match by real key events on clay: 4–1, 5–4 after a 4–4 tiebreak, 9 min. Post-match A reads "Rating 1200 → 1038 (−162). Volley pmlj: 1200 → 1362." and B reads "Rating 1200 → 1362 (+162). Lob pmlj: 1200 → 1038." D1 holds 1362.3 and 1037.7, RD 290.3, and 11 matches each. The profile and leaderboard update. The first attempt (rq3r, `raw/phase4-e2e-prod-placed-selector-fail.txt`) played its match and both screens showed the change, but its last check timed out on a stale CSS selector (the rating line stopped being a card in f41354c). The script now matches the sentence. Captures: `phase4/placed-ranked-post-match-{a,b}.png`, `phase4/placed-profile.png`, `phase4/placed-leaderboard.png`. |

Two test accounts can't finish placement against each other quickly, because they may
meet only twice an hour. So the unplaced production runs show "Placement 1/10" on both
sides, and the placed run seeds the match count in D1 (test accounts only) to show the
number itself. The rating chart and a placed
player's ladder are captured against a local D1 seeded with invented players
(`scripts/seed-local-ladder.ts`, never run against production).
