# Players behind the bots

Each player-style bot plays in the style of one real player. Only the name is real: no
photos, faces, outfits, logos, nicknames or catchphrases. Portraits are original pixel
figures that share only handedness and hair colour. This file is generated from
`data/roster.json` by `npx tsx scripts/players-doc.ts`.

- **Rankings:** the ATP and WTA singles rankings of 2026-12-07 (weekly positions),
  from atptour.com and wtatennis.com. A rankings update only changes `data/roster.json`.
- **Style data:** the Match Charting Project (Jeff Sackmann and volunteer charters, CC BY-NC-SA 4.0),
  read through each player's Tennis Abstract charting page, linked below. Its shot-by-shot
  counts (serve placement, shot mix, net approaches, rally length) set each bot's tendencies.
  No charting data ships with the game; only the tendencies derived from it.
- **Names switch:** `useFallbackNames` at the top of `data/roster.json` shows every bot's
  invented fallback name instead, and `useFallback` on one bot does it for that bot only.
  A takedown request is a one-line data change.
- Play styles inspired by public match data. Not affiliated with or endorsed by any player,
  the ATP or the WTA.

## Legends

| Bot shows | Player | Ranking | Hand | Fallback name | Plays like | Style line | Source |
|---|---|---|---|---|---|---|---|
| Novak Djokovic | Novak Djokovic | Legend | Right | Finch | Deep returns through the middle, Changes direction early, Chases everything | A deep returner who absorbs pace and changes direction with exceptional balance. | [Tennis Abstract](https://www.tennisabstract.com/charting/NovakDjokovic.html) |
| Roger Federer | Roger Federer | Legend | Right | Cove | Serve, then forehand, Inside-out forehand, Slice approach to the net | An attacking all-court player who takes time away rather than simply hitting harder. | [Tennis Abstract](https://www.tennisabstract.com/charting/RogerFederer.html) |
| Rafael Nadal | Rafael Nadal | Legend | Left | Koa | Forehand crosscourt, Lob defence, Changes direction early | A relentless, heavy-spinning lefty who turns defensive depth into attack. | [Tennis Abstract](https://www.tennisabstract.com/charting/RafaelNadal.html) |
| Pete Sampras | Pete Sampras | Legend | Right | Dock | Serve and volley, Serve, then forehand, Inside-out forehand | His serve creates short points, followed by an explosive forehand or volley. | [Tennis Abstract](https://www.tennisabstract.com/charting/PeteSampras.html) |
| Andre Agassi | Andre Agassi | Legend | Right | Ash | Takes the return early, Changes direction early, Punishes short balls | A baseline attacker who takes the ball early and strikes cleanly off both wings. | [Tennis Abstract](https://www.tennisabstract.com/charting/AndreAgassi.html) |
| John McEnroe | John McEnroe | Legend | Left | Tern | Serve and volley, Chip and charge, Sharp angles | An inventive net attacker who uses spin and placement to make the next volley easy. | [Tennis Abstract](https://www.tennisabstract.com/charting/JohnMcenroe.html) |
| Björn Borg | Björn Borg | Legend | Right | Dune | Lob defence, Chases everything, Comes in on grass | A patient, fast baseline player with unusually heavy spin for his era. | [Tennis Abstract](https://www.tennisabstract.com/charting/BjornBorg.html) |
| Rod Laver | Rod Laver | Legend | Left | Bay | Serve and volley, Forehand crosscourt, Slice approach to the net | A versatile attacking lefty who combined spin with forward play. | [Tennis Abstract](https://www.tennisabstract.com/charting/RodLaver.html) |
| Carlos Alcaraz | Carlos Alcaraz | Legend | Right | Miso | Drop shot, Chases everything, Punishes short balls | A fast, aggressive all-court player who mixes heavy drives with sudden touch. | [Tennis Abstract](https://www.tennisabstract.com/charting/CarlosAlcaraz.html) |
| Andy Murray | Andy Murray | Legend | Right | Reed | Deep returns through the middle, Lob defence, Passing shots | A resourceful counterpuncher who extends rallies and uses changes of pace. | [Tennis Abstract](https://www.tennisabstract.com/charting/AndyMurray.html) |
| Serena Williams | Serena Williams | Legend | Right | Juno | Serve, then forehand, Punishes short balls, Takes the return early | A dominant serve and explosive first groundstroke produce quick pressure. | [Tennis Abstract](https://www.tennisabstract.com/charting/SerenaWilliams.html) |
| Steffi Graf | Steffi Graf | Legend | Right | Fern | Low backhand slice, Inside-out forehand, Chases everything | A quick forehand-led attacker with a distinctive low backhand slice. | [Tennis Abstract](https://www.tennisabstract.com/charting/SteffiGraf.html) |
| Martina Navratilova | Martina Navratilova | Legend | Left | Fizz | Serve and volley, Chip and charge, Sharp angles | A committed serve-and-volley attacker, equipped to close the net quickly. | [Tennis Abstract](https://www.tennisabstract.com/charting/MartinaNavratilova.html) |
| Chris Evert | Chris Evert | Legend | Right | Wisp | Changes direction early, Passing shots, Lob defence | A precise, patient baseline player who wins by depth and consistency. | [Tennis Abstract](https://www.tennisabstract.com/charting/ChrisEvert.html) |
| Venus Williams | Venus Williams | Legend | Right | Pebble | Punishes short balls, Chases everything | A powerful, athletic attacker with a huge first serve and long reach. | [Tennis Abstract](https://www.tennisabstract.com/charting/VenusWilliams.html) |
| Billie Jean King | Billie Jean King | Legend | Right | Skiff | Serve and volley, Chip and charge, Sharp angles | An assertive net player who uses placement and volleys to finish points. | [Tennis Abstract](https://www.tennisabstract.com/charting/BillieJeanKing.html) |
| Monica Seles | Monica Seles | Legend | Left | Pogo | Takes the return early, Forehand crosscourt, Changes direction early | An early-striking baseline attacker who makes sharp angles with two hands on both sides. | [Tennis Abstract](https://www.tennisabstract.com/charting/MonicaSeles.html) |
| Maria Sharapova | Maria Sharapova | Legend | Right | Plover | Punishes short balls, Serve, then forehand | A direct, high-risk baseline hitter who looks to take control early. | [Tennis Abstract](https://www.tennisabstract.com/charting/MariaSharapova.html) |
| Margaret Court | Margaret Court | Legend | Right | Shell | Serve and volley, Punishes short balls | A strong all-court attacker who could move forward behind her serve and groundstrokes. | [Tennis Abstract](https://www.tennisabstract.com/charting/MargaretCourt.html) |
| Martina Hingis | Martina Hingis | Legend | Right | Ripple | Sharp angles, Drop shot, Lobs the net rusher | A tactical player who changes direction and pace rather than relying on force. | [Tennis Abstract](https://www.tennisabstract.com/charting/MartinaHingis.html) |

## Men's top 20

| Bot shows | Player | Ranking | Hand | Fallback name | Plays like | Style line | Source |
|---|---|---|---|---|---|---|---|
| Alexander Zverev | Alexander Zverev | No. 1, ATP, 7 Dec 2026 | Right | Beryl | Deep returns through the middle, Forehand crosscourt | Big serve, powerful backhand and patient deep rallies. | [Tennis Abstract](https://www.tennisabstract.com/charting/AlexanderZverev.html) |
| Jannik Sinner | Jannik Sinner | No. 2, ATP, 7 Dec 2026 | Right | Nori | Takes the return early, Punishes short balls | Early, clean power from both wings. | [Tennis Abstract](https://www.tennisabstract.com/charting/JannikSinner.html) |
| Carlos Alcaraz | Carlos Alcaraz | No. 3, ATP, 7 Dec 2026 | Right | Miso | Drop shot, Chases everything, Punishes short balls | A fast, aggressive all-court player who mixes heavy drives with sudden touch. | [Tennis Abstract](https://www.tennisabstract.com/charting/CarlosAlcaraz.html) |
| Ben Shelton | Ben Shelton | No. 4, ATP, 7 Dec 2026 | Left | Palu | Serve, then forehand, Forehand crosscourt, Punishes short balls | Explosive lefty serve and forehand, with forward intent. | [Tennis Abstract](https://www.tennisabstract.com/charting/BenShelton.html) |
| Daniil Medvedev | Daniil Medvedev | No. 5, ATP, 7 Dec 2026 | Right | Thistle | Returns from far back, Chases everything, Changes direction early | A big server who also defends from unusually deep court position. | [Tennis Abstract](https://www.tennisabstract.com/charting/DaniilMedvedev.html) |
| Arthur Fils | Arthur Fils | No. 6, ATP, 7 Dec 2026 | Right | Yarrow | Inside-out forehand, Punishes short balls | Athletic baseline attacker with a heavy forehand. | [Tennis Abstract](https://www.tennisabstract.com/charting/ArthurFils.html) |
| Flavio Cobolli | Flavio Cobolli | No. 7, ATP, 7 Dec 2026 | Right | Lotus | Forehand crosscourt, Chases everything, Punishes short balls | A mobile, energetic baseliner who builds with spin. | [Tennis Abstract](https://www.tennisabstract.com/charting/FlavioCobolli.html) |
| Frances Tiafoe | Frances Tiafoe | No. 8, ATP, 7 Dec 2026 | Right | Tiki | Serve, then forehand, Chases everything, Punishes short balls | An athletic attacker comfortable changing pace and coming forward. | [Tennis Abstract](https://www.tennisabstract.com/charting/FrancesTiafoe.html) |
| Taylor Fritz | Taylor Fritz | No. 9, ATP, 7 Dec 2026 | Right | Alder | Serve, then forehand, Takes the return early | A big-serving, direct baseliner. | [Tennis Abstract](https://www.tennisabstract.com/charting/TaylorFritz.html) |
| Rafael Jódar | Rafael Jódar | No. 10, ATP, 7 Dec 2026 | Right | Brine | Punishes short balls, Drop volley | An emerging aggressive baseliner who can finish forward; his evolving style merits later review. | [Tennis Abstract](https://www.tennisabstract.com/charting/RafaelJodar.html) |
| Alex de Minaur | Alex de Minaur | No. 11, ATP, 7 Dec 2026 | Right | Taro | Chases everything, Changes direction early | A speed-first counterpuncher who makes opponents play another shot. | [Tennis Abstract](https://www.tennisabstract.com/charting/AlexDeMinaur.html) |
| Novak Djokovic | Novak Djokovic | No. 12, ATP, 7 Dec 2026 | Right | Finch | Deep returns through the middle, Changes direction early, Chases everything | A deep returner who absorbs pace and changes direction with exceptional balance. | [Tennis Abstract](https://www.tennisabstract.com/charting/NovakDjokovic.html) |
| Tommy Paul | Tommy Paul | No. 13, ATP, 7 Dec 2026 | Right | Quill | Changes direction early, Chases everything, Punishes short balls | A quick all-court mover who mixes defence and acceleration. | [Tennis Abstract](https://www.tennisabstract.com/charting/TommyPaul.html) |
| Jiří Lehečka | Jiří Lehečka | No. 14, ATP, 7 Dec 2026 | Right | Juniper | Serve, then forehand, Punishes short balls | An assertive server and baseline hitter. | [Tennis Abstract](https://www.tennisabstract.com/charting/JiriLehecka.html) |
| Jakub Menšík | Jakub Menšík | No. 15, ATP, 7 Dec 2026 | Right | Clove | Serve, then forehand, Takes the return early | A serve-led power player looking for short points. | [Tennis Abstract](https://www.tennisabstract.com/charting/JakubMensik.html) |
| Alejandro Davidovich Fokina | Alejandro Davidovich Fokina | No. 16, ATP, 7 Dec 2026 | Right | Sprig | Chases everything, Drop shot | A quick, inventive defender who will abruptly change pace. | [Tennis Abstract](https://www.tennisabstract.com/charting/AlejandroDavidovichFokina.html) |
| Félix Auger-Aliassime | Félix Auger-Aliassime | No. 17, ATP, 7 Dec 2026 | Right | Sedge | Serve, then forehand, Inside-out forehand, Punishes short balls | A strong server and forehand-led attacker. | [Tennis Abstract](https://www.tennisabstract.com/charting/FelixAugerAliassime.html) |
| Casper Ruud | Casper Ruud | No. 18, ATP, 7 Dec 2026 | Right | Lichen | Forehand crosscourt, Inside-out forehand | A spin-heavy forehand player who patiently constructs points. | [Tennis Abstract](https://www.tennisabstract.com/charting/CasperRuud.html) |
| Brandon Nakashima | Brandon Nakashima | No. 19, ATP, 7 Dec 2026 | Right | Mallow | Changes direction early, Deep returns through the middle | A measured baseliner with a reliable backhand and strong serve. | [Tennis Abstract](https://www.tennisabstract.com/charting/BrandonNakashima.html) |
| Francisco Cerúndolo | Francisco Cerúndolo | No. 20, ATP, 7 Dec 2026 | Right | Sorrel | Inside-out forehand, Punishes short balls | A forehand-led clay attacker with heavy spin and pace. | [Tennis Abstract](https://www.tennisabstract.com/charting/FranciscoCerundolo.html) |

## Women's top 20

| Bot shows | Player | Ranking | Hand | Fallback name | Plays like | Style line | Source |
|---|---|---|---|---|---|---|---|
| Elena Rybakina | Elena Rybakina | No. 1, WTA, 7 Dec 2026 | Right | Aster | Serve, then forehand, Takes the return early | Big serve and flat, penetrating baseline shots. | [Tennis Abstract](https://www.tennisabstract.com/charting/ElenaRybakina.html) |
| Mirra Andreeva | Mirra Andreeva | No. 2, WTA, 7 Dec 2026 | Right | Willow | Changes direction early, Drop shot | A tactically flexible mover who can defend and change direction. | [Tennis Abstract](https://www.tennisabstract.com/charting/MirraAndreeva.html) |
| Aryna Sabalenka | Aryna Sabalenka | No. 3, WTA, 7 Dec 2026 | Right | Caper | Serve, then forehand, Takes the return early, Changes direction early | A powerful first-striker who presses from both wings. | [Tennis Abstract](https://www.tennisabstract.com/charting/ArynaSabalenka.html) |
| Coco Gauff | Coco Gauff | No. 4, WTA, 7 Dec 2026 | Right | Zuzu | Chases everything, Changes direction early, Punishes short balls | A fast defender with an aggressive backhand and strong forward ability. | [Tennis Abstract](https://www.tennisabstract.com/charting/CocoGauff.html) |
| Jessica Pegula | Jessica Pegula | No. 5, WTA, 7 Dec 2026 | Right | Cress | Deep returns through the middle, Takes the return early, Changes direction early | A compact, early-hitting baseliner who keeps the ball deep. | [Tennis Abstract](https://www.tennisabstract.com/charting/JessicaPegula.html) |
| Elina Svitolina | Elina Svitolina | No. 6, WTA, 7 Dec 2026 | Right | Myrtle | Chases everything, Deep returns through the middle | A quick counterpuncher who turns defence into depth. | [Tennis Abstract](https://www.tennisabstract.com/charting/ElinaSvitolina.html) |
| Linda Nosková | Linda Nosková | No. 7, WTA, 7 Dec 2026 | Right | Cricket | Serve, then forehand, Punishes short balls, Changes direction early | A direct server and powerful early striker. | [Tennis Abstract](https://www.tennisabstract.com/charting/LindaNoskova.html) |
| Karolína Muchová | Karolína Muchová | No. 8, WTA, 7 Dec 2026 | Right | Fable | Low backhand slice, Drop shot, Slice approach to the net | A varied all-court player who uses touch to break rhythm. | [Tennis Abstract](https://www.tennisabstract.com/charting/KarolinaMuchova.html) |
| Iga Świątek | Iga Świątek | No. 9, WTA, 7 Dec 2026 | Right | Cypress | Forehand crosscourt, Inside-out forehand, Punishes short balls | A fast, spin-heavy attacker who pressures the baseline. | [Tennis Abstract](https://www.tennisabstract.com/charting/IgaSwiatek.html) |
| Marta Kostyuk | Marta Kostyuk | No. 10, WTA, 7 Dec 2026 | Right | Pollen | Chases everything, Changes direction early, Punishes short balls | An athletic attacker with the movement to defend and the touch to advance. | [Tennis Abstract](https://www.tennisabstract.com/charting/MartaKostyuk.html) |
| Diana Shnaider | Diana Shnaider | No. 11, WTA, 7 Dec 2026 | Left | Bamboo | Forehand crosscourt, Punishes short balls | A left-handed attacker who uses spin and pace to open angles. | [Tennis Abstract](https://www.tennisabstract.com/charting/DianaShnaider.html) |
| Maja Chwalińska | Maja Chwalińska | No. 12, WTA, 7 Dec 2026 | Left | Tansy | Low backhand slice, Drop shot, Lobs the net rusher | A touch-oriented defender who disrupts pace. | [Tennis Abstract](https://www.tennisabstract.com/charting/MajaChwalinska.html) |
| Iva Jovic | Iva Jovic | No. 13, WTA, 7 Dec 2026 | Right | Mica | Deep returns through the middle, Forehand crosscourt | A developing aggressive baseliner with balanced movement. | [Tennis Abstract](https://www.tennisabstract.com/charting/IvaJovic.html) |
| Elise Mertens | Elise Mertens | No. 14, WTA, 7 Dec 2026 | Right | Olive | Low backhand slice, Slice approach to the net | A dependable all-court counterpuncher with net skills. | [Tennis Abstract](https://www.tennisabstract.com/charting/EliseMertens.html) |
| Alexandra Eala | Alexandra Eala | No. 15, WTA, 7 Dec 2026 | Left | Lagoon | Takes the return early, Forehand crosscourt, Changes direction early | A left-handed baseline attacker who takes the ball early. | [Tennis Abstract](https://www.tennisabstract.com/charting/AlexandraEala.html) |
| Sorana Cîrstea | Sorana Cîrstea | No. 16, WTA, 7 Dec 2026 | Right | Petal | Punishes short balls, Takes the return early | A direct, high-risk baseline hitter. | [Tennis Abstract](https://www.tennisabstract.com/charting/SoranaCirstea.html) |
| Naomi Osaka | Naomi Osaka | No. 17, WTA, 7 Dec 2026 | Right | Nimbus | Serve, then forehand, Deep returns through the middle | A powerful server and first-strike baseliner. | [Tennis Abstract](https://www.tennisabstract.com/charting/NaomiOsaka.html) |
| Leylah Fernandez | Leylah Fernandez | No. 18, WTA, 7 Dec 2026 | Left | Violet | Takes the return early, Sharp angles, Chases everything | A quick lefty who takes time away and redirects sharply. | [Tennis Abstract](https://www.tennisabstract.com/charting/LeylahFernandez.html) |
| Madison Keys | Madison Keys | No. 19, WTA, 7 Dec 2026 | Right | Kelp | Serve, then forehand, Takes the return early | A big-serving, powerful baseline attacker. | [Tennis Abstract](https://www.tennisabstract.com/charting/MadisonKeys.html) |
| Belinda Bencic | Belinda Bencic | No. 20, WTA, 7 Dec 2026 | Right | Birch | Takes the return early, Changes direction early, Punishes short balls | An early ball-striker who uses timing and placement. | [Tennis Abstract](https://www.tennisabstract.com/charting/BelindaBencic.html) |

