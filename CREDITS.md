# Credits

Everything in Tinyslam is original work or under an open licence. No sprites, sounds,
fonts or logos were taken from anywhere else.

## Fonts (SIL Open Font License 1.1)

- **Silkscreen** by Jason Kottke. Pixel labels, keycaps and the scoreboard. Served through
  `next/font/google`. https://fonts.google.com/specimen/Silkscreen
- **Newsreader** by Production Type. Menus, sentences and the post-match card. Served
  through `next/font/google`. https://fonts.google.com/specimen/Newsreader

## Sound

All sound is synthesised at runtime with the Web Audio API in `game/audio.ts` (noise
bursts, filtered clicks and swells). There are no recordings. Umpire calls use the
browser's own speech synthesis voice, so the voice belongs to the player's operating system.

## Libraries whose licences ask for a notice

- three.js (MIT), © 2010–present three.js authors. Rendering.
- Next.js (MIT), © Vercel, Inc.
- React (MIT), © Meta Platforms, Inc. and affiliates.
- Base UI (MIT), © MUI and contributors. Dialog, select, slider, tabs, switch, toggles.
- shadcn/ui (MIT), © shadcn. Component recipes, restyled.
- Tailwind CSS (MIT), © Tailwind Labs, Inc.
- class-variance-authority (Apache-2.0), © Joe Bell.
- lucide-react (ISC), © Lucide contributors.
- tw-animate-css (MIT), © Luca Bockmann.
- SimpleWebAuthn (`@simplewebauthn/server` and `@simplewebauthn/browser`, MIT), © Matthew Miller. Passkey sign-up and sign-in.
  It bundles @peculiar/asn1-* and @peculiar/x509 (MIT, © PeculiarVentures), asn1js (BSD-3-Clause,
  © Peculiar Ventures and GMO GlobalSign), @levischuck/tiny-cbor (MIT) and @hexagon/base64 (MIT) in the match server.

The full licence texts ship inside each package under `node_modules/<name>/LICENSE`.

## Methods and papers

- **Glicko-2:** Mark E. Glickman, "Example of the Glicko-2 system" (Boston University, 2013).
  Ratings follow its steps 1 to 8, and `tests/rating.test.ts` checks its worked example.
- **WebAuthn:** W3C Web Authentication Level 2 recommendation, through SimpleWebAuthn.
- **Mulberry32** (public domain, Tommy Ettinger) for the sim's seeded random numbers.
- **FNV-1a** (public domain, Fowler, Noll and Vo) for the sim state hash.
- **Ordered dither** with the 4×4 Bayer matrix: B. E. Bayer, "An optimum method for
  two-level rendition of continuous-tone pictures", IEEE ICC 1973.
- **OKLab** colour space for palette matching: Björn Ottosson, "A perceptual color space
  for image processing", 2020 (public domain / MIT).
- **Outlines from depth and normal discontinuities:** T. Saito and T. Takahashi,
  "Comprehensible rendering of 3-D shapes", SIGGRAPH 1990. Written from the method, not
  copied from any shader.

## Data

- **The Match Charting Project** by Jeff Sackmann and its volunteer charters, under
  [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), read through
  **Tennis Abstract** (tennisabstract.com). Its shot-by-shot counts set each player-style bot's
  tendencies (serve placement, shot mix, net play, rally length). Tinyslam is free and
  non-commercial; no charting data ships with it, only the tendencies derived from it, and
  [docs/players.md](docs/players.md) links each bot's source page. Play styles inspired by
  public match data. Not affiliated with or endorsed by any player, the ATP or the WTA.
- **Ranking positions** of 7 Dec 2026 from the ATP and WTA singles rankings pages.

## Inspiration

The PRD's reference post compares two builds by other people, both called "Love All". Their
look (a pixel-art club island on a cream page, and a menu style in muted greens and serif)
inspired Tinyslam's direction. No code, art, names or copy were taken from either.
