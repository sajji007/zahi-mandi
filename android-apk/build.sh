#!/bin/bash
# Builds the Android app without Android Studio (Ubuntu: apt install aapt apksigner zipalign dalvik-exchange libandroid-23-java).
#   KEYSTORE=key.jks KEYPASS=... android-apk/build.sh <version number> [site address]
# Without a site address the test version is packed inside and the app works without internet.
set -e
cd "$(dirname "$0")/.."
CODE=${1:?version number}; SITE=${2:-}; B=$(mktemp -d); JAR=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}; OUT=${OUT:-ZahiMandi-v1.0.$CODE${SITE:+-live}.apk}
mkdir -p "$B/assets/www" "$B/gen" "$B/cls"; printf '%s' "$SITE" > "$B/assets/site.txt"
if [ -z "$SITE" ]; then
  node preview/build.mjs; cp -r dist-preview/* "$B/assets/www/"; mkdir "$B/assets/www/fonts"; cp android-apk/fonts/* "$B/assets/www/fonts/"
  sed -i 's#<link rel="stylesheet" href="https://fonts.googleapis.com[^>]*>#<link rel="stylesheet" href="fonts/fonts.css">#' "$B/assets/www/index.html"; grep -q 'fonts/fonts.css' "$B/assets/www/index.html"
fi
aapt package -f -m -J "$B/gen" -M android-apk/AndroidManifest.xml -S android-apk/res -A "$B/assets" -I "$JAR" --min-sdk-version 23 --target-sdk-version 34 --version-code "$CODE" --version-name "1.0.$CODE" -0 arsc -F "$B/a.apk"
javac -nowarn -source 8 -target 8 -bootclasspath "$JAR" -d "$B/cls" $(find "$B/gen" android-apk/src -name '*.java') 2>&1 | grep -v -E 'warning|Picked up|^Note' || true
test -f "$B/cls/pk/zahi/mandi/Main.class"
dalvik-exchange --dex --min-sdk-version=23 --output="$B/classes.dex" "$B/cls"
(cd "$B" && aapt add a.apk classes.dex >/dev/null)
zipalign -f 4 "$B/a.apk" "$B/b.apk"
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYPASS --out "$OUT" "$B/b.apk"
rm -f "$OUT.idsig"; rm -rf "$B"; echo "$OUT"
