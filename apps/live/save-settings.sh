#!/bin/bash
# Copies the hosted drill's testnet settings from .env.live to the linked Vercel project. Never prints a value.
set -euo pipefail
cd "$(dirname "$0")"
[ -f .vercel/project.json ] || { echo "Run vercel link here first."; exit 1; }
while IFS='=' read -r name value; do
  [[ $name == PAYDRILL_* ]] || continue
  value=${value#\"}; value=${value%\"}
  printf '%s' "$value" | vercel env add "$name" production --sensitive --force >/dev/null 2>&1 || { echo "Could not save $name."; exit 1; }
  echo "Saved $name"
done < ../../.env.live
