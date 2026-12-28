#!/usr/bin/env bash
# Builds the Android app from the finished page in dist/ and puts it in android/release, ready to commit.
# Usage: KEYSTORE=path/to/key.keystore KS_PASS=... android/build.sh
# Keep the key outside this repository. An update only installs if it has the same key.
# Needs a JDK (17 or newer) and either the Android SDK (platform 34, build-tools 34 or newer; set ANDROID_HOME), or on Ubuntu:
# apt install aapt apksigner zipalign dalvik-exchange, with PLATFORM set to android-all-14-robolectric-*.jar from Maven Central.
set -euo pipefail
: "${KEYSTORE:?Set KEYSTORE to the path of the key}" "${KS_PASS:?Set KS_PASS to its password}"
here="$(cd "$(dirname "$0")" && pwd)"; out="$here/build"
if [ -d "${ANDROID_HOME:-/none}/build-tools" ]; then
  BT="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)/"; JAR="$ANDROID_HOME/platforms/android-34/android.jar"
  dex() { find "$out/classes" -name '*.class' -exec "${BT}d8" --release --min-api 26 --lib "$JAR" --output "$out/dex" {} +; }
else
  BT=""; JAR="$(realpath "${PLATFORM:?No Android SDK found; set ANDROID_HOME or PLATFORM}")"
  dex() { (cd "$out/classes" && dalvik-exchange --dex --min-sdk-version=26 --output="$out/dex/classes.dex" .); }
fi
version="$(node -p "require('$here/../tool.js').version")"
code="$(node -p "'$version'.split('.').reduce((n, x) => n * 100 + Number(x), 0)")" # 1.2.3 becomes 10203
rm -rf "$out"; mkdir -p "$out/assets" "$out/classes" "$out/dex" "$here/release"
node "$here/../build.js"
cp "$here/../dist/Rain-Window.html" "$out/assets/index.html"
"${BT}aapt2" compile --dir "$here/res" -o "$out/res.zip"
"${BT}aapt2" link -I "$JAR" --manifest "$here/AndroidManifest.xml" -A "$out/assets" -o "$out/raw.apk" \
  --min-sdk-version 26 --target-sdk-version 34 --version-code "$code" --version-name "$version" "$out/res.zip"
javac -nowarn --release 8 -cp "$JAR" -d "$out/classes" "$here"/java/rainwindow/*.java
dex
(cd "$out/dex" && zip -q ../raw.apk classes.dex)
"${BT}zipalign" -f -p 4 "$out/raw.apk" "$out/aligned.apk"
export KS_PASS
"${BT}apksigner" sign --ks "$KEYSTORE" --ks-pass env:KS_PASS --out "$here/release/Rain-Window.apk" "$out/aligned.apk"
rm -f "$here"/release/*.idsig
"${BT}apksigner" verify --print-certs "$here/release/Rain-Window.apk"
printf '{"version":"%s","code":%s,"sha256":"%s"}\n' "$version" "$code" "$(sha256sum "$here/release/Rain-Window.apk" | cut -d' ' -f1)" > "$here/release/android.json"
cat "$here/release/android.json"
