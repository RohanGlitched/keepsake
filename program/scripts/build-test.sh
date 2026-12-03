#!/usr/bin/env bash
# Build the program + the test-only hook and run the LiteSVM suite.
# Run from WSL. Copies the sources to the WSL filesystem first (builds over /mnt are slow).
set -euo pipefail
SRC="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${KEEPSAKE_WORK:-$HOME/work/keepsake-program}"
mkdir -p "$WORK"
rsync -a --delete --exclude target --exclude Cargo.lock --exclude node_modules --exclude package-lock.json --exclude devnet-roundtrip.json "$SRC/" "$WORK/"
[ -f "$SRC/Cargo.lock" ] && cp "$SRC/Cargo.lock" "$WORK/Cargo.lock"
cd "$WORK"
cargo build-sbf --arch v3   # devnet no longer accepts sbpf v0 deploys
cargo build-sbf --manifest-path hook-test/Cargo.toml --sbf-out-dir target/deploy
ls -la target/deploy/*.so
sha256sum target/deploy/keepsake.so
cargo test -- --nocapture
