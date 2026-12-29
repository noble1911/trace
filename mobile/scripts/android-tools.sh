# shellcheck shell=bash
# Sourced by the scripts here that read or sign an APK.

# The newest build-tools folder that isn't a preview.
build_tools() {
  local found
  found="$(find "${ANDROID_HOME:?}/build-tools" -mindepth 1 -maxdepth 1 -type d |
    grep -E '/[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -n 1)"
  if [ -z "$found" ]; then
    echo "No Android build-tools in $ANDROID_HOME" >&2
    return 1
  fi
  echo "$found"
}
