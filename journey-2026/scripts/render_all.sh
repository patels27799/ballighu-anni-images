#!/usr/bin/env bash
# Full pipeline: build bundle -> render 4K frames (3 parallel workers, resumable) -> synth audio -> encode MP4.
set -euo pipefail
cd "$(dirname "$0")/.."
export NODE_PATH="${NODE_PATH:-$(npm root -g)}"
W=${W:-3840}; H=${H:-2160}; JOBS=${JOBS:-3}
node scripts/build.mjs
TOTAL=$(node -e "import('./src/timeline.js').then(m=>console.log(m.TOTAL_FRAMES))")
mkdir -p logs frames
CH=$(( (TOTAL + JOBS - 1) / JOBS ))
for i in $(seq 0 $((JOBS-1))); do
  node scripts/render.mjs --w $W --h $H --out frames --from $((i*CH)) --to $(( (i+1)*CH < TOTAL ? (i+1)*CH : TOTAL )) > logs/render_$i.log 2>&1 &
done
wait
python3 audio/synth.py
bash scripts/encode.sh
