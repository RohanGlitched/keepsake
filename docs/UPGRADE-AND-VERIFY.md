# Program upgrades and verifiable builds

Status as of 4 Dec 2026: the escrow program is on **devnet only**. Nothing here has been run against mainnet.

## Who can change the program today (devnet)

Since 4 Dec 2026 the upgrade authority is the vault of a **Squads v4 multisig, 2 of 3**, on devnet. The earlier single
hot deployer key (`C19gQjj8L7Qy2PYj7QxgiMhJhi9dvC89TrU8gA5BK4mM`) no longer controls the program. Verify it yourself:

```
solana program show 75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV --url devnet   # Authority: 8LzguoJGTbNqY4dajvYucsDzUqvJkadByRzdgrK77pEH
```

| What | Address |
|---|---|
| Squads v4 program | `SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf` |
| Multisig (2 of 3, time lock 0 on devnet) | `8nsh5BiJ2rkheYBRqVyUteQp81L7kH4NybKAgXbbkC8` |
| Vault index 0 (the program's upgrade authority) | `8LzguoJGTbNqY4dajvYucsDzUqvJkadByRzdgrK77pEH` |
| Members (each a separate key, kept outside the repo) | `9XA1jVQkKPZiUy4Bun3tuvsDCBBgAgYv6s7ED1Hjj9bS`, `7QisHFKp87MSfqo1Y2mBtrLjGbPBrBtarQkLsYMEujQp`, `48wSMVz8e3NqELKRf8uBo6b5KrrAE886EHUhrdiksRi5` |
| Multisig creation tx (devnet) | `46gVw6myESU6o7Mk75CRH6dfGSD5JnNKoRkHpSJ3a64gSs7T3aLRRSujfXwKBDjY9HU6WKKx27W8CQfF2Fn5GDH6` |
| Authority hand-over tx (devnet) | `2S4CsgyES2HvXrNLq9JXBjuySFe4xKKkzoz2zjtMbzzAPgvAorWMLPrGS2Wq78XngFJcRkM572m89YHfoxRb3HGk` |

An upgrade now needs two members to approve a Squads vault transaction (`BPFLoaderUpgradeable::Upgrade` signed by the
vault). Honest limits: all three member keys are still held by the one developer on one machine, so today this is a
2-of-3 mechanism, not yet three independent people; the time lock is 0 because this is devnet; the hand-over used the
old key's signature once, then that key lost the power. Before mainnet the members must be three separate people or
devices and the time lock at least 48 hours (plan below). The product copy on `/safety` and `/docs/program` should
quote this section.

## Plan before any mainnet use

1. **Audit first.** A paid review of `program/src` (about 1,270 lines of Rust, 25 LiteSVM tests, counts in `docs/counts.json`) and a peer review.
2. **Verifiable build.** Publish a build anyone can reproduce (below) and record the hash in the repo and on chain.
3. **Move the authority off the hot key** (done on devnet, see above; for mainnet, in this order of preference):
   - a **Squads multisig** (2 of 3, three separate people or devices) as upgrade authority, with a **time lock of at least 48 hours** on upgrades so users can see a pending upgrade and leave;
   - or, once the program has run on mainnet for a few months without changes, **make it immutable**
     (`solana program set-upgrade-authority <PROGRAM_ID> --final`).
4. Publish the multisig address, the time lock and the signers' roles on the Safety page, and rewrite the sentence that says "Keepsake's servers can't open a gift" to also say who can upgrade the program.
5. Fund the authority's signers with hardware wallets; keep the deployer key offline after the transfer.

The devnet hand-over was one command, signed by the old authority (the new authority is a PDA, so it cannot co-sign):

```
solana program set-upgrade-authority 75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV \
  --new-upgrade-authority 8LzguoJGTbNqY4dajvYucsDzUqvJkadByRzdgrK77pEH --skip-new-upgrade-authority-signer-check --url devnet
```

## Verify the deployed program equals the source

One script, no keys: `scripts/verify-program.sh` (run from WSL, Linux or macOS with the Solana CLI).

```
bash scripts/verify-program.sh            # dump the deployed program from devnet, sha256, compare with the published hash
bash scripts/verify-program.sh --build    # also rebuild program/ with `cargo build-sbf --arch v3` and compare
```

The published hash is `soSha256` in `program/devnet.json` (also in `SECURITY.md` and `program/README.md`):
`300b4c1ea1c4acf0752623757fb0be897714625d9261d96d6fb9734a937f992e`, 47,656 bytes. The build is pinned by
`program/Cargo.lock`; the toolchain was solana-cli 4.2.2, cargo-build-sbf 4.1.0, platform-tools v1.54, rustc 1.89.0, built in WSL (Ubuntu).

Result of the run on 4 Dec 2026 (`--build`, from a clean copy of `program/` at the repo's current commit):

```
program:   75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV (devnet)
published: 300b4c1ea1c4acf0752623757fb0be897714625d9261d96d6fb9734a937f992e (47656 bytes, program/devnet.json)
deployed:  300b4c1ea1c4acf0752623757fb0be897714625d9261d96d6fb9734a937f992e
Authority: 8LzguoJGTbNqY4dajvYucsDzUqvJkadByRzdgrK77pEH
Last Deployed In Slot: 529287248
OK  deployed program == published hash
rebuilt:   300b4c1ea1c4acf0752623757fb0be897714625d9261d96d6fb9734a937f992e (cargo build-sbf --arch v3, solana-cli 4.2.2)
OK  fresh build == deployed program
```

So the source builds to the same bytes as the deployed program with this toolchain. A different toolchain version
can change the bytes. For an explorer-visible badge, `solana-verify` (Docker, pinned image) is the stronger route
(`solana-verify verify-from-repo`); it is not done yet, and the plain build above is not that image.

CI (`.github/workflows/ci.yml`) also rebuilds the program with `cargo build-sbf --arch v3` and runs the 25 LiteSVM
tests on every push.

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

## The first upgrade through the multisig (4 Dec 2026, devnet)

The program was upgraded once through the Squads vault, which also proves the 2-of-3 path works end to end. The change:
`create` and the first chip-in (`deposit` into a pot) now require the canonical PDA bump, so one claim key has exactly one
Gift account and one guest has exactly one Contribution account per gift (two new LiteSVM tests; 27 in total).

| Step | Signature (devnet) |
|---|---|
| Buffer written by member 9XA1…, authority set to the vault | buffer `DRMqVnmcVQzFATiwPXd76ZQM5cRHHAmZAgfaiVoj5BmM` |
| Vault transaction created (index 1) | `GopWxiu4VfP2je2BmqvP6mx49TE273aDSeEBAV1TXnpR59CQ2k76P5E9LKL6Kzcw6gq8PN36ZMhPXRbktopeHJw` |
| Proposal created | `4i8kdupASngrkLAkpBizUnKRhu4M9X5M1NpBcV4Qevc9tHF4cZqEcaWExUZB1Gjy8nZSnaSbWA3D2iNngRQg5dcR` |
| Approval by member 9XA1… | `wz15ftpyHEzFN8AAJMbQd6sCbNJVVmUyVKnhtzCXhehidKamJdxGTD7u8WRXf4DHhRQLgSrvxYc6s6sdpizFVTU` |
| Approval by member 7Qis… | `4UGAHWEjUHb811JrDsVweYGViHDBo1mQ1Wr1C3XfNZBJ5tnE9fS1XX4wnQjs28VMdzCJBMpxHccEWhVEduza42HV` |
| Executed (BPF Loader `Upgrade`, signed by the vault) | `5FVqCTmrVtA6Ufqk9PjufGqWDdt7MkumEwz9Jzfwhw4HZ2dGxi2h2PB6cC8c6KpZsrJpDucCBp7YZAucM4T5SyJb` |

New binary: 47,656 bytes, sha256 `300b4c1ea1c4acf0752623757fb0be897714625d9261d96d6fb9734a937f992e`, last deployed in slot
529287248. `scripts/verify-program.sh --build` reports the deployed program equal to the published hash and to a fresh build.
