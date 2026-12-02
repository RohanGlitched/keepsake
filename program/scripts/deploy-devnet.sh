#!/usr/bin/env bash
# Deploy (or upgrade) the program on DEVNET. Keys live outside the repo in
# ~/.config/long-tail/keepsake/ (deployer.json = upgrade authority, program-keypair.json).
set -euo pipefail
K="$HOME/.config/long-tail/keepsake"
WORK="${KEEPSAKE_WORK:-$HOME/work/keepsake-program}"
cd "$WORK"
solana program deploy -ud \
  --keypair "$K/deployer.json" \
  --upgrade-authority "$K/deployer.json" \
  --program-id "$K/program-keypair.json" \
  target/deploy/keepsake.so
PID="$(solana-keygen pubkey "$K/program-keypair.json")"
solana program show -ud "$PID"
# Verify the deployed bytes match the local build.
solana program dump -ud "$PID" /tmp/keepsake-devnet.so >/dev/null
echo "local:    $(sha256sum target/deploy/keepsake.so | cut -d' ' -f1)"
echo "deployed: $(head -c "$(stat -c %s target/deploy/keepsake.so)" /tmp/keepsake-devnet.so | sha256sum | cut -d' ' -f1)"
