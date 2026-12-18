#!/bin/sh
# Lets a group use the app's own Resend key (the RESEND_API_KEY secret), or takes that away.
# Keep it for our own groups; the others bring their own key.
# Usage: scripts/platform-mail.sh group on|off [--local]
set -e
[ -n "$2" ] || { echo "Usage: $0 group on|off [--local]"; exit 1; }
cd "$(dirname "$0")/.."
G=$(printf '%s' "$1" | sed "s/'/''/g")
case "$2" in on) V=1;; off) V=0;; *) echo "on or off"; exit 1;; esac
npx wrangler d1 execute potluck "${3:---remote}" --command "UPDATE groups SET platform_mail=$V WHERE id='$G'; SELECT id, name, platform_mail FROM groups WHERE id='$G';"
