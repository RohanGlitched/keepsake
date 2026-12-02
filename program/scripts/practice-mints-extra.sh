#!/usr/bin/env bash
# Creates the remaining practice mints on DEVNET (NVIDIA, Apple, Tesla, Bitcoin, Euros).
# Same powers as the real tokens: xStocks-like mints get a permanent delegate, pause and a UI multiplier.
set -euo pipefail
K="$HOME/.config/long-tail/keepsake"
ISS="$(solana-keygen pubkey "$K/issuer.json")"
mk() { # name symbol file decimals program extra...
  local name="$1" sym="$2" file="$3" dec="$4" prog="$5"; shift 5
  [ -f "$K/$file" ] || solana-keygen new --no-bip39-passphrase --silent -o "$K/$file" >/dev/null
  local mint; mint="$(solana-keygen pubkey "$K/$file")"
  if ! solana account -ud "$mint" >/dev/null 2>&1; then
    if [ "$prog" = "2022" ]; then
      spl-token create-token -ud --program-2022 --decimals "$dec" --mint-authority "$ISS" --fee-payer "$K/deployer.json" --enable-metadata "$@" "$K/$file" >/dev/null
      spl-token initialize-metadata -ud "$mint" "$name" "$sym" "https://keepsake.practice/$sym.json" --mint-authority "$K/issuer.json" --fee-payer "$K/deployer.json" --update-authority "$ISS" >/dev/null
    else
      spl-token create-token -ud --decimals "$dec" --mint-authority "$ISS" --fee-payer "$K/deployer.json" "$K/$file" >/dev/null
    fi
  fi
  echo "$sym $mint"
}
mk "Practice NVIDIA" pNVDA practice-nvda-mint.json 8 2022 --enable-permanent-delegate --enable-pause --ui-amount-multiplier 1.00282
mk "Practice Apple" pAAPL practice-aapl-mint.json 8 2022 --enable-permanent-delegate --enable-pause --ui-amount-multiplier 1.0
mk "Practice Tesla" pTSLA practice-tsla-mint.json 8 2022 --enable-permanent-delegate --enable-pause --ui-amount-multiplier 1.0
mk "Practice Bitcoin" pBTC practice-btc-mint.json 8 spl
mk "Practice Euros" pEUR practice-eur-mint.json 6 spl
