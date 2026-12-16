#!/bin/sh
# Permet (ou retire) à un groupe d'utiliser la clé Resend de l'app (secret RESEND_API_KEY).
# À réserver à nos propres groupes ; les autres fournissent leur propre clé.
# Usage : scripts/courriels-potluck.sh groupe on|off [--local]
set -e
[ -n "$2" ] || { echo "Usage : $0 groupe on|off [--local]"; exit 1; }
cd "$(dirname "$0")/.."
G=$(printf '%s' "$1" | sed "s/'/''/g")
case "$2" in on) V=1;; off) V=0;; *) echo "on ou off"; exit 1;; esac
npx wrangler d1 execute potluck "${3:---remote}" --command "UPDATE groups SET platform_mail=$V WHERE id='$G'; SELECT id, name, platform_mail FROM groups WHERE id='$G';"
