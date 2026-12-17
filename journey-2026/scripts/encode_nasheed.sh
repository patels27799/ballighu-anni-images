#!/usr/bin/env bash
# Replace the soundtrack of the finished reel with the original a-cappella nasheed.
# The video stream is copied untouched (same frames, resolution, frame rate and duration).
set -euo pipefail
cd "$(dirname "$0")/.."
SRC=output/MY_TRAVEL_STORY_2025_2026.mp4
OUT=output/MY_JOURNEY_WITH_NASHEED.mp4
WAV=audio/nasheed/nasheed_mix.wav
[ -f "$WAV" ] || python3 audio/nasheed/nasheed.py
# two-pass loudness normalisation to -14 LUFS / -1.5 dBTP (linear, no pumping)
M=$(ffmpeg -hide_banner -i "$WAV" -af loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p')
get() { echo "$M" | python3 -c "import json,sys; print(json.load(sys.stdin)['$1'])"; }
LN="loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=$(get input_i):measured_TP=$(get input_tp):measured_LRA=$(get input_lra):measured_thresh=$(get input_thresh):offset=$(get target_offset):linear=true"
ffmpeg -y -hide_banner -loglevel warning -i "$SRC" -i "$WAV" -map 0:v:0 -map 1:a:0 -c:v copy \
  -af "$LN,aresample=48000" -c:a aac -b:a 256k -ar 48000 -ac 2 \
  -t "$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$SRC")" -movflags +faststart "$OUT"
ls -la output
