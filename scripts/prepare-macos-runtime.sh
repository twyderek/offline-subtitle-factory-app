#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
TOOLS_DIR="${OFFLINE_SUBTITLE_TOOLS_DIR:-$APP_DIR/tools}"
DOWNLOADS_DIR="$TOOLS_DIR/_downloads"
WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/osf-macos-runtime.XXXXXX")"

FFMPEG_RELEASE="https://ffmpeg.martin-riedl.de/download/macos/arm64/1783011502_8.1.2"
FFMPEG_ZIP_SHA256="ef1aa60006c7b77ce170c1608c08d8e4ba1c30c5746f2ac986ded932d0ac2c3c"
FFPROBE_ZIP_SHA256="c39787f4af7a3932502d2d48db6f6feaaa836b48a73ef78c32cc3285df61dfaf"
WHISPER_REPOSITORY="https://github.com/ggml-org/whisper.cpp.git"
WHISPER_COMMIT="f049fff95a089aa9969deb009cdd4892b3e74916"
MODEL_URL="https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-tiny.bin?download=true"
MODEL_SHA256="be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21"

cleanup() {
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

fail() {
  echo "[runtime] $*" >&2
  exit 1
}

download_verified() {
  local name="$1" url="$2" expected="$3" destination="$4"
  mkdir -p "$(dirname "$destination")"
  if [[ -f "$destination" ]]; then
    local cached
    cached="$(shasum -a 256 "$destination" | awk '{print $1}')"
    [[ "$cached" == "$expected" ]] || fail "$name cache hash mismatch; refusing to overwrite existing data."
    return
  fi
  local partial="$destination.partial"
  curl --fail --location --retry 3 --retry-connrefused --silent --show-error "$url" --output "$partial"
  local actual
  actual="$(shasum -a 256 "$partial" | awk '{print $1}')"
  if [[ "$actual" != "$expected" ]]; then
    rm -f "$partial"
    fail "$name SHA-256 mismatch. Expected $expected, got $actual"
  fi
  mv "$partial" "$destination"
}

install_verified_file() {
  local source="$1" destination="$2" expected="$3" mode="${4:-755}"
  mkdir -p "$(dirname "$destination")"
  local actual
  actual="$(shasum -a 256 "$source" | awk '{print $1}')"
  [[ "$actual" == "$expected" ]] || fail "Prepared runtime hash mismatch for $(basename "$destination")."
  if [[ -f "$destination" ]]; then
    local existing
    existing="$(shasum -a 256 "$destination" | awk '{print $1}')"
    [[ "$existing" == "$expected" ]] || fail "Existing runtime differs at $destination; refusing to overwrite it."
    return
  fi
  install -m "$mode" "$source" "$destination"
}

copy_if_same_or_missing() {
  local source="$1" destination="$2"
  mkdir -p "$(dirname "$destination")"
  if [[ -e "$destination" ]]; then
    cmp -s "$source" "$destination" || fail "Existing runtime notice differs at $destination; refusing to overwrite it."
    return
  fi
  cp "$source" "$destination"
}

[[ "$(uname -s)" == "Darwin" ]] || fail "macOS is required."
[[ "$(uname -m)" == "arm64" ]] || fail "Apple Silicon arm64 is required."
command -v cmake >/dev/null || fail "CMake is required to build the pinned whisper.cpp source."
command -v git >/dev/null || fail "Git is required to fetch the pinned whisper.cpp source."
command -v curl >/dev/null || fail "curl is required to prepare runtime downloads."

mkdir -p "$DOWNLOADS_DIR"
download_verified "FFmpeg 8.1.2 arm64 ZIP" "$FFMPEG_RELEASE/ffmpeg.zip" "$FFMPEG_ZIP_SHA256" "$DOWNLOADS_DIR/ffmpeg-macos-arm64-8.1.2.zip"
download_verified "FFprobe 8.1.2 arm64 ZIP" "$FFMPEG_RELEASE/ffprobe.zip" "$FFPROBE_ZIP_SHA256" "$DOWNLOADS_DIR/ffprobe-macos-arm64-8.1.2.zip"
download_verified "Whisper tiny multilingual model" "$MODEL_URL" "$MODEL_SHA256" "$DOWNLOADS_DIR/ggml-tiny.bin"

unzip -tqq "$DOWNLOADS_DIR/ffmpeg-macos-arm64-8.1.2.zip" || fail "FFmpeg archive integrity check failed."
unzip -tqq "$DOWNLOADS_DIR/ffprobe-macos-arm64-8.1.2.zip" || fail "FFprobe archive integrity check failed."
unzip -p "$DOWNLOADS_DIR/ffmpeg-macos-arm64-8.1.2.zip" ffmpeg > "$WORK_DIR/ffmpeg"
unzip -p "$DOWNLOADS_DIR/ffprobe-macos-arm64-8.1.2.zip" ffprobe > "$WORK_DIR/ffprobe"
chmod 755 "$WORK_DIR/ffmpeg" "$WORK_DIR/ffprobe"

mkdir -p "$WORK_DIR/whisper-source"
git -C "$WORK_DIR/whisper-source" init --quiet
git -C "$WORK_DIR/whisper-source" remote add origin "$WHISPER_REPOSITORY"
git -C "$WORK_DIR/whisper-source" fetch --quiet --depth 1 origin "$WHISPER_COMMIT"
git -C "$WORK_DIR/whisper-source" checkout --quiet --detach FETCH_HEAD
[[ "$(git -C "$WORK_DIR/whisper-source" rev-parse HEAD)" == "$WHISPER_COMMIT" ]] || fail "whisper.cpp source commit mismatch."
cmake -S "$WORK_DIR/whisper-source" -B "$WORK_DIR/whisper-build" \
  -DCMAKE_BUILD_TYPE=Release \
  -DBUILD_SHARED_LIBS=OFF \
  -DWHISPER_BUILD_TESTS=OFF \
  -DWHISPER_BUILD_EXAMPLES=ON \
  -DWHISPER_BUILD_SERVER=OFF \
  -DGGML_METAL=ON \
  -DGGML_ACCELERATE=ON \
  -DGGML_NATIVE=OFF
cmake --build "$WORK_DIR/whisper-build" --config Release --target whisper-cli --parallel 3
WHISPER_CLI="$WORK_DIR/whisper-build/bin/whisper-cli"
[[ -x "$WHISPER_CLI" ]] || fail "Pinned whisper.cpp build did not produce whisper-cli."
"$WHISPER_CLI" --version | grep -F "1.9.1" >/dev/null || fail "Built whisper.cpp version is not 1.9.1."

install_verified_file "$WORK_DIR/ffmpeg" "$TOOLS_DIR/ffmpeg/bin/ffmpeg" "$(shasum -a 256 "$WORK_DIR/ffmpeg" | awk '{print $1}')"
install_verified_file "$WORK_DIR/ffprobe" "$TOOLS_DIR/ffmpeg/bin/ffprobe" "$(shasum -a 256 "$WORK_DIR/ffprobe" | awk '{print $1}')"
install_verified_file "$WHISPER_CLI" "$TOOLS_DIR/whisper-cpp/whisper-cli" "$(shasum -a 256 "$WHISPER_CLI" | awk '{print $1}')"
install_verified_file "$DOWNLOADS_DIR/ggml-tiny.bin" "$TOOLS_DIR/whisper-models/ggml-tiny.bin" "$MODEL_SHA256" 644
copy_if_same_or_missing "$APP_DIR/runtime-assets/macos/FFmpeg-LICENSE.txt" "$TOOLS_DIR/ffmpeg/LICENSE-macos"
copy_if_same_or_missing "$APP_DIR/runtime-assets/macos/FFmpeg-README.txt" "$TOOLS_DIR/ffmpeg/README-macos.txt"
copy_if_same_or_missing "$WORK_DIR/whisper-source/LICENSE" "$TOOLS_DIR/whisper-cpp/LICENSE"

OFFLINE_SUBTITLE_TOOLS_DIR="$TOOLS_DIR" node "$SCRIPT_DIR/write-runtime-manifest.mjs" --target=darwin-arm64
OFFLINE_SUBTITLE_TOOLS_DIR="$TOOLS_DIR" node "$SCRIPT_DIR/verify-runtime-package.mjs" --target=darwin-arm64
echo "[runtime] Prepared macOS arm64 runtime in $TOOLS_DIR"
