---
name: Tinyslam
description: Keyboard tennis on a tiny floating club island, drawn as pixel art on a cream page.
colors:
  primary: "#245333"
  primary-hover: "#194528"
  on-primary: "#f8f5eb"
  paper: "#f8f4ea"
  paper-2: "#f0ebdc"
  rail: "#eae7d6"
  card: "#fdfaf3"
  ink: "#152318"
  ink-2: "#415241"
  muted: "#525f4f"
  moss: "#5f704a"
  moss-tint: "#dbe2c8"
  led: "#102419"
  led-on: "#dee54c"
  led-dim: "#8ba885"
  clay: "#9a4729"
  error: "#ac312a"
typography:
  display:
    fontFamily: Newsreader
    fontSize: 48px
    fontWeight: 400
    lineHeight: 1.1
  heading:
    fontFamily: Newsreader
    fontSize: 24px
    fontWeight: 400
    lineHeight: 1.25
  body:
    fontFamily: Newsreader
    fontSize: 18px
    fontWeight: 400
    lineHeight: 1.55
  small:
    fontFamily: Newsreader
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.45
  pixel-label:
    fontFamily: Silkscreen
    fontSize: 8px
    fontWeight: 400
    lineHeight: 1
  pixel-score:
    fontFamily: Silkscreen
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1
rounded:
  key: 4px
  control: 8px
  panel: 10px
  card: 14px
  form: 16px
spacing:
  unit: 4px
  gutter: 16px
  section: 40px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.control}"
    height: 44px
  scoreboard:
    backgroundColor: "{colors.led}"
    textColor: "{colors.led-on}"
    rounded: "{rounded.panel}"
  keycap:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.key}"
  menu-card:
    backgroundColor: "{colors.moss-tint}"
    textColor: "{colors.ink}"
    rounded: "{rounded.form}"
---

# Tinyslam design

## Direction

**Scene.** Someone on a laptop at a desk, evening or lunch break, playing a few points
between other things. Room light, a keyboard under both hands, eyes on the middle of the
screen. Light page, because the PRD pins a cream page and the island is the only thing
that should feel like a place.

**Modes.** The match is an *Experience* surface: the island leads, and the scoreboard,
rail and keycaps sit at the edges on the paper. The clubhouse, settings, the post-match
card, profiles and the ladder are *Operate* surfaces: quiet, familiar controls. The HUD never
sits on the court: the camera measures the scoreboard and the keycap box each frame they
resize and fits the whole ground into the paper they leave free, clearing the keycap corner
from below or from the side, whichever keeps the court bigger.

**World.** The PRD pins it: a pixel-art club on a floating island, on a cream page, with an
LED scoreboard top centre, a right rail, and keycap hints bottom left; menus and the
post-match screen in the second reference build's muted greens and serif. The audience's
own world fills in the atoms: a club noticeboard ladder, the umpire's chair, a stadium LED
board, chalk lines on clay, and the keycaps under their fingers.

**Signature.** Hold-and-release timing made visible: the grade word that pops at contact
(PERFECT in LED yellow) and the target ring that flashes on the far court for 0.3 s.

**Mirror test.** A neighbouring "browser tennis game" would go dark arcade with neon.
Tinyslam is a cream page with ink-green and a stadium LED board. The decision that
moved it away from "cream and serif, generated": the type pairs a serif with a pixel face
on an 8 px grid, and every live number in a match (games, points, serve speed) is on the LED
board, not in the serif. Tables after the match and on profiles stay in the serif, with
tabular figures, because they are read rather than glanced at.

**The diorama's palette** is separate from the chrome's tokens: 32 fixed colours in
`game/pixel.ts`, sampled from the island's own materials (grass, clay, court blues, roof
tile, gravel, lamp light). The chrome's ink green and paper are drawn from the same
family, so the page and the island sit together. Every rendered frame quantises to it in
OKLab; the decisions and the gate numbers are in the README.

## Colour

Restrained posture: cream paper, ink green, one club-green accent (`primary`), and the
scoreboard's LED pair. Ramps are OKLCH in `app/globals.css`; the hex in the front matter
mirrors them for image routes and this linter. Neutrals are all tinted toward green-yellow;
there is no pure white or black surface. Status colour (`error`) only appears where
something renders it.

Measured contrast (culori, WCAG 2): ink on paper 14.9:1; muted on paper 6.1:1; muted on
rail 5.4:1; muted on moss-tint 5.0:1; on-primary on primary 8.2:1; LED on 12.0:1. Rendered
and measured with `contrast.mjs` on `/`, `/play`, `/settings` and the 404 at 1440 and 390:
zero failures. The lowest measured pair is muted text on moss-tint, **5.05:1**
(`#525f4f` on `#dbe2c8`, the opponent notes). The KM/H label on the LED cell failed at 3.75:1
on the first run; LED dim was lifted from L 0.62 to 0.70 on the same ramp.

Light only. Night lives inside the diorama, not in the chrome, so there is no dark scheme.

## Type

Two faces, both under the SIL Open Font License: **Newsreader** for every sentence, menu
and the post-match card; **Silkscreen** for pixel labels, keycaps and the scoreboard.
Silkscreen is drawn on an 8 px grid, so it only appears at 8 or 16 px, never bold-synthesised
and never smoothed. Display sizes are fluid in CSS (`text-4xl` → `text-5xl`), 48 px at most.

## Shape and depth

Concentric radii: keycap 4, control 8, panel 10, card 14, form 16 (form = control + its
8 px inset). Depth is a 1 px ring in `--rule` (ink at 12%) plus a soft shadow, never a
visible border with a shadow. Real borders only on dividers, inputs and outline buttons:
an outline button is a control, and its 1 px edge (no shadow) marks it as one, the same way
an input's does. Inputs, switches and radios use `--input` (L 0.58), which measures 3.19:1
on moss-tint and 3.89:1 on paper (WCAG 1.4.11). Choice groups sit on a `--muted` track
with the `--rule` ring, so an unselected option still reads as a button.

Focus is the global 2 px `--green-700` outline at a 2 px offset on every control (about
8:1 on paper, 6.65:1 on moss-tint). The stock shadcn half-opacity ring measured 2.45:1 and
was removed from buttons and toggles; the other controls use a solid `--ring`.

## Motion

Ease-out family only. UI transitions are 150 ms on named properties. The press is
`scale(0.96)` under `motion-safe`, never when disabled. One authored moment per surface:
the grade pop in a match, the post-match card's entrance (opacity, 4 px blur, 12 px rise,
300 ms). Under reduced motion both keep an opacity fade, and the changeover island turn
becomes a cross-fade. Key-driven actions (moving, swinging) never animate chrome.

## Conventions and known lint outcomes

- Buttons that navigate render a `Link` through Base UI's `render` prop with
  `nativeButton={false}` set automatically in `components/ui/button.tsx`.
- The in-match overlays (serve meter, grade pops, POWER tag) are positioned every frame
  from the 3D scene, so they set `transform` from script, not from classes.

## Lint notes

- sloplint gate 20 ("no Hallmark stamp") is hallmark bookkeeping, a known false positive.
- sloplint WARN 41 on `.serve-meter-band`: the band holds no text.
- sloplint gate 19 on `profile.tsx` "By surface": the en dash there is a win–loss record (3–1), the same scoreline convention as the post-match score and the leaderboard's W–L column, not a prose dash. In sentences, records are written out ("3 won, 1 lost").
- The Tab probe reports the opponent radios and the switches as nameless; they are named
  through `aria-labelledby` (Base UI), checked by resolving each id.
- transitions-agent scored 87. The dialog stays centred and scales from 0.97 (it is a
  modal, not a dropdown); the toggle and tab "recipe available" notes are informational.

