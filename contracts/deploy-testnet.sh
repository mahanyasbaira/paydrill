#!/usr/bin/env bash
# Builds and deploys the Paydrill contracts to testnet and records the result in
# deployments.testnet.json. Run it again after a testnet reset.
set -euo pipefail
cd "$(dirname "$0")"

config=(--config-dir "$PWD/.stellar") # ignored by git: holds the throwaway deployer key
network=(--network testnet)
log=$(mktemp)
trap 'rm -f "$log"' EXIT

stellar contract build --out-dir target/wasm
if ! stellar "${config[@]}" keys address deployer >/dev/null 2>&1; then
  stellar "${config[@]}" keys generate deployer "${network[@]}" --fund
fi
deployer=$(stellar "${config[@]}" keys address deployer)

# The CLI prints the result on stdout and the transaction hash on stderr.
last_tx() { grep -oE '[0-9a-f]{64}' <(grep -i 'transaction' "$log") | tail -1; }

upload() {
  stellar "${config[@]}" contract upload --wasm "target/wasm/$1.wasm" \
    --source-account deployer "${network[@]}" 2>"$log" || { cat "$log" >&2; return 1; }
}
deploy() {
  stellar "${config[@]}" contract deploy --wasm-hash "$1" \
    --source-account deployer "${network[@]}" 2>"$log" || { cat "$log" >&2; return 1; }
}

batch_wasm=$(upload batch_payer);         batch_upload=$(last_tx || true)
lookalike_wasm=$(upload lookalike_token); lookalike_upload=$(last_tx || true)
vault_wasm=$(upload deposit_vault);       vault_upload=$(last_tx || true)
batch_id=$(deploy "$batch_wasm");         batch_deploy=$(last_tx)
lookalike_id=$(deploy "$lookalike_wasm"); lookalike_deploy=$(last_tx)

cat > deployments.testnet.json <<JSON
{
  "network": "testnet",
  "networkPassphrase": "Test SDF Network ; September 2015",
  "deployer": "$deployer",
  "deployedAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "contracts": {
    "batch-payer": {
      "contractId": "$batch_id",
      "wasmHash": "$batch_wasm",
      "uploadTx": "$batch_upload",
      "deployTx": "$batch_deploy"
    },
    "lookalike-token": {
      "contractId": "$lookalike_id",
      "wasmHash": "$lookalike_wasm",
      "uploadTx": "$lookalike_upload",
      "deployTx": "$lookalike_deploy"
    }
  },
  "uploadedOnly": {
    "deposit-vault": {
      "note": "pnpm setup:testnet deploys one instance per sample shop from this Wasm",
      "wasmHash": "$vault_wasm",
      "uploadTx": "$vault_upload"
    }
  }
}
JSON
cat deployments.testnet.json
