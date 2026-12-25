#!/usr/bin/env bash
# Render panel App Store: ./render.sh iphone|ipad [folder hasil]   (butuh Google Chrome dan internet untuk font)
set -e; cd "$(dirname "$0")"
d=$1; out=${2:-out}; case $d in iphone) size=1320,2868;; ipad) size=2064,2752;; *) echo "iphone atau ipad"; exit 1;; esac
chrome=${CHROME:-"/c/Program Files/Google/Chrome/Application/chrome.exe"}; here=$(pwd -W 2>/dev/null || pwd); tmp=$(mktemp -d)
tmpw=$(cygpath -m "$tmp" 2>/dev/null || echo "$tmp"); mkdir -p "$out"; outw=$(cd "$out" && (pwd -W 2>/dev/null || pwd))
n=$(grep -c "shot:" panels.js)
for i in $(seq 0 $((n - 1))); do
  "$chrome" --headless=new --user-data-dir="$tmpw/$i" --hide-scrollbars --allow-file-access-from-files --force-device-scale-factor=1 --window-size=$size --virtual-time-budget=9000 --screenshot="$outw/$d-$((i + 1)).png" "file:///$here/panel.html?d=$d&i=$i${IMG:+&img=$IMG}" 2>/dev/null &
done; wait; rm -rf "$tmp"; ls "$out" | grep "^$d-"
