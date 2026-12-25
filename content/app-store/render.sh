#!/usr/bin/env bash
# Render panel App Store: ./render.sh iphone|iphone-large|ipad [folder hasil]   (butuh Google Chrome dan internet untuk font)
# iphone = 6,1/6,3 inci (wajib), iphone-large = 6,9 inci (opsional), ipad = 13 inci (wajib). Dua ukuran iPhone memakai raw/iphone-*.png.
set -e; cd "$(dirname "$0")"
name=$1; out=${2:-out}; case $name in iphone) size=1206,2622;; iphone-large) size=1320,2868;; ipad) size=2064,2752;; *) echo "iphone, iphone-large atau ipad"; exit 1;; esac
chrome=${CHROME:-"/c/Program Files/Google/Chrome/Application/chrome.exe"}; here=$(pwd -W 2>/dev/null || pwd); tmp=$(mktemp -d)
tmpw=$(cygpath -m "$tmp" 2>/dev/null || echo "$tmp"); mkdir -p "$out"; outw=$(cd "$out" && (pwd -W 2>/dev/null || pwd))
n=$(grep -c "shot:" panels.js)
for i in $(seq 0 $((n - 1))); do
  "$chrome" --headless=new --user-data-dir="$tmpw/$i" --hide-scrollbars --allow-file-access-from-files --force-device-scale-factor=1 --window-size=$size --virtual-time-budget=9000 --screenshot="$outw/$name-$((i + 1)).png" "file:///$here/panel.html?d=${name%-large}&i=$i" 2>/dev/null &
done; wait; rm -rf "$tmp"; ls "$out" | grep "^$name-[0-9]"
