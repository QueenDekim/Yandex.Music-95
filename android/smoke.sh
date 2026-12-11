#!/usr/bin/env bash
set -euo pipefail

apk=(dist/*-android.apk)
adb install "${apk[0]}"
adb shell am start -W -n org.cldos.yandexmusic95/.MainActivity
for attempt in {1..12}; do
  if adb shell uiautomator dump /sdcard/y95.xml >/dev/null 2>&1 &&
      adb shell cat /sdcard/y95.xml | grep -q 'Sign in with Yandex'; then
    echo 'Android player reached the sign-in screen through the local music service'
    exit 0
  fi
  sleep 3
done
adb shell cat /sdcard/y95.xml || true
adb logcat -d -s YandexMusic95 AndroidRuntime chromium || true
exit 1
