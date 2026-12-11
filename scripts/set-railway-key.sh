#!/bin/bash
# Puts a secret on the LIVE server (Railway) without it appearing on screen,
# in shell history or in a chat transcript. Railway redeploys afterwards.
#
#   ./scripts/set-railway-key.sh IMAGEGEN_KEY
#
# Needs `railway login` and `railway link` done once in this folder.

set -uo pipefail
cd "$(dirname "$0")/.."

NAME="${1:-}"
if [[ -z "$NAME" ]]; then
  echo "usage: ./scripts/set-railway-key.sh <ENV_VAR_NAME>"
  exit 2
fi
command -v railway >/dev/null || { echo "✗ The Railway CLI isn't installed."; exit 1; }

printf 'Paste the value for %s (input is hidden), then press Return:\n> ' "$NAME"
read -rs VALUE
echo
if [[ -z "$VALUE" ]]; then
  echo "✗ Nothing entered — no change made."
  exit 1
fi

if railway variables --set "${NAME}=${VALUE}" >/dev/null; then
  echo "✓ ${NAME} saved on Railway (${#VALUE} characters). It redeploys in a minute or two."
else
  echo "✗ Railway refused it. Run 'railway login' and 'railway link', then try again."
  exit 1
fi
