# Phase 2 gate evidence

The PRD's gate is "a still frame reads as pixel art at 1080p". Measured on the clean frames
in `phase2/` (1920×1080, pixel size 3, court view, HUD hidden so only the canvas and the
page are counted), rendered by the live client at `/play?debug=1`.

## Colours

Every pixel is either one of the 32 palette colours (`game/pixel.ts`) or the page cream.

| Frame | Distinct colours | Palette colours used | Off-palette pixels |
| --- | --- | --- | --- |
| Day, hard court | 30 | 29 | 0 |
| Night, hard court | 29 | 28 | 0 |
| Rain, hard court | 28 | 27 | 0 |
| Dusk, clay | 26 | 25 | 0 |
| Night, grass | 23 | 22 | 0 |

## Player height

Both players measure **17.9 art pixels** from shoe to crown at the default framing
(`VIEW_HALF_X` 20.7 m, `VIEW_HALF_Y` 29.7 m in `game/render.ts`), inside the PRD's 14–18.
The first framing measured 19.0 and was widened. The close view zooms to at most 1.6×.

## No shimmer while the camera moves

The camera's frustum is snapped to whole art pixels every frame (`placeCamera`), and it
rotates only in steps (court view, Classic 45°, the 180° changeover turn). Test: 12 sub-pixel
focus pans in court view, each compared with the base frame shifted by the whole-pixel
offset the snap predicts. On 6,000 sampled pixels per pan the match was **100%**: every
pan is the same image moved by a multiple of 3 device pixels, so nothing crawls or sparkles.
Drawing buffer 1592×1048.

## Checkpoint B

Brandon reviewed side-by-sides against the target reference twice (round 1: palette and
island no-go; round 2: go, with six polish items, all done). The side-by-sides stay out of
this repo because they contain the reference post's images, which aren't ours to publish.

## What only real eyes can judge

Whether the island reads as one charming place at a glance, whether night and rain feel
like weather rather than a filter, and whether the ball stays easy to follow at speed on
each surface.
