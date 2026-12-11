// Writes docs/players.md (each bot → the player it is styled on, with sources) and prints
// the NAMES.md rows. Re-run after any roster change: npx tsx scripts/players-doc.ts
import { writeFileSync } from "node:fs";
import { BOTS, ROSTER, botById, botName, rankLabel, SIG_LABEL, styleLine, type Bot } from "../lib/roster";

const groups: [string, Bot[]][] = [
  ["Legends", ROSTER.groups.legends.map((id) => botById(id)!)],
  ["Men's top 20", ROSTER.groups.men.map((r) => botById(r.id)!)],
  ["Women's top 20", ROSTER.groups.women.map((r) => botById(r.id)!)],
];
const cell = (s: string) => s.replace(/\|/g, "\\|");
let md = `# Players behind the bots

Each player-style bot plays in the style of one real player. Only the name is real: no
photos, faces, outfits, logos, nicknames or catchphrases. Portraits are original pixel
figures that share only handedness and hair colour. This file is generated from
\`data/roster.json\` by \`npx tsx scripts/players-doc.ts\`.

- **Rankings:** the ATP and WTA singles rankings of ${ROSTER.rankingDate} (weekly positions),
  from atptour.com and wtatennis.com. A rankings update only changes \`data/roster.json\`.
- **Style data:** the Match Charting Project (Jeff Sackmann and volunteer charters, CC BY-NC-SA 4.0),
  read through each player's Tennis Abstract charting page, linked below. Its shot-by-shot
  counts (serve placement, shot mix, net approaches, rally length) set each bot's tendencies.
  No charting data ships with the game; only the tendencies derived from it.
- **Names switch:** \`useFallbackNames\` at the top of \`data/roster.json\` shows every bot's
  invented fallback name instead, and \`useFallback\` on one bot does it for that bot only.
  A takedown request is a one-line data change.
- Play styles inspired by public match data. Not affiliated with or endorsed by any player,
  the ATP or the WTA.

`;
for (const [title, bots] of groups) {
  md += `## ${title}\n\n| Bot shows | Player | Ranking | Hand | Fallback name | Plays like | Style line | Source |\n|---|---|---|---|---|---|---|---|\n`;
  for (const b of bots) {
    md += `| ${botName(b)} | ${b.name} | ${title === "Legends" ? "Legend" : rankLabel(b)} | ${b.hand === "L" ? "Left" : "Right"} | ${b.fallbackName} | ${b.sigs.map((g) => SIG_LABEL[g]).join(", ")} | ${cell(styleLine(b))} | [Tennis Abstract](${b.source}) |\n`;
  }
  md += "\n";
}
writeFileSync("docs/players.md", md);
console.log(BOTS.length, "bots");
