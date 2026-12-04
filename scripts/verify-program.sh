#!/usr/bin/env bash
# Check that the program deployed on devnet equals this repo's source.
#   1. dump the deployed program from devnet and hash it,
#   2. compare with the published hash in program/devnet.json,
#   3. with --build: rebuild from program/ (cargo build-sbf --arch v3) and compare the fresh build too.
# Needs the Solana CLI (solana, cargo-build-sbf for --build). Run it from WSL or Linux/macOS. No keys, no secrets.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PID="75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV"
URL="${SOLANA_URL:-devnet}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

PUBLISHED="$(grep -o '"soSha256": *"[0-9a-f]*"' "$ROOT/program/devnet.json" | grep -o '[0-9a-f]\{64\}')"
SIZE="$(grep -o '"soBytes": *[0-9]*' "$ROOT/program/devnet.json" | grep -o '[0-9]*$')"
echo "program:   $PID ($URL)"
echo "published: $PUBLISHED ($SIZE bytes, program/devnet.json)"

solana program dump -u "$URL" "$PID" "$TMP/deployed.so" >/dev/null
# the dump can carry zero padding after the ELF; the program length is the published size
DEPLOYED="$(head -c "$SIZE" "$TMP/deployed.so" | sha256sum | cut -d' ' -f1)"
echo "deployed:  $DEPLOYED"
solana program show -u "$URL" "$PID" | grep -E 'Authority|Last Deployed'

fail=0
[ "$DEPLOYED" = "$PUBLISHED" ] && echo "OK  deployed program == published hash" || { echo "FAIL deployed program != published hash"; fail=1; }

if [ "${1:-}" = "--build" ]; then
  # build on the local filesystem (builds over /mnt are slow); the lockfile pins every dependency
  WORK="$TMP/src"; mkdir -p "$WORK"
  tar -C "$ROOT/program" --exclude=target --exclude=tests --exclude=test-ledger --exclude=client --exclude=hook-test -cf - . | tar -C "$WORK" -xf -
  (cd "$WORK" && cargo build-sbf --arch v3 >/dev/null 2>&1)
  BUILT="$(sha256sum "$WORK/target/deploy/keepsake.so" | cut -d' ' -f1)"
  echo "rebuilt:   $BUILT (cargo build-sbf --arch v3, $(solana --version | cut -d' ' -f1-2))"
  [ "$BUILT" = "$DEPLOYED" ] && echo "OK  fresh build == deployed program" || { echo "NOTE fresh build differs from deployed: toolchain version can change the bytes; compare against the toolchain in docs/UPGRADE-AND-VERIFY.md"; fail=1; }
fi
exit $fail
