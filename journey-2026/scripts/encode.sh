#!/usr/bin/env bash
# Assemble rendered frames (1440x2560 supersampled) + soundtrack into the final 1080x1920 Instagram Reel.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p output
TOTAL=$(ls frames/f*.jpg | wc -l)
echo "frames: $TOTAL"
ffmpeg -y -hide_banner -loglevel warning -stats -framerate 30 -i frames/f%05d.jpg -i audio/soundtrack.wav \
  -map 0:v -map 1:a -vf "scale=1080:1920:flags=lanczos,setsar=1" \
  -c:v libx264 -preset slow -crf 17 -pix_fmt yuv420p -profile:v high -level 4.2 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -r 30 \
  -af "loudnorm=I=-14:TP=-1.5:LRA=9" -c:a aac -b:a 256k -ar 48000 \
  -movflags +faststart -shortest output/MY_TRAVEL_STORY_2025_2026.mp4
ls -la output
