#!/bin/sh
# Crée le lien personnel d'un membre et le nomme organisateur : sert à prendre en main un
# groupe importé (ex. notre « Famille »), dont personne n'a encore de compte.
# Ensuite, tout se fait dans l'app (Organiser).
# Usage : scripts/lien-organisateur.sh "Nom" [groupe] [--local]
#   groupe : identifiant du groupe ; par défaut, notre groupe « Famille ».
set -e
[ -n "$1" ] || { echo "Usage : $0 \"Nom\" [groupe] [--local]"; exit 1; }
cd "$(dirname "$0")/.."
NAME=$(printf '%s' "$1" | sed "s/'/''/g")
FAM=$(sed -n "s/^const G = '\(.*\)';/\1/p" scripts/seed.mjs)
GROUP=${2:-$FAM}; WHERE=${3:---remote}
case "$GROUP" in --*) WHERE=$GROUP; GROUP=$FAM;; esac
TOKEN=$(openssl rand -base64 18 | tr '+/' '-_' | tr -d '=')
HASH=$(printf 'lien:%s' "$TOKEN" | shasum -a 256 | cut -d' ' -f1)
OUT=$(npx wrangler d1 execute potluck "$WHERE" --json --command "
UPDATE members SET link_hash='$HASH', link_created=datetime('now'), is_admin=1, active=1 WHERE group_id='$GROUP' AND name='$NAME';
SELECT changes() AS n;")
echo "$OUT" | grep -q '"n": 1' || { echo "Aucun membre « $1 » dans le groupe $GROUP"; exit 1; }
if [ "$WHERE" = "--local" ]; then BASE=http://localhost:8790; else BASE=https://potluck.descaps.ca; fi
echo "Lien d'organisateur pour $1 (une seule utilisation) :"
echo "  $BASE/#/lien/$TOKEN"
[ "$GROUP" = "$FAM" ] && [ "$WHERE" != "--local" ] && echo "  ou, en version Noël : https://menu-noel.descaps.ca/#/lien/$TOKEN"
exit 0
