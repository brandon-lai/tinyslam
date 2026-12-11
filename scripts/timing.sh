#!/bin/bash
# GPU frame times for the match, per the build skill's §5: 1920x1080 at DPR 1 and 1440x900 at
# DPR 2, on each surface, at night and in rain, three runs each. Prints one JSON line per run
# with the machine's load average and power source. Needs a DPR-aware probe.mjs copy:
#   sed 's/deviceScaleFactor: 1,/deviceScaleFactor: Number(process.env.DPR ?? 1),/' \
#     ~/.agents/skills/build/scripts/probe.mjs > /tmp/probe-dpr.mjs
#   scripts/timing.sh https://tinyslam.vercel.app > docs/evidence/raw/timing.jsonl
SITE=${1:-http://localhost:5240}
DUR=${DUR:-30000}
JS=$(cat "$(dirname "$0")/browser/timing.js")
for size in "1920 1080 1" "1440 900 2"; do
  set -- $size
  for cond in "surface=hard&time=day" "surface=clay&time=day" "surface=grass&time=day" "surface=hard&time=night" "surface=clay&time=day&weather=rain"; do
    for rep in 1 2 3; do
      load=$(uptime | sed 's/.*load averages*: //')
      power=$(pmset -g batt | head -1 | sed "s/.*'\(.*\)'.*/\1/")
      out=$(GPU=1 DPR=$3 SETTLE_MS=5000 PRE_SETTLE_MS=300 PRE="window.__dur=$DUR;$JS" \
        node /tmp/probe-dpr.mjs "$SITE/play?debug=1&cpu=3&format=short&$cond" 'window.__out' "$1" "$2" 2>/dev/null)
      echo "{\"size\":\"$1x$2@$3\",\"cond\":\"$cond\",\"rep\":$rep,\"load\":\"$load\",\"power\":\"$power\",\"out\":${out:-null}}"
    done
  done
done
