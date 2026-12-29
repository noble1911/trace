#!/usr/bin/env bash
# The number Android compares to decide whether an APK is newer, from a release's version.
#
#   mobile/scripts/version-code.sh 1.2.3          -> 100200399
#   mobile/scripts/version-code.sh 1.2.3-beta.4   -> 100200304
#
# Two digits for the pre-release, 99 for the release itself, so 1.2.3 installs over its
# betas. Tauri's own number has no room for those: it gives them all the same one.
set -euo pipefail

if ! [[ "${1:-}" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)(-([0-9A-Za-z.-]+))?(\+[0-9A-Za-z.-]+)?$ ]]; then
  echo "Not a version: '${1:-}'" >&2
  exit 1
fi
# 10# because a leading zero would otherwise mean octal.
major=$((10#${BASH_REMATCH[1]})) minor=$((10#${BASH_REMATCH[2]})) patch=$((10#${BASH_REMATCH[3]}))
pre="${BASH_REMATCH[5]}"

stage=99
if [ -n "$pre" ]; then
  stage=0
  if [[ "$pre" =~ ([0-9]+)$ ]]; then stage=$((10#${BASH_REMATCH[1]})); fi
  if [ "$stage" -gt 98 ]; then stage=98; fi
fi
# Past these the number would collide with another version's, or be over Android's limit.
if [ "$major" -gt 20 ] || [ "$minor" -gt 999 ] || [ "$patch" -gt 999 ]; then
  echo "Version $1 is too big for an Android version code" >&2
  exit 1
fi
echo $(((major * 1000000 + minor * 1000 + patch) * 100 + stage))
