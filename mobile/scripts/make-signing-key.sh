#!/usr/bin/env bash
# Make the key every released APK is signed with, once, and give it to GitHub.
#
#   mobile/scripts/make-signing-key.sh <folder>                 make the key there
#   mobile/scripts/make-signing-key.sh <folder> --set-secrets   add it to the repo's secrets
#
# Android only installs an update signed with the same key. Lose it and every phone has to
# uninstall trace and pair again, so keep a copy of the folder somewhere safe, off this PC.
set -euo pipefail
umask 077

folder="${1:?Say which folder to keep the key in}" action="${2:-}"
keystore="$folder/trace-android.p12" password_file="$folder/trace-android-password.txt"
alias=trace

if [ "$action" = --set-secrets ]; then
  if [ ! -f "$keystore" ] || [ ! -f "$password_file" ]; then
    echo "No key in $folder: make it first, without --set-secrets." >&2
    exit 1
  fi
  # Through stdin: an argument would be readable by other processes.
  base64 < "$keystore" | tr -d '\r\n' | gh secret set ANDROID_KEYSTORE_BASE64
  tr -d '\r\n' < "$password_file" | gh secret set ANDROID_KEYSTORE_PASSWORD
  tr -d '\r\n' < "$password_file" | gh secret set ANDROID_KEY_PASSWORD
  printf '%s' "$alias" | gh secret set ANDROID_KEY_ALIAS
  echo "Added. The next release has a signed APK."
  exit 0
elif [ -n "$action" ]; then
  echo "Unknown option $action" >&2
  exit 2
fi

if [ -e "$keystore" ] || [ -e "$password_file" ]; then
  echo "There's already a key in $folder. Not replacing it." >&2
  exit 1
fi
mkdir -p "$folder"
if git -C "$folder" rev-parse --is-inside-work-tree > /dev/null 2>&1; then
  echo "$folder is in a git repository: choose one that can't be committed." >&2
  rmdir "$folder" 2> /dev/null || true # if it was only just made
  exit 1
fi

# One password for both: this kind of keystore can't have a different one for its key.
KEY_PASSWORD="$(head -c 24 /dev/urandom | base64 | tr '+/' '-_' | tr -d '\r\n')"
export KEY_PASSWORD
printf '%s\n' "$KEY_PASSWORD" > "$password_file"
keytool -genkeypair -keystore "$keystore" -storetype PKCS12 -alias "$alias" \
  -keyalg RSA -keysize 4096 -validity 18250 -dname "CN=trace" \
  -storepass:env KEY_PASSWORD -keypass:env KEY_PASSWORD
echo "Made $keystore, with its password in $password_file."
echo "Back both up, then run this again with --set-secrets."
