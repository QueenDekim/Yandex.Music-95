#!/usr/bin/env bash
set -euo pipefail

apk=(dist/*-android.apk)
adb install "${apk[0]}"
adb shell am start -W -n org.cldos.yandexmusic95/.MainActivity

button() {
  for attempt in {1..9}; do
    adb shell uiautomator dump /sdcard/y95.xml >/dev/null 2>&1 || continue
    if point=$(adb shell cat /sdcard/y95.xml | python -c '
import re, sys, xml.etree.ElementTree as ET
name = sys.argv[1]
for node in ET.parse(sys.stdin).iter("node"):
    if name in (node.get("text"), node.get("content-desc")):
        x1, y1, x2, y2 = map(int, re.findall(r"\d+", node.get("bounds")))
        if x2 > x1 and y2 > y1:
            print((x1+x2)//2, (y1+y2)//2)
            break
else:
    sys.exit(1)
' "$1"); then
      read -r x y <<< "$point"
      adb shell input tap "$x" "$y"
      return
    fi
    sleep 2
  done
  printf 'Could not find %s\n' "$1" >&2
  adb shell cat /sdcard/y95.xml | sed -E 's/(text|content-desc)="[[:alnum:]-]{6,24}"/\1="[redacted]"/g' >&2
  return 1
}

button 'Sign in with Yandex'
button 'Open Yandex ID'
for attempt in {1..6}; do
  top=$(adb shell dumpsys activity activities | sed -n '/topResumedActivity/p')
  if [[ -n "$top" && "$top" != *org.cldos.yandexmusic95* ]]; then
    echo 'Android obtained a live Yandex device code and opened Android’s browser'
    exit 0
  fi
  sleep 2
done
echo 'Yandex verification did not open outside the app' >&2
exit 1
