#!/usr/bin/env bash
# Render one composition the HarperLinks way: video + lossless audio rendered separately,
# then muxed in ONE AAC encode (keeps sound frame-accurate) and levelled to a fixed loudness.
# usage: tools/render.sh <CompositionId> <out-basename> [targetLUFS]   (run from remotion/)
#   targetLUFS: -14 for voice/music pieces, -15.5 for SFX-only pieces (default -15.5)
set -euo pipefail
ID=$1; OUT=$2; TGT=${3:--15.5}
TMP=$(mktemp -d)
npx remotion render src/index.ts "$ID" "$TMP/v.mp4" --log=error --timeout=240000 --concurrency=2 --crf=16
npx remotion render src/index.ts "$ID" "$TMP/a.wav" --codec=wav --log=error --timeout=240000
I=$(ffmpeg -nostats -i "$TMP/a.wav" -af ebur128 -f null - 2>&1 | awk '/^ +I:/{print $2}')
G=$(python3 -c "print(round($TGT-($I),2))")
ffmpeg -y -loglevel error -i "$TMP/v.mp4" -i "$TMP/a.wav" -map 0:v -map 1:a -c:v copy \
  -af "volume=${G}dB,alimiter=limit=0.7:attack=1:release=40:level=disabled" -ar 48000 -c:a aac -b:a 256k -shortest "$OUT.mp4"
npx remotion still src/index.ts "$ID" "$OUT-cover.png" --frame=0 --log=error
rm -rf "$TMP"
bash "$(dirname "$0")/qa.sh" "$OUT.mp4"
