#!/usr/bin/env bash
# Check that a release APK still has what is only ever looked up by name: a release
# removes or renames whatever nothing seems to use, and a name that has gone is a crash
# at launch, not a build error.
#
#   mobile/scripts/check-apk.sh <apk> [version]
#
# Needs ANDROID_HOME. With a version, also checks the APK says it's that one.
set -euo pipefail

apk="$1" version="${2:-}"
# shellcheck source=mobile/scripts/android-tools.sh
. "$(dirname "$0")/android-tools.sh"
tools="$(build_tools)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# Kept in a file: piped, `grep -q` would stop reading early and fail the dump.
unzip -q "$apk" 'classes*.dex' 'lib/*/libtrace_mobile_lib.so' -d "$work"
for dex in "$work"/classes*.dex; do
  "$tools/dexdump" "$dex"
done | awk '
  /Class descriptor/ { split($0, part, "\047"); class = part[2] }
  /^      name  / { split($0, part, "\047"); name = part[2] }
  /^      type  / { split($0, part, "\047"); print class "." name part[2] }
' > "$work/members"

missing=0
has() {
  if ! grep -qF -- "$1" "$work/members"; then
    echo "Missing from the APK: $1" >&2
    missing=1
  fi
}

# The names come from the source, so a new one is checked without being added here.
app="$(dirname "$0")/../src-tauri"
kotlin="$app/gen/android/app/src/main/java/com/obsidianos/trace/mobile"
package='Lcom/obsidianos/trace/mobile'
# Rust's own functions, that `Link` declares.
natives="$(grep -oE 'Java_com_obsidianos_trace_mobile_Link_[A-Za-z]+' "$app/src/phone.rs" | sed 's/.*_//' | sort -u)"
# `Link`'s methods: Rust calls them, and nothing in Kotlin does.
called="$(grep -A 1 '@JvmStatic' "$kotlin/Link.kt" | grep -oE 'fun [A-Za-z]+' | cut -d ' ' -f 2)"
# What Tauri finds by its annotation: commands, and the classes their arguments are read into.
commands="$(grep -A 1 '@Command' "$kotlin/TracePlugin.kt" | grep -oE 'fun [A-Za-z]+' | cut -d ' ' -f 2)"
arguments="$(grep -A 1 '^@InvokeArg' "$kotlin/TracePlugin.kt" | grep -oE 'class [A-Za-z]+' | cut -d ' ' -f 2)"
if [ -z "$natives" ] || [ -z "$called" ] || [ -z "$commands" ] || [ -z "$arguments" ]; then
  echo "Couldn't read the names to look for from the source" >&2
  exit 1
fi

for name in $natives $called; do has "$package/Link;.$name("; done
for name in $commands; do has "$package/TracePlugin;.$name(Lapp/tauri/plugin/Invoke;)V"; done
for name in $arguments; do has "$package/$name;.<init>()V"; done
has 'Lapp/tauri/barcodescanner/BarcodeScannerPlugin;.scan('
has 'Lapp/tauri/clipboard/ClipboardPlugin;.writeText('
has 'Lapp/tauri/opener/OpenerPlugin;.open('

for lib in "$work"/lib/*/libtrace_mobile_lib.so; do
  for name in $natives; do
    if ! grep -qa "Java_com_obsidianos_trace_mobile_Link_$name" "$lib"; then
      echo "Missing from the library: Link.$name" >&2
      missing=1
    fi
  done
done

if [ -n "$version" ]; then
  code="$(bash "$(dirname "$0")/version-code.sh" "$version")"
  "$tools/aapt2" dump badging "$apk" > "$work/badging"
  if ! grep -q "versionCode='$code' versionName='$version'" "$work/badging"; then
    echo "The APK isn't version $version ($code): $(head -n 1 "$work/badging")" >&2
    missing=1
  fi
fi
if [ "$missing" != 0 ]; then exit 1; fi
# shellcheck disable=SC2086 # one line of names
echo "The APK has everything that's looked up by name:" $natives $called $commands $arguments
