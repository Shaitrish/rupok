#!/usr/bin/env bash
# Build the Rupok APK: the built web board (apps/board/dist) in a small WebView
# app. Needs the Android SDK and a JDK (17+); no Gradle, NDK or Rust.
#
#   apps/android/build.sh [dist folder]     -> apps/android/build/Rupok-<version>.apk
#
# Signed with the debug key unless RUPOK_KEYSTORE, RUPOK_KEY_ALIAS and
# RUPOK_KEYSTORE_PASS are set. RUPOK_DEBUG=1: inspectable, for tests. An APK signed with another key cannot update an
# installed one: the teacher would have to uninstall first.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
dist=$(cd "${1:-$here/../board/dist}" && pwd)
sdk=${ANDROID_HOME:?set ANDROID_HOME to the Android SDK}
tools=$(ls -d "$sdk"/build-tools/* | sort -V | tail -1)
jar=$(ls "$sdk"/platforms/android-3[4-9]*/android.jar | sort -V | tail -1)
min=24 # Android 7: createWebMessageChannel, ServiceWorkerController
# ponytail: 34 keeps the classic full-screen window flags; Play needs newer,
# and then edge-to-edge insets.
target=34

version=$(sed -E 's/.*"version":"([0-9.]+)".*/\1/' "$dist/version.json")
IFS=. read -r a b c <<<"$version"
code=$((a * 1000000 + b * 1000 + c))

out=$here/build
rm -rf "${here:?}/build"
mkdir -p "$out"/{assets/www,classes,res/mipmap-xxxhdpi,res/drawable-nodpi}

# Only the board; the website's own pages stay on the web. Not sw.js and
# version.json: those must come from rupok.app, or the board never updates.
cp -r "$dist"/{board,assets,rupoklib,narration,presets,sfx} "$out/assets/www/"
cp "$dist"/{manifest.webmanifest,favicon.svg,icon-192.png,icon-512.png,icon-maskable-512.png,apple-touch-icon.png} "$out/assets/www/"
cp "$here/shell.js" "$out/assets/"
cp -r "$here/res/." "$out/res/"
cp "$dist/icon-192.png" "$out/res/mipmap-xxxhdpi/icon.png"
cp "$dist/icon-maskable-512.png" "$out/res/drawable-nodpi/icon_maskable.png"

"$tools/aapt2" compile --dir "$out/res" -o "$out/res.zip"
"$tools/aapt2" link -o "$out/unsigned.apk" -I "$jar" --manifest "$here/AndroidManifest.xml" -A "$out/assets" \
  --java "$out/gen" --min-sdk-version $min --target-sdk-version $target \
  --version-code "$code" --version-name "$version" ${RUPOK_DEBUG:+--debug-mode} "$out/res.zip"
javac -nowarn -Xlint:-options -Xlint:-deprecation -source 17 -target 17 -encoding UTF-8 -classpath "$jar" -d "$out/classes" \
  $(find "$here/src" "$out/gen" -name '*.java')
"$tools/d8" --release --min-api $min --lib "$jar" --output "$out" $(find "$out/classes" -name '*.class')
(cd "$out" && zip -q unsigned.apk classes.dex)
"$tools/zipalign" -p 4 "$out/unsigned.apk" "$out/aligned.apk"
"$tools/apksigner" sign --ks "${RUPOK_KEYSTORE:-$HOME/.android/debug.keystore}" \
  --ks-key-alias "${RUPOK_KEY_ALIAS:-androiddebugkey}" --ks-pass "pass:${RUPOK_KEYSTORE_PASS:-android}" \
  --v4-signing-enabled false --out "$out/Rupok-$version.apk" "$out/aligned.apk"
"$tools/apksigner" verify "$out/Rupok-$version.apk"
ls -lh "$out/Rupok-$version.apk"
