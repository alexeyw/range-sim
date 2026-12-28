#!/bin/sh
# Собирает всё в models/ заново. Нужны Blender 5.2, Node и ffmpeg; весь прогон — минут девять на M1 Pro.
set -e
cd "$(dirname "$0")/.."
blender=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
make() {
  echo "— $*"
  script=$1
  shift
  "$blender" -b --factory-startup --python-exit-code 1 --python "assets/$script.py" -- "$@"
}
make surfaces
for pistol in fullsize shortslide longslide hammerfired; do make build_gun $pistol; done
make build_gear
for hands in fullsize hammerfired; do make build_hands $hands; done
make skin
make build_hall
node assets/pack.mjs
