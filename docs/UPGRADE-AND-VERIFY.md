# Program upgrades and verifiable builds

Status as of 4 Dec 2026: the escrow program is on **devnet only**. Nothing here has been run against mainnet.

## Who can change the program today (devnet)

The program is upgradeable. Its upgrade authority is a single key held by the developer
(`C19gQjj8L7Qy2PYj7QxgiMhJhi9dvC89TrU8gA5BK4mM`). Anyone holding that key can replace the program, and the program
owns every vault, so on mainnet that key would be a master key to every gift. This is the main custody fact the
product copy must not hide: the gift's link key is the only thing that can *open* a gift, but the upgrade
authority can *change what open means*. On devnet that is acceptable, the tokens are practice tokens.

## Plan before any mainnet use

1. **Audit first.** A paid review of `program/src` (about 1,270 lines of Rust, 25 LiteSVM tests, counts in `docs/counts.json`) and a peer review.
2. **Verifiable build.** Publish a build anyone can reproduce (below) and record the hash in the repo and on chain.
3. **Move the authority off the hot key**, in this order of preference:
   - a **Squads multisig** (2 of 3, three separate people or devices) as upgrade authority, with a **time lock of at least 48 hours** on upgrades so users can see a pending upgrade and leave;
   - or, once the program has run on mainnet for a few months without changes, **make it immutable**
     (`solana program set-upgrade-authority <PROGRAM_ID> --final`).
4. Publish the multisig address, the time lock and the signers' roles on the Safety page, and rewrite the sentence that says "Keepsake's servers can't open a gift" to also say who can upgrade the program.
5. Fund the authority's signers with hardware wallets; keep the deployer key offline after the transfer.

Commands for step 3 (do not run without the decision above; the second needs the multisig address):

```
solana program show 75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV --url devnet
solana program set-upgrade-authority 75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV \
  --new-upgrade-authority <SQUADS_VAULT_PDA> --skip-new-upgrade-authority-signer-check --url devnet
```

## Reproducible build (solana-verify)

`solana-verify` builds the program inside a pinned Docker image, so the same source gives the same bytes.

```
cargo install solana-verify              # once
cd program
solana-verify build --library-name keepsake          # writes target/deploy/keepsake.so
solana-verify get-executable-hash target/deploy/keepsake.so
solana-verify get-program-hash 75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV --url devnet
```

The two hashes must match. The README records the hash of the deployed binary
(`2903cd274f4823cfd0359926b1bcbb23c2803112787b7b9760a9686aefbefdc5`). A judge can also compare without Docker:

```
solana program dump 75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV keepsake-deployed.so --url devnet
sha256sum keepsake-deployed.so
```

Honest limit: the deployed devnet binary was built with a plain `cargo build-sbf`, not inside the verify image, so
`solana-verify` may report a different hash until the program is rebuilt that way and redeployed. When that is done
the result should be pushed with `solana-verify verify-from-repo` so explorers can show a verified badge.

## If Keepsake disappears: open a gift without our site

Anyone holding the link key (and the passphrase, if the card has one) can open the gift straight from the program
with an ordinary wallet keypair that holds a little SOL (about 0.003 SOL for fees and the token account). It talks
only to a Solana RPC node, not to Keepsake:

```
node scripts/open-gift.mjs --key <link key> [--pass "<passphrase>"] --keypair ~/.config/solana/id.json [--to <wallet>] [--dry]
```

`--dry` only simulates (no SOL needed, nothing is sent). A real open needs about 0.003 devnet SOL in the wallet, free from
https://faucet.solana.com. Defaults to devnet. It needs `npm i @solana/web3.js bs58 @noble/hashes`. Limits: gifts in a mint with a transfer hook
that asks for extra accounts are not handled by this script (none of the sponsored mints set one today). The
devnet run is recorded as the "Escape hatch" step in `docs/e2e-proof.json`.
