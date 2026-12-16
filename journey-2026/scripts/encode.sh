#!/usr/bin/env bash
# Assemble rendered frames + soundtrack into the final MP4s.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p output
TOTAL=$(ls frames/f*.jpg | wc -l)
echo "frames: $TOTAL"
ffmpeg -y -hide_banner -loglevel warning -stats -framerate 30 -i frames/f%05d.jpg -i audio/soundtrack.wav \
  -map 0:v -map 1:a -c:v libx264 -preset medium -crf 17 -pix_fmt yuv420p -profile:v high -level 5.1 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -r 30 \
  -c:a aac -b:a 320k -ar 48000 -movflags +faststart -shortest output/my-journey-2026-4k.mp4
ffmpeg -y -hide_banner -loglevel warning -stats -i output/my-journey-2026-4k.mp4 -vf scale=1920:1080:flags=lanczos \
  -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p -profile:v high -c:a aac -b:a 192k -movflags +faststart output/my-journey-2026-1080p.mp4
ls -la output
