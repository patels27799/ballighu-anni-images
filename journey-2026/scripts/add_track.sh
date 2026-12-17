#!/usr/bin/env bash
# Put a soundtrack you supply (e.g. a nasheed you have the rights to use) under the finished reel.
# The video stream is copied untouched. The track is trimmed to the reel, faded in/out and set to -14 LUFS;
# the film's flight sound effects can be kept quietly underneath.
#
# Usage: bash scripts/add_track.sh <audio file> [start offset in the track, seconds] [fx level dB, or "off"]
#   e.g. bash scripts/add_track.sh ~/Music/allah_allah.mp3 12 -22
set -euo pipefail
cd "$(dirname "$0")/.."
TRACK=${1:?"usage: add_track.sh <audio file> [offset_s] [fx_dB|off]"}
OFF=${2:-0}; FX=${3:--24}; FIN=${FADEIN:-1.5}
SRC=output/MY_TRAVEL_STORY_2025_2026.mp4
OUT=${OUT:-output/MY_JOURNEY_WITH_NASHEED.mp4}
D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$SRC")
FO=$(python3 -c "print(max(0, $D - 3.5))"); DX=$(python3 -c "print($D + 4)")
[ -f "$OUT" ] && cp --update=none "$OUT" "${OUT%.mp4}_previous.mp4" || true
if [ "$FX" = off ]; then
  FILT="[1:a]atrim=start=$OFF:duration=$DX,asetpts=PTS-STARTPTS,aresample=48000,apad=pad_dur=4,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,atrim=duration=$D,afade=t=in:d=$FIN,afade=t=out:st=$FO:d=3.5,apad=whole_dur=$D[a]"
  INPUTS=(-i "$SRC" -ss 0 -i "$TRACK")
else
  [ -f audio/stems/fx.wav ] || python3 audio/synth.py
  FILT="[1:a]atrim=start=$OFF:duration=$DX,asetpts=PTS-STARTPTS,aresample=48000,apad=pad_dur=4,loudnorm=I=-15:TP=-2:LRA=11,aresample=48000,atrim=duration=$D,afade=t=in:d=$FIN,afade=t=out:st=$FO:d=3.5,apad=whole_dur=$D[m];[2:a]highpass=f=75,apad=pad_dur=4,loudnorm=I=-24:TP=-6,aresample=48000,atrim=duration=$D,volume=$((FX + 24))dB,afade=t=out:st=$FO:d=3.5,apad=whole_dur=$D[fx];[m][fx]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.84[a]"
  INPUTS=(-i "$SRC" -i "$TRACK" -i audio/stems/fx.wav)
fi
ffmpeg -y -hide_banner -loglevel warning "${INPUTS[@]}" -filter_complex "$FILT" -map 0:v:0 -map "[a]" -c:v copy \
  -c:a aac -b:a 256k -ar 48000 -ac 2 -t "$D" -movflags +faststart "$OUT"
ffprobe -v error -show_entries stream=codec_type,width,height,r_frame_rate:format=duration -of compact=p=0 "$OUT"
echo "wrote $OUT"
