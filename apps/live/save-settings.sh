#!/bin/bash
# Copies the hosted drill's testnet settings from .env.live to the linked Vercel project. Never prints a value.
set -euo pipefail
cd "$(dirname "$0")"
[ -f .vercel/project.json ] || { echo "Run vercel link here first."; exit 1; }
[ -f ../../.env.live ] || { echo "There is no .env.live yet. Run the live setup first."; exit 1; }

# nvm keeps global tools per Node version, so vercel can be installed but missing from this terminal.
if ! command -v vercel >/dev/null; then
  for found in "$HOME"/.nvm/versions/node/*/bin/vercel; do
    [ -x "$found" ] && PATH="$PATH:$(dirname "$found")"
  done
fi
command -v vercel >/dev/null || { echo "Vercel's command line tool is not installed. Run: npm i -g vercel"; exit 1; }

while IFS='=' read -r name value || [ -n "$name" ]; do
  [[ $name == PAYDRILL_* ]] || continue
  value=${value#\"}; value=${value%\"}
  if ! message=$(printf '%s' "$value" | vercel env add "$name" production --sensitive --force 2>&1); then
    echo "Could not save $name. Vercel said:"
    if [ -n "$value" ]; then message=${message//"$value"/[hidden]}; fi
    echo "$message"
    exit 1
  fi
  echo "Saved $name"
done < ../../.env.live
echo "All settings are saved."
