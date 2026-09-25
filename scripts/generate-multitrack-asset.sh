#!/bin/sh
# Regenerates tests/assets/sample-multitrack.mkv — the probe test asset
# (AGENTS.md roadmap 3.11/5.6): the h264 clip of sample-h264.mp4 with two
# synthesized audio tracks — beeps with silences, so the timeline's waveform
# visibly follows the audio: eng (default) a 440 Hz tone 1 s on / 0.5 s off,
# jpn a quieter 660 Hz tone 0.5 s on / 1 s off — three SRT subtitle tracks
# (eng, default — its last cue italic, to exercise the inline tags; jpn; a
# forced eng) and a PNG cover attachment (which
# Matroska exposes as an `attached_pic` video stream). Needs a local ffmpeg
# (a dev tool, never an app dependency):
#
#   npm run assets:multitrack && npm run fixtures:capture
set -eu
cd "$(dirname "$0")/.."
FFMPEG="${FFMPEG:-ffmpeg}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

cat > "$work/eng.srt" <<'SRT'
1
00:00:00,500 --> 00:00:02,000
Where are we?

2
00:00:02,500 --> 00:00:04,000
Quiet. Someone's coming.

3
00:00:04,500 --> 00:00:05,800
<i>Run!</i>
SRT
cat > "$work/jpn.srt" <<'SRT'
1
00:00:00,500 --> 00:00:02,000
ここはどこだ？

2
00:00:02,500 --> 00:00:04,000
静かに。誰か来る。

3
00:00:04,500 --> 00:00:05,800
走れ！
SRT
cat > "$work/forced.srt" <<'SRT'
1
00:00:04,500 --> 00:00:05,800
[sign: EXIT]
SRT

"$FFMPEG" -y -v error -f lavfi -i "color=c=0x7cb342:s=16x16:d=1" -frames:v 1 "$work/cover.png"
"$FFMPEG" -y -v error \
  -i tests/assets/sample-h264.mp4 \
  -f lavfi -t 6 -i "aevalsrc=exprs='0.6*sin(440*2*PI*t)*lt(mod(t\,1.5)\,1)':s=44100" \
  -f lavfi -t 6 -i "aevalsrc=exprs='0.4*sin(660*2*PI*t)*lt(mod(t\,1.5)\,0.5)':s=44100" \
  -i "$work/eng.srt" -i "$work/jpn.srt" -i "$work/forced.srt" \
  -attach "$work/cover.png" -metadata:s:t:0 mimetype=image/png -metadata:s:t:0 filename=cover.png \
  -map 0:v:0 -map 1:a:0 -map 2:a:0 -map 3:s:0 -map 4:s:0 -map 5:s:0 \
  -c:v copy -c:a aac -b:a 32k -ac 1 -c:s srt \
  -metadata:s:a:0 language=eng -metadata:s:a:0 title=English \
  -metadata:s:a:1 language=jpn -metadata:s:a:1 title=Japanese \
  -metadata:s:s:0 language=eng -metadata:s:s:0 title=English \
  -metadata:s:s:1 language=jpn -metadata:s:s:1 title=Japanese \
  -metadata:s:s:2 language=eng -metadata:s:s:2 "title=English (forced)" \
  -disposition:a:0 default -disposition:a:1 0 \
  -disposition:s:0 default -disposition:s:1 0 -disposition:s:2 forced \
  tests/assets/sample-multitrack.mkv
echo "wrote tests/assets/sample-multitrack.mkv"
