#!/usr/bin/env bash
# Render panel App Store: ./render.sh iphone|iphone-large|ipad|store [folder hasil]   (butuh Google Chrome dan internet untuk font)
# store = header.png (halaman app) dan search.png (hasil pencarian) dari art.html. Lainnya panel screenshot dari panel.html:
# iphone = 6,1/6,3 inci (wajib), iphone-large = 6,9 inci (opsional), ipad = 13 inci (wajib). Dua ukuran iPhone memakai raw/iphone-*.png.
set -e; cd "$(dirname "$0")"
name=$1; out=${2:-out}; case $name in iphone) size=1206,2622;; iphone-large) size=1320,2868;; ipad) size=2064,2752;; store) ;; *) echo "iphone, iphone-large, ipad atau store"; exit 1;; esac
chrome=${CHROME:-"/c/Program Files/Google/Chrome/Application/chrome.exe"}; here=$(pwd -W 2>/dev/null || pwd); tmp=$(mktemp -d)
tmpw=$(cygpath -m "$tmp" 2>/dev/null || echo "$tmp"); mkdir -p "$out"; outw=$(cd "$out" && (pwd -W 2>/dev/null || pwd))
shot() { # nama ukuran url
  "$chrome" --headless=new --user-data-dir="$tmpw/$1" --hide-scrollbars --allow-file-access-from-files --force-device-scale-factor=1 --window-size=$2 --virtual-time-budget=9000 --screenshot="$outw/$1.png" "file:///$here/$3" 2>/dev/null &
}
if [ "$name" = store ]; then
  shot header 3840,1646 "art.html?k=header"; shot search 3840,2560 "art.html?k=search"
else
  for i in $(seq 0 $(($(grep -c "shot:" panels.js) - 1))); do shot "$name-$((i + 1))" $size "panel.html?d=${name%-large}&i=$i"; done
fi
wait; rm -rf "$tmp"; echo "Selesai: $out"
