# Player-style bots: gate evidence

Step 4 adds 58 CPU opponents that play in the style of real players: 20 legends, plus
the ATP and WTA top 20 as of 7 Dec 2026. Alcaraz and Djokovic are in both lists and keep one bot each. Each bot is a
style (`sim/style.ts`) on top of a CPU level 1–5. The level sets how well it times,
reads and places the ball. The style sets what it chooses to do:
- serve mix and placement;
- shot mix;
- return stance and recovery depth;
- net share;
- patience, risk, defence and dash;
- 2–4 signature habits.

All numbers below come from `npx tsx scripts/bots-gate.ts`, which runs seeded sim matches
in Node in about 2.5 min on 9 processes. The raw output is in `raw/bots-gate.json`. A small
subset runs in CI as `tests/bots.test.ts`.

## Method

- **Fingerprints:** each bot plays 20 ranked-format matches at level 4 against a **neutral bot**
  (an even 20×5 stat line, the roster's mean tendencies, no signature habits), on hard, clay
  and grass in turn. 10 more matches on other seeds are held out for classification.
  `tests/fingerprint.ts` measures 31 numbers per match:
  - serve: kind, placement (from the direction held at release), km/h, aces;
  - shot mix;
  - net share (at the net, or closing in, when the opponent hits);
  - return stance, recovery depth, dashes, rally length, forehand share, down-the-line share;
  - the research's pair behaviours: early down-the-line, serve+1 flat, ad-court wide,
    serve-and-volley, short-ball flat and short-ball approach, early flat.
- **Fairness:** a short-set round robin among all 58 bots at **each** level 1–5:
  - 4 matches per pair;
  - 456 matches per bot per level;
  - surfaces rotating, each bot serving first in half.

  These seeds are disjoint from the ones the balance fit used.

## Results

| Check | Bar | Result |
|---|---|---|
| Targets: measured first-serve flat share, shot mix and net share vs the research mapping | ±5 pp (±2 for lob and drop) | **405 / 406** within. The one miss is Shelton's net share: 15.5% against 24% (see below). |
| Direction: measured minus the neutral baseline has the sign of configured minus neutral, wherever the configured difference is clear (≥5 pp; 2 pp for lob and drop; 4 pp for net) | all | **252 / 252** |
| Distinctness, legends: held-out matches named by the nearest training centroid (z-scored fingerprints) among the 20 | ≥ 90% | **98.0%** |
| Distinctness, current 40: own profile among the 3 nearest | ≥ 90% | **99.5%** (top-1: 92.8%) |
| The research's pairs: the one behaviour that tells each pair apart, in the stated direction | z ≥ 2 (hand: sign) | **42 / 42**. The weakest are Serena vs Venus on net (z 2.4) and Kostyuk vs Paul on net (z 2.5). |
| Fairness: no bot wins more than 65% against the field | ≤ 65% at every level | **max 59.2 / 59.6 / 57.9 / 61.0 / 58.3%** at levels 1–5 |

Lowest win rates by level: 38.2, 38.2, 42.1, 39.9 and 33.3% (Sampras at level 5). The gate
caps strength only from above. At level 5, a handful of serve-first, high-risk styles
(Sampras, Sabalenka, Nosková, Osaka) sit on the balance floor. Level 5's own noise is already
tiny, so what beats them is the sim's pace scatter on their flat, near-the-line play, not
their timing. They are the easier level-5 opponents, at about 30–40%.

## Balance: style, not strength

Before balancing, level-4 win rates against the field ran from 19% (Osaka) to 78% (Medvedev).
The stat lines explain most of that spread, because in CPU-against-CPU play accuracy beats pace:

| Stat or tendency | Correlation with win rate |
|---|---|
| power | −0.48 |
| serve | −0.38 |
| risk | −0.39 |
| touch | +0.50 |
| speed | +0.42 |

The stat budget and the sim's pace/scatter rules are shared with human players and the
archetypes, and Phase 1 signed them off. So the fix sits in the bots, not the sim. Each bot
carries `balance[5]`, one multiplier per level on that level's timing spread, lapse rate,
positioning error and serve spread:
- `scripts/bots-balance.ts` fits it with damped round-robin iterations (8 rounds × 4 matches per pair per level);
- it never touches a style choice, so every fingerprint above is measured *with* the balance on.

The median multiplier is about 1.0–1.2. The range is 0.25–2.24:

| Lowest (sharpened) | Highest (noisier) |
|---|---|
| big flat servers: Osaka, Sabalenka, Nosková, Sampras | the touch and defence players: Hingis, Medvedev, Evert, Mertens |

Re-run the fit after any change to `sim/` or the CPU (`npx tsx scripts/bots-balance.ts`),
then re-run the gate.

## Behaviour changes made to pass the gate

All of these are in `sim/cpu.ts` and change player-style bots only. The plain CPU levels and
the golden hash are unchanged.

- **Redirect** now changes direction within the first exchanges: wait = round(patience) own
  shots, down from 1 + 5·patience − 2. Before, a patient redirecting player such as Djokovic
  waited past the six-shot window the research measures.
- **Patience shapes when the flat ball comes:** for early shots, flat weight × (1.8 − 2·patience).
  The quota still keeps the match's overall mix on target. This is how Keys "forces sooner" than
  Nosková.
- **Inside-out forehand players** take the forehand line two shots sooner (Fils vs Cobolli).
- **attackShort** follows the drive in by habit, in proportion to the bot's net share (Jódar vs
  Lehečka), and always when behind on net points.
- **servePlus1** follows its serve+1 forehand in when behind on net points. The generic
  approach grows more willing the further a bot falls behind its net share.
- **Retrievers** also dash for balls they would only just reach (Gauff vs Chwalińska).
- **Serve placement "wide"** favours the server's natural slice court: deuce for a
  right-hander, ad for a left-hander. On the other court it is the plain mix. That keeps
  Navratilova's lefty ad-wide serve apart from King's.

## Known limits

- **Shelton's net share** is 15.5% against the research's 24%. His big serve and serve+1
  end many points before any approach, and the fingerprint counts a net point only when the
  opponent hits the ball with him in. His direction check against neutral still passes.
- **The pair checks** use 20 matches per bot, and the weakest sit at z 2.4–2.5. A small change
  to the sim can push one under 2; re-run the gate after any sim or CPU change.
- **Rally length barely separates styles.** Against the neutral bot, Sampras averages 3.5
  shots a point and Nadal 3.8. What sets a grinder apart in this sim is where he stands, his
  spin and his serve, not longer rallies. Longer rallies overall would mean slowing the
  shared shot paces that Phase 1 signed off, so that is left for playtesting.

## Live check in production

On 12 Dec, production at 5d0443d, the scripted player in `scripts/browser/bot.js` played
real key events at 1920×1080 on the GPU (86 W charger), 150 s per match, level 4, short set:

| Opponent | Surface | Opponent at the net when you hit | Fastest serve | Aces | Median rally | Frame time p50 / p95 |
|---|---|---|---|---|---|---|
| Pete Sampras | Grass | 14 of 47 (30%) | 179 km/h | 2 in 11 service points | 4 | 16.7 / 16.7 ms |
| Rafael Nadal | Clay | 5 of 44 (11%) | 156 km/h | 1, with 11 of 12 first serves in | 3 | 16.7 / 16.7 ms |

How each felt: Sampras serves big and follows it in. In the capture he stands on the service
line, his points are short, and the commentary is aces and clean winners. Nadal waits well
behind the baseline, comes forward rarely, and serves slower but lands his first serve almost
every time. The difference is clear from where each player stands. Rallies were short
against both, because the scripted player hits Perfect on more than half its shots at full
charge. No console errors. The capture also showed "You wins a 13-shot rally" in the
commentary; fixed in 52f1226.
