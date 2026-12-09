#!/bin/bash
# Puts a secret into .env without it ever appearing on screen, in your shell
# history, or in a chat transcript.
#
#   ./scripts/set-key.sh ANTHROPIC_API_KEY
#
# Why a script and not a one-liner: the obvious inline version uses
# `read -rsp "..." K`, which is bash. This machine's shell is zsh, where -p
# means "read from the coprocess" — so the prompt never appears, the variable
# is never set, and the key gets written as an empty string. The shebang here
# settles which shell interprets it, whatever you happen to be typing into.
#
# Mirrors ~/speakify/web/scripts/set-key.sh so the two behave the same.

set -uo pipefail
cd "$(dirname "$0")/.."

NAME="${1:-}"
if [[ -z "$NAME" ]]; then
  echo "usage: ./scripts/set-key.sh <ENV_VAR_NAME>"
  echo "e.g.   ./scripts/set-key.sh ANTHROPIC_API_KEY"
  exit 2
fi

printf 'Paste the value for %s (input is hidden), then press Return:\n> ' "$NAME"
read -rs VALUE
echo

# The guard that would have saved us: writing an empty value looks like it
# worked and leaves the app in demo mode with no clue why.
if [[ -z "$VALUE" ]]; then
  echo "✗ Nothing entered — no change made."
  exit 1
fi

touch .env
chmod 600 .env

# Replace an existing line rather than appending a duplicate: a second
# definition silently wins in some loaders and loses in others, which is a
# miserable thing to debug.
if grep -q "^${NAME}=" .env 2>/dev/null; then
  TMP=$(mktemp)
  grep -v "^${NAME}=" .env > "$TMP"
  mv "$TMP" .env
  chmod 600 .env
  echo "  (replaced the existing ${NAME})"
fi

printf '%s=%s\n' "$NAME" "$VALUE" >> .env

echo "✓ ${NAME} written to .env (${#VALUE} characters)"
echo "  .env is gitignored and chmod 600."
echo "  Restart the local server to pick it up."
