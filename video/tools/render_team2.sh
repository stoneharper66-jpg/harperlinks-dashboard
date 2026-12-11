set -e
cd /home/user/harperlinks-promo
T=out/ads/team
for b in riley harper flynn sage indi darcy; do
  for kind in Team TeamW; do
    [ $kind = Team ] && o=$T/harperlinks-ai-team-$b-9x16 || o=$T/harperlinks-ai-team-$b-16x9
    npx remotion render src/index.ts $kind-$b $T/raw.mp4 --log=error --timeout=240000 --concurrency=2 --crf=16
    npx remotion render src/index.ts $kind-$b $T/raw.wav --codec=wav --log=error --timeout=240000
    I=$(ffmpeg -nostats -i $T/raw.wav -af ebur128 -f null - 2>&1 | grep -E "^\s+I:" | awk '{print $2}')
    G=$(python3 -c "print(round(-15.5-($I),2))")
    ffmpeg -y -loglevel error -i $T/raw.mp4 -i $T/raw.wav -map 0:v -map 1:a -c:v copy -af "volume=${G}dB,alimiter=limit=0.7:attack=1:release=40:level=disabled" -ar 48000 -c:a aac -b:a 256k -shortest $o.mp4
    npx remotion still src/index.ts $kind-$b $o-cover.png --frame=0 --log=error
    echo "done $o gain=$G"
  done
done
rm -f $T/raw.mp4 $T/raw.wav
