#!/bin/sh
# Makes a member's personal link and makes them an organizer: used to take over an imported
# group (e.g. our "Famille" group), where nobody has an account yet.
# Everything else happens in the app (Organize).
# Usage: scripts/organizer-link.sh "Name" [group] [--local]
#   group: the group's id; by default, our "Famille" group.
set -e
[ -n "$1" ] || { echo "Usage: $0 \"Name\" [group] [--local]"; exit 1; }
cd "$(dirname "$0")/.."
NAME=$(printf '%s' "$1" | sed "s/'/''/g")
FAM=$(sed -n "s/^const G = '\(.*\)';/\1/p" scripts/seed.mjs)
GROUP=${2:-$FAM}; WHERE=${3:---remote}
case "$GROUP" in --*) WHERE=$GROUP; GROUP=$FAM;; esac
TOKEN=$(openssl rand -base64 18 | tr '+/' '-_' | tr -d '=')
# 'lien:' is the salt of member links (server/login.ts, MEMBER_LINK_SALT): it must not change.
HASH=$(printf 'lien:%s' "$TOKEN" | shasum -a 256 | cut -d' ' -f1)
OUT=$(npx wrangler d1 execute potluck "$WHERE" --json --command "
UPDATE members SET link_hash='$HASH', link_created=datetime('now'), is_admin=1, active=1 WHERE group_id='$GROUP' AND name='$NAME';
SELECT changes() AS n;")
echo "$OUT" | grep -q '"n": 1' || { echo "No member \"$1\" in group $GROUP"; exit 1; }
if [ "$WHERE" = "--local" ]; then BASE=http://localhost:8790; else BASE=https://potluck.descaps.ca; fi
echo "Organizer link for $1 (works once):"
echo "  $BASE/#/link/$TOKEN"
[ "$GROUP" = "$FAM" ] && [ "$WHERE" != "--local" ] && echo "  or, in the Christmas version: https://menu-noel.descaps.ca/#/link/$TOKEN"
exit 0
