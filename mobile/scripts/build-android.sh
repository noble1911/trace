#!/usr/bin/env bash
# Build the phone app's APK. `tauri android build` links the Rust library into the
# Android project with a symlink, which Windows refuses without Developer Mode, so this
# lets it do everything up to that, then copies the library in and runs Gradle.
#
#   mobile/scripts/build-android.sh [debug|release] [aarch64|x86_64]
#
# Needs ANDROID_HOME and NDK_HOME. A phone is aarch64; an emulator on a PC is x86_64.
# TRACE_MOBILE_VERSION, if set, is the version the app says it is (a release's). A release
# build comes out unsigned: `sign-apk.sh` signs it.
set -euo pipefail
cd "$(dirname "$0")/.."

mode="${1:-debug}" target="${2:-aarch64}"
case "$target" in
  aarch64) triple=aarch64-linux-android abi=arm64-v8a flavor=arm64 ;;
  x86_64) triple=x86_64-linux-android abi=x86_64 flavor=x86_64 ;;
  *) echo "Unknown target $target" >&2; exit 2 ;;
esac
case "$mode" in
  debug) Mode=Debug flag=--debug ;;
  release) Mode=Release flag= ;;
  *) echo "Unknown mode $mode" >&2; exit 2 ;;
esac
Flavor="$(printf '%s' "${flavor:0:1}" | tr '[:lower:]' '[:upper:]')${flavor:1}"

# Gradle has npm run Tauri again, from the repository's root, where it would find the
# desktop app instead. (Not reached on Windows, where the symlink fails first.)
export TAURI_APP_PATH="$PWD/src-tauri"

config='{}'
if [ -n "${TRACE_MOBILE_VERSION:-}" ]; then
  code="$(bash scripts/version-code.sh "$TRACE_MOBILE_VERSION")"
  config="{\"version\":\"$TRACE_MOBILE_VERSION\",\"bundle\":{\"android\":{\"versionCode\":$code}}}"
fi

lib="${CARGO_TARGET_DIR:-src-tauri/target}/$triple/$mode/libtrace_mobile_lib.so"
rm -f "$lib"
log="$(mktemp)"
trap 'rm -f "$log"' EXIT
# shellcheck disable=SC2086 # an empty flag must vanish
if ! npx tauri android build $flag --apk --split-per-abi --target "$target" \
  --config "$config" 2>&1 | tee "$log"; then
  # Only the symlink may fail: anything else left no library, or isn't about links.
  if [ ! -f "$lib" ] || ! grep -qi "symbolic link\|symlink" "$log"; then
    exit 1
  fi
fi

jni="src-tauri/gen/android/app/src/main/jniLibs/$abi"
mkdir -p "$jni"
rm -f "$jni/libtrace_mobile_lib.so"
cp "$lib" "$jni/libtrace_mobile_lib.so"
cd src-tauri/gen/android
bash ./gradlew --console=plain "assemble$Flavor$Mode" -x "rustBuild$Flavor$Mode" \
  -PabiList="$abi" -ParchList="$flavor" -PtargetList="$target"
find "$PWD/app/build/outputs/apk/$flavor/$mode" -name '*.apk'
