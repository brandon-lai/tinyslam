// Player-style bot gate (step 4): fingerprints, distinctness and fairness, all from seeded
// sim matches at CPU level 4. Writes docs/evidence/raw/bots-gate.json and prints a summary.
//   npx tsx scripts/bots-gate.ts [trainPerBot=20] [holdPerBot=10] [roundRobinGamesPerPair=4]

import { writeFileSync } from "node:fs";
import { BOTS, NEUTRAL, NEUTRAL_PLAYER, ROSTER, botPlayer, styleOf, type Bot } from "../lib/roster";
import { FP_KEYS, fingerprint, meanFp, SURFACES, type Fingerprint, type FpKey, type Side } from "../tests/fingerprint";
import { roundRobin } from "./bots-rr";

const TRAIN = Number(process.argv[2] ?? 20);
const HOLD = Number(process.argv[3] ?? 10);
const RR_PER_PAIR = Number(process.argv[4] ?? 4);
const neutral: Side = { player: NEUTRAL_PLAYER, style: NEUTRAL };
const sideOf = (b: Bot): Side => ({ player: botPlayer(b), style: styleOf(b) });

// The research's pair distinctions, each as one fingerprint and the direction it must take.
type Pair = [string, string, FpKey | "netGrass", ">" | "<", string];
const PAIRS: Pair[] = [
  ["alexander-zverev", "jakub-mensik", "earlyDtl", "<", "Zverev waits longer in backhand rallies"],
  ["taylor-fritz", "brandon-nakashima", "plus1Flat", ">", "Fritz attacks the first forehand sooner"],
  ["elena-rybakina", "naomi-osaka", "placeWide", ">", "Rybakina favours the wide serve"],
  ["naomi-osaka", "elena-rybakina", "placeT", ">", "Osaka favours the T"],
  ["madison-keys", "linda-noskova", "earlyFlat", ">", "Keys forces the flatter groundstroke sooner"],
  ["ben-shelton", "felix-auger-aliassime", "adWide", ">", "Shelton's lefty ad-wide serve"],
  ["jannik-sinner", "aryna-sabalenka", "earlyDtl", "<", "Sinner redirects after more construction"],
  ["belinda-bencic", "jessica-pegula", "net", ">", "Bencic follows more approaches forward"],
  ["sorana-cirstea", "iva-jovic", "earlyFlat", ">", "Cîrstea forces sooner"],
  ["rafael-jodar", "jiri-lehecka", "shortIn", ">", "Jódar follows more short balls to net"],
  ["francisco-cerundolo", "casper-ruud", "shortFlat", ">", "Cerúndolo attacks the short ball sooner"],
  ["arthur-fils", "flavio-cobolli", "earlyDtl", ">", "Fils takes the forehand risk earlier"],
  ["alexandra-eala", "iga-swiatek", "hand", "<", "Eala's lefty forehand, the opposite diagonal"],
  ["carlos-alcaraz", "frances-tiafoe", "drop", ">", "Alcaraz uses the drop-and-follow more"],
  ["marta-kostyuk", "tommy-paul", "net", ">", "Kostyuk approaches more"],
  ["karolina-muchova", "alejandro-davidovich-fokina", "slice", ">", "Muchová uses more low slice"],
  ["leylah-fernandez", "diana-shnaider", "stance", "<", "Fernandez takes the return earlier"],
  ["daniil-medvedev", "alex-de-minaur", "stance", ">", "Medvedev returns from deeper"],
  ["novak-djokovic", "elina-svitolina", "earlyDtl", ">", "Djokovic changes direction earlier"],
  ["mirra-andreeva", "elise-mertens", "drop", ">", "Andreeva uses more surprise drops"],
  ["maja-chwalinska", "coco-gauff", "slice", ">", "Chwalińska disrupts with slice"],
  ["maja-chwalinska", "coco-gauff", "dash", "<", "rather than dash-led recovery"],
  ["novak-djokovic", "andy-murray", "earlyDtl", ">", "Djokovic: earlier backhand redirection"],
  ["roger-federer", "rod-laver", "plus1Flat", ">", "Federer: more baseline first-strike play"],
  ["rafael-nadal", "bjorn-borg", "hand", "<", "Nadal: lefty forehand to backhand"],
  ["pete-sampras", "margaret-court", "serveKmh", ">", "Sampras: bigger serve"],
  ["andre-agassi", "maria-sharapova", "stance", "<", "Agassi: earlier return"],
  ["john-mcenroe", "martina-navratilova", "drop", ">", "McEnroe: more improvised touch"],
  ["bjorn-borg", "rafael-nadal", "netGrass", ">", "Borg: more grass approaches"],
  ["rod-laver", "roger-federer", "sv", ">", "Laver: follows serve in more"],
  ["carlos-alcaraz", "rafael-nadal", "drop", ">", "Alcaraz: sudden drop-and-follow"],
  ["andy-murray", "novak-djokovic", "lob", ">", "Murray: more defensive lobs"],
  ["serena-williams", "venus-williams", "plus1Flat", ">", "Serena: heavier first-strike emphasis"],
  ["steffi-graf", "monica-seles", "slice", ">", "Graf: slice backhand"],
  ["martina-navratilova", "billie-jean-king", "adWide", ">", "Navratilova: lefty wide serve"],
  ["chris-evert", "martina-hingis", "rally", ">", "Evert: deeper, steadier exchanges"],
  ["venus-williams", "serena-williams", "net", ">", "Venus: more approach follow-up"],
  ["billie-jean-king", "martina-navratilova", "hand", ">", "King: right-handed approach"],
  ["monica-seles", "steffi-graf", "stance", "<", "Seles: early attack"],
  ["maria-sharapova", "andre-agassi", "flat", ">", "Sharapova: higher-risk sustained hitting"],
  ["margaret-court", "pete-sampras", "placeBody", ">", "Court: body serve"],
  ["martina-hingis", "chris-evert", "drop", ">", "Hingis: angle–drop–lob variation"],
];

interface Runs {
  train: Fingerprint[];
  grass: Fingerprint[];
  hold: Fingerprint[];
}

function runBot(side: Side): Runs {
  const train: Fingerprint[] = [];
  const grass: Fingerprint[] = [];
  for (let k = 0; k < TRAIN; k++) {
    const surface = SURFACES[k % 3];
    const f = fingerprint(side, neutral, 10_000 + k, { surface });
    train.push(f);
    if (surface === "grass") grass.push(f);
  }
  const hold: Fingerprint[] = [];
  for (let k = 0; k < HOLD; k++) hold.push(fingerprint(side, neutral, 20_000 + k, { surface: SURFACES[k % 3] }));
  return { train, grass, hold };
}

function sd(xs: number[]): number {
  const m = xs.reduce((a, x) => a + x, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) * (x - m), 0) / Math.max(1, xs.length - 1));
}

async function main() {
  const t0 = Date.now();
  const base = runBot(neutral);
  const baseMean = meanFp(base.train);
  const runs = new Map<string, Runs>();
  for (const b of BOTS) runs.set(b.id, runBot(sideOf(b)));
  const tFp = Date.now() - t0;

  // 1. Targets: configured vs measured (research tolerance ±5 pp, ±2 for lob and drop).
  const MIXK: FpKey[] = ["top", "slice", "flat", "lob", "drop"];
  const targets = BOTS.map((b) => {
    const m = meanFp(runs.get(b.id)!.train);
    const rows: Record<string, { cfg: number; got: number; ok: boolean }> = {};
    const put = (k: string, cfg: number, got: number, tol: number) => (rows[k] = { cfg, got: Math.round(got * 1000) / 10, ok: Math.abs(cfg - got * 100) <= tol });
    put("F", b.serveMix[0], m.fsFlat, 5);
    MIXK.forEach((k, j) => put(k, b.shotMix[j], m[k], j >= 3 ? 2 : 5));
    put("N", Math.round(b.net * 100), m.net, 5);
    return { id: b.id, rows };
  });
  const tCount = targets.flatMap((t) => Object.values(t.rows));
  const tOk = tCount.filter((r) => r.ok).length;

  // 2. Direction: measured minus the neutral-vs-neutral baseline has the sign of the
  // configured difference from the neutral style, wherever that difference is clear.
  const dirChecks: { id: string; k: string; cfgD: number; gotD: number; ok: boolean }[] = [];
  for (const b of BOTS) {
    const m = meanFp(runs.get(b.id)!.train);
    const cfgs: [FpKey, number, number, number][] = [
      ["fsFlat", b.serveMix[0], NEUTRAL.serveMix[0], 5],
      ["fsKick", b.serveMix[1], NEUTRAL.serveMix[1], 5],
      ["fsSlice", b.serveMix[2], NEUTRAL.serveMix[2], 5],
      ...MIXK.map((k, j) => [k, b.shotMix[j], NEUTRAL.shotMix[j], j >= 3 ? 2 : 5] as [FpKey, number, number, number]),
      ["net", b.net * 100, NEUTRAL.net * 100, 4],
    ];
    for (const [k, cfg, neu, thr] of cfgs) {
      const cfgD = cfg - neu;
      if (Math.abs(cfgD) < thr) continue;
      const gotD = (m[k] - baseMean[k]) * 100;
      dirChecks.push({ id: b.id, k, cfgD: Math.round(cfgD * 10) / 10, gotD: Math.round(gotD * 10) / 10, ok: Math.sign(gotD) === Math.sign(cfgD) });
    }
  }

  // 3. Distinctness: held-out matches classified by the nearest training centroid, in
  // z-scored fingerprint space (outcome "win" left out).
  const feat = FP_KEYS.filter((k) => k !== "win");
  const all = [...runs.values()].flatMap((r) => r.train);
  const scale = Object.fromEntries(feat.map((k) => [k, sd(all.map((f) => f[k])) || 1])) as Record<FpKey, number>;
  const cent = new Map([...runs].map(([id, r]) => [id, meanFp(r.train)]));
  const dist = (a: Fingerprint, b: Fingerprint) => feat.reduce((s, k) => s + ((a[k] - b[k]) / scale[k]) ** 2, 0);
  function classify(pool: string[], topN: number) {
    let hit = 0;
    let n = 0;
    const per: Record<string, number> = {};
    for (const id of pool) {
      let mine = 0;
      for (const f of runs.get(id)!.hold) {
        const ranked = pool.map((o) => [o, dist(f, cent.get(o)!)] as const).sort((a, b) => a[1] - b[1]);
        const ok = ranked.slice(0, topN).some((r) => r[0] === id);
        hit += ok ? 1 : 0;
        mine += ok ? 1 : 0;
        n++;
      }
      per[id] = mine / runs.get(id)!.hold.length;
    }
    return { rate: hit / n, per };
  }
  const legends = ROSTER.groups.legends;
  const current = [...ROSTER.groups.men, ...ROSTER.groups.women].map((x) => x.id);
  const legendTop1 = classify(legends, 1);
  const currentTop3 = classify(current, 3);
  const currentTop1 = classify(current, 1);

  // 4. Pair distinctions, from training means; z from per-match spread.
  const pairs = PAIRS.map(([a, b, k, dir, why]) => {
    const ra = runs.get(a)!;
    const rb = runs.get(b)!;
    const xa = k === "netGrass" ? ra.grass.map((f) => f.net) : ra.train.map((f) => f[k]);
    const xb = k === "netGrass" ? rb.grass.map((f) => f.net) : rb.train.map((f) => f[k]);
    const ma = xa.reduce((s, x) => s + x, 0) / xa.length;
    const mb = xb.reduce((s, x) => s + x, 0) / xb.length;
    const se = Math.sqrt(sd(xa) ** 2 / xa.length + sd(xb) ** 2 / xb.length) || 1e-9;
    const z = ((ma - mb) / se) * (dir === ">" ? 1 : -1);
    return { a, b, k, dir, why, ma: Math.round(ma * 1000) / 1000, mb: Math.round(mb * 1000) / 1000, z: Math.round(z * 10) / 10, ok: k === "hand" ? z > 0 : z >= 2 };
  });

  // 5. Fairness: a short-set round robin at each CPU level on seeds the balance fit never
  // used, each bot serving first in half its matches, surfaces rotating.
  const t1 = Date.now();
  const fairness: { level: number; rates: { id: string; rate: number }[] }[] = [];
  for (const level of [1, 2, 3, 4, 5]) {
    const rate = await roundRobin(BOTS.map((b) => b.balance?.[level - 1] ?? 1), 30_000 + level * 7_000, RR_PER_PAIR, level);
    fairness.push({ level, rates: BOTS.map((b, k) => ({ id: b.id, rate: Math.round(rate[k] * 1000) / 1000 })).sort((x, y) => y.rate - x.rate) });
  }
  const tRR = Date.now() - t1;

  const summary = {
    level: 4,
    roundRobinGamesPerPair: RR_PER_PAIR,
    trainPerBot: TRAIN,
    holdPerBot: HOLD,
    targets: { within: tOk, of: tCount.length },
    direction: { ok: dirChecks.filter((d) => d.ok).length, of: dirChecks.length, fails: dirChecks.filter((d) => !d.ok) },
    legendsTop1: Math.round(legendTop1.rate * 1000) / 10,
    currentTop3: Math.round(currentTop3.rate * 1000) / 10,
    currentTop1: Math.round(currentTop1.rate * 1000) / 10,
    pairs: { ok: pairs.filter((p) => p.ok).length, of: pairs.length, fails: pairs.filter((p) => !p.ok) },
    fairness: fairness.map((f) => ({ level: f.level, max: f.rates[0], min: f.rates[f.rates.length - 1], over65: f.rates.filter((r) => r.rate > 0.65).length })),
    ms: { fingerprints: tFp, roundRobin: tRR },
  };
  writeFileSync(
    "docs/evidence/raw/bots-gate.json",
    JSON.stringify(
      {
        summary,
        baseline: baseMean,
        bots: BOTS.map((b) => ({ id: b.id, mean: meanFp(runs.get(b.id)!.train), legendHold: legendTop1.per[b.id], currentHoldTop3: currentTop3.per[b.id] })),
        targets,
        direction: dirChecks,
        pairs,
        fairness,
      },
      (_, v) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v),
      1,
    ) + "\n",
  );
  console.log(JSON.stringify(summary, null, 1));
  console.log("weakest legend holds", Object.entries(legendTop1.per).sort((a, b) => a[1] - b[1]).slice(0, 5));
  console.log("weakest current top3", Object.entries(currentTop3.per).sort((a, b) => a[1] - b[1]).slice(0, 6));
  const miss = targets.flatMap((t) => Object.entries(t.rows).filter(([, r]) => !r.ok).map(([k, r]) => `${t.id}:${k} ${r.cfg}->${r.got}`));
  console.log("targets outside tolerance:", miss.length, miss.slice(0, 40).join(" | "));
}

main();
