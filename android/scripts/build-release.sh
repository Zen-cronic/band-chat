#!/usr/bin/env bash
# Builds the signed release APK. The keystore and its password stay outside the repository:
#   BANDCHAT_KEYSTORE           path to the .jks (default: ../../band-chat/.local/bandchat-release.jks next to this checkout)
#   BANDCHAT_KEYSTORE_PASSWORD  read from the macOS Keychain item "bandchat-release-keystore" when not set
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
: "${BANDCHAT_KEYSTORE:=$(cd "$here/../.." && pwd)/band-chat/.local/bandchat-release.jks}"
if [ -z "${BANDCHAT_KEYSTORE_PASSWORD:-}" ]; then
  BANDCHAT_KEYSTORE_PASSWORD="$(security find-generic-password -a bandchat-release -s bandchat-release-keystore -w)"
fi
export BANDCHAT_KEYSTORE BANDCHAT_KEYSTORE_PASSWORD
cd "$here"
: "${ANDROID_HOME:=$HOME/Library/Android/sdk}"
export ANDROID_HOME
./gradlew :app:testDebugUnitTest :app:assembleRelease
apk="$here/app/build/outputs/apk/release/app-release.apk"
"$ANDROID_HOME/build-tools/$(ls "$ANDROID_HOME/build-tools" | sort -V | tail -1)/apksigner" verify --print-certs "$apk" | grep -E "SHA-256|Signer #1 certificate DN"
echo "$apk"
