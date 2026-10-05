#!/bin/sh
# Regenerates tests/assets/sample-mixed-audio.mkv — the audio proxy test
# asset (AGENTS.md roadmap 5.6, the audio proxy slice): the h264 clip of
# sample-h264.mp4 with TWO audio tracks — eng (default) in AC-3, a codec the
# Preview's Chromium can't decode, so it plays through an audio proxy, and
# jpn in AAC, which the element plays itself (the one entry its
# `audioTracks` list holds). Steady tones, 440 Hz and 660 Hz. Needs a local
# ffmpeg (a dev tool, never an app dependency):
#
#   npm run assets:mixed-audio && npm run fixtures:capture
set -eu
cd "$(dirname "$0")/.."
FFMPEG="${FFMPEG:-ffmpeg}"

"$FFMPEG" -y -v error \
  -i tests/assets/sample-h264.mp4 \
  -f lavfi -t 6 -i "sine=frequency=440:sample_rate=48000" \
  -f lavfi -t 6 -i "sine=frequency=660:sample_rate=48000" \
  -map 0:v:0 -map 1:a:0 -map 2:a:0 \
  -c:v copy \
  -c:a:0 ac3 -b:a:0 64k -ac:a:0 2 \
  -c:a:1 aac -b:a:1 32k -ac:a:1 1 \
  -metadata:s:a:0 language=eng -metadata:s:a:0 title=English \
  -metadata:s:a:1 language=jpn -metadata:s:a:1 title=Japanese \
  -disposition:a:0 default -disposition:a:1 0 \
  tests/assets/sample-mixed-audio.mkv
echo "wrote tests/assets/sample-mixed-audio.mkv"
