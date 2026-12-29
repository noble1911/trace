#!/usr/bin/env bash
# Sign an unsigned release APK and check the signature. Separate from the build, so the
# key is never there while npm, Cargo and Gradle run other people's code.
#
#   mobile/scripts/sign-apk.sh <unsigned.apk> <signed.apk>
#
# Needs ANDROID_HOME, and the key in ANDROID_KEYSTORE (a file), ANDROID_KEYSTORE_PASSWORD,
# ANDROID_KEY_ALIAS and ANDROID_KEY_PASSWORD.
set -euo pipefail

unsigned="$1" signed="$2"
: "${ANDROID_KEYSTORE:?}" "${ANDROID_KEYSTORE_PASSWORD:?}" "${ANDROID_KEY_ALIAS:?}" "${ANDROID_KEY_PASSWORD:?}"
# The jar rather than its wrapper: that's a .bat on Windows, which Git Bash can't pass paths to.
# shellcheck source=mobile/scripts/android-tools.sh
. "$(dirname "$0")/android-tools.sh"
apksigner="$(build_tools)/lib/apksigner.jar"

# `env:` keeps the passwords out of the command line, where other processes could read them.
java -jar "$apksigner" sign \
  --ks "$ANDROID_KEYSTORE" --ks-key-alias "$ANDROID_KEY_ALIAS" \
  --ks-pass env:ANDROID_KEYSTORE_PASSWORD --key-pass env:ANDROID_KEY_PASSWORD \
  --v4-signing-enabled false --out "$signed" "$unsigned"
java -jar "$apksigner" verify --verbose --print-certs "$signed"
