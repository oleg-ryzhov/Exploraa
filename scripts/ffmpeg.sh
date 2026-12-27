#!/bin/bash
# Builds the small FFmpeg that Exploraá uses to play formats the built-in player
# can't. It lands in vendor/ffmpeg-<arch>.   scripts/ffmpeg.sh arm64|x64
# LGPL parts only, nothing that can reach the network, and nothing from Homebrew.
set -euo pipefail
VERSION=n8.1.4
COMMIT=b591b1fc0f69af869a2462963b96ef8aeeb456b6
arch=$1
root="$(cd "$(dirname "$0")/.." && pwd)"
out="$root/vendor/ffmpeg-$arch"
[ -x "$out" ] && exit 0
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cd "$work"
git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$VERSION" https://github.com/FFmpeg/FFmpeg.git src
cd src
[ "$(git rev-parse HEAD)" = "$COMMIT" ] || { echo "FFmpeg $VERSION is not the expected source" >&2; exit 1; }

machine=arm64
[ "$arch" = x64 ] && machine=x86_64
target=(--cc="clang -arch $machine -mmacosx-version-min=13.0" --enable-cross-compile --target-os=darwin --arch="$machine" --enable-videotoolbox)
flags=(
  --disable-autodetect --enable-zlib --enable-bzlib --enable-pthreads
  --disable-doc --disable-debug --disable-ffplay --disable-ffprobe --disable-network --disable-avdevice
  --disable-protocols --enable-protocol=file,pipe
  --disable-demuxer=concat,hls,dash,imf,image2,image2pipe,sdp,rtsp
  --disable-encoders --enable-encoder=h264_videotoolbox,aac,png
  --disable-muxers --enable-muxer=mp4,image2pipe
)
./configure "${target[@]}" "${flags[@]}" > configure.log || { tail -30 configure.log ffbuild/config.log; exit 1; }
make -j"$(getconf _NPROCESSORS_ONLN)" ffmpeg > make.log 2>&1 || { tail -40 make.log; exit 1; }
strip ffmpeg
mkdir -p "$root/vendor"
cp COPYING.LGPLv2.1 "$root/vendor/FFMPEG-LICENSE.txt"
mv ffmpeg "$out"
