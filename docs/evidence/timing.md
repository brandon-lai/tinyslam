# Frame time on the GPU

`scripts/timing.sh https://tinyslam.vercel.app` on 11 Dec 2026, 04:30–04:47 EST, against production
(web f181023). Each run opens a CPU match (level 3, short set) in headless Chrome on this Mac's GPU
(`GPU=1`, ANGLE on Metal), plays it for 20 s with real key events (`scripts/browser/timing.js`), and
records every `requestAnimationFrame` interval after the first 30. Three runs per row; the table
shows the median of the three. Raw rows, each with `uptime`'s load and the power source:
[raw/timing-gpu.jsonl](raw/timing-gpu.jsonl).

Power: AC, 86 W charger, battery 80%. Load average (1 min) during the runs: 3.2 to 5.2. Another
project's headless Chrome was running probes at the same time, so the GPU was shared.

| Viewport | Canvas buffer | Court, time, weather | p50 ms | p95 ms (3 runs) | p99 ms | frames over 20 ms per run |
| --- | --- | --- | --- | --- | --- | --- |
| 1920×1080, DPR 1 | 1592×1048 | hard, day | 16.7 | **16.8** (16.8 / 16.7 / 16.8) | 16.8 | 1 / 1 / 1 |
| 1920×1080, DPR 1 | 1592×1048 | clay, day | 16.7 | **16.7** (16.7 / 16.7 / 16.7) | 16.8 | 1 / 1 / 1 |
| 1920×1080, DPR 1 | 1592×1048 | grass, day | 16.7 | **16.7** (16.7 / 16.8 / 16.7) | 16.8 | 1 / 1 / 1 |
| 1920×1080, DPR 1 | 1592×1048 | hard, night | 16.7 | **16.7** (16.8 / 16.7 / 16.7) | 16.8 | 2 / 1 / 1 |
| 1920×1080, DPR 1 | 1592×1048 | clay, rain | 16.7 | **16.7** (16.7 / 16.7 / 16.7) | 16.8 | 1 / 1 / 1 |
| 1440×900, DPR 2 | 2224×1736 | hard, day | 16.7 | **16.8** (16.7 / 16.8 / 16.8) | 16.8 | 2 / 1 / 1 |
| 1440×900, DPR 2 | 2224×1736 | clay, day | 16.7 | **16.7** (16.7 / 16.7 / 16.7) | 16.8 | 1 / 1 / 1 |
| 1440×900, DPR 2 | 2224×1736 | grass, day | 16.7 | **16.8** (16.7 / 16.8 / 16.8) | 16.8 | 4 / 1 / 1 |
| 1440×900, DPR 2 | 2224×1736 | hard, night | 16.7 | **16.7** (16.7 / 16.7 / 16.7) | 16.8 | 1 / 1 / 1 |
| 1440×900, DPR 2 | 2224×1736 | clay, rain | 16.7 | **16.8** (16.8 / 16.8 / 16.8) | 16.8 | 1 / 1 / 1 |

Every run drew 1,310 frames in its 21.8 s window, which is 60 frames a second, with no console
errors. The target was a p95 of 16.7 ms: every row is at vsync. The 16.8 readings are the display's
own interval (16.67 ms) rounded by Chrome's `performance.now()`, which steps in 0.1 ms because the
page isn't cross-origin isolated, so they're not missed frames. The one long frame in each run is
the match starting: the start key builds the first point's state and the ready card leaves.

What this can't show: frame time on a slower GPU than this Mac's. The pixel size slider (2 to 6)
and Raw 3D are in settings for that.
