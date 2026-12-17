#!/usr/bin/env bash
# Full pipeline: build bundle -> render 1440x2560 frames (3 parallel workers, resumable) -> synth audio -> encode MP4.
set -euo pipefail
cd "$(dirname "$0")/.."
export NODE_PATH="${NODE_PATH:-$(npm root -g)}"
W=${W:-1440}; H=${H:-2560}; JOBS=${JOBS:-3}
node scripts/build.mjs
TOTAL=$(node -e "import('./src/timeline.js').then(m=>console.log(m.TOTAL_FRAMES))")
mkdir -p logs frames
CH=$(( (TOTAL + JOBS - 1) / JOBS ))
for i in $(seq 0 $((JOBS-1))); do
  node scripts/render.mjs --w $W --h $H --out frames --from $i --to $TOTAL --step $JOBS > logs/render_$i.log 2>&1 &
done
wait
python3 audio/synth.py
bash scripts/encode.sh
