// Phase 4 gate: "median queue under 60 s at peak". Real peak can't be tested before launch,
// so synthetic populations queue against the real matchmaker rules (net/matchmaker.ts):
// rating band 100 widening 50 every 10 s to 400 at 60 s, same region first, at most two
// meetings per pair per hour, declines. Five seeds per size.
//   npx tsx scripts/queue-gate.ts > docs/evidence/raw/phase4-queue.jsonl
import { PEAK, simulatePopulation } from "../net/queue-sim";

const pct = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN;
};
for (const players of [40, 60, 100, 200, 400]) {
  for (const seed of [1, 2, 3, 4, 5]) {
    const r = simulatePopulation({ ...PEAK, players, seed });
    console.log(
      JSON.stringify({
        players,
        seed,
        entries: r.waits.length,
        medianS: +(r.median / 1000).toFixed(1),
        p90S: +(pct(r.waits, 0.9) / 1000).toFixed(1),
        maxS: +(Math.max(...r.waits) / 1000).toFixed(1),
        unmatched: r.unmatched,
        crossRegion: r.crossRegion,
        medianGap: Math.round(pct(r.gaps, 0.5)),
        maxGapOverBand: r.maxGapOverBand,
        pairOverLimit: r.pairOverLimit,
      }),
    );
  }
}
