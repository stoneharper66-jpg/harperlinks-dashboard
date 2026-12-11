#!/usr/bin/env bash
# QA gate — a video only ships if every line says OK.
# usage: tools/qa.sh file.mp4 [file2.mp4 ...]
for f in "$@"; do
  r=$(ffprobe -v error -select_streams v -show_entries stream=width,height,r_frame_rate -of csv=p=0 "$f")
  d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f")
  ad=$(ffprobe -v error -select_streams a -show_entries stream=duration -of csv=p=0 "$f")
  L=$(ffmpeg -nostats -i "$f" -af ebur128=peak=true -f null - 2>&1 | awk '/^ +I:/{i=$2} /^ +Peak:/{p=$2} END{print i, p}')
  dark=$(ffmpeg -loglevel error -i "$f" -vf "fps=30,signalstats,metadata=print:key=lavfi.signalstats.YMAX:file=-" -f null - | grep YMAX | awk -F= '$2<40' | wc -l)
  echo "$f"
  echo "  size/fps   $r            (want 1080,1920,60/1 or 1920,1080,60/1)"
  echo "  duration   video ${d}s audio ${ad}s   (audio must run to the end)"
  echo "  loudness   I/peak $L     (want I -14..-16.5 LUFS, peak <= -1.5 dBFS)"
  echo "  blank fr   $dark          (want 0, except an intentional fade-from-black)"
done
# Also: transcribe narrated videos with faster-whisper (small.en) and compare to the script;
# render a 1-fps contact sheet and LOOK at it:  ffmpeg -i f.mp4 -vf "fps=1,scale=270:-1,tile=9x2" -frames:v 1 sheet.png
