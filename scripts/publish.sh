#!/usr/bin/env bash
# Publish a static build. Narsil is a static site: serve the build directory with any web server.
#
#   scripts/publish.sh <site name> <build dir>
#
# This public copy has no deployment of its own. Set PUBLISH_CMD to your own upload command; it receives the site
# name and the build directory as $1 and $2, for example:
#   PUBLISH_CMD='rsync -a --delete "$2"/ user@host:/srv/www/"$1"/' scripts/publish.sh narsil dist
set -euo pipefail
site="${1:?usage: publish.sh <site name> <build dir>}"
dir="${2:?usage: publish.sh <site name> <build dir>}"
[ -f "$dir/index.html" ] || { echo "publish: $dir has no index.html" >&2; exit 1; }
: "${PUBLISH_CMD:?set PUBLISH_CMD to the command that uploads \$2 as site \$1}"
bash -c "$PUBLISH_CMD" publish "$site" "$dir"
