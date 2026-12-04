# Keepsake escrow program

A Solana program (Rust, [Pinocchio](https://github.com/anza-xyz/pinocchio) 0.12, no Anchor) that holds a gift in a vault only a one-time claim key can open, never before its unlock date. One code path serves SPL Token and Token-2022 mints, including the extensions on xStocks, Ondo and PAXG: permanent delegate, pausable, transfer fee, scaled UI amount and transfer hook.

| | |
|---|---|
| Devnet program id | `75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV` ([explorer](https://explorer.solana.com/address/75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV?cluster=devnet)) |
| Binary | `keepsake.so`, 47,696 bytes, sha256 `2903cd274f4823cfd0359926b1bcbb23c2803112787b7b9760a9686aefbefdc5` (matches the deployed bytes, checked with `solana program dump`) |
| Devnet program-data rent | 0.123262675 SOL |
| Tests | 25 LiteSVM tests, all passing (`tests/escrow.rs`) |
| Devnet round trip | 5 flows, every signature in [`devnet-roundtrip.json`](devnet-roundtrip.json), re-run Dec 4 against the fixed binary (hash and slot are in the file; the earlier pre-fix run is kept as `devnet-roundtrip.pre-fix.json`) |
| Addresses | [`devnet.json`](devnet.json) (public keys only) |

Mainnet: not deployed. Only devnet transactions have been signed.

## How it works

```
sender's wallet ──deposit──▶ vault (ATA owned by the Gift PDA) ──open──▶ recipient's token account
                              ▲                                   │
claim key (secret in the link's #fragment) signs accept/open ─────┘ rent back to the relayer
```

* **Gift** is a PDA at `["gift", claim_key]`. Its vault is the associated token account of the Gift PDA for the gift's mint. Explorers show it as "held by the gift".
* The **claim key** is an Ed25519 key whose secret never leaves the link fragment. It signs `accept` (binding a recipient) or `open`. Once a gift is accepted, `open` needs no signature and always pays the bound recipient, so a keeper can release time capsules.
* **Pots** take chip-ins from anyone. Each contributor has a `Contribution` PDA, so a cancelled pot refunds everyone pro rata from the vault's live balance.
* Every token movement is `TransferChecked`, built once for both token programs. The program id comes from the mint's owner. Accounts after the fixed list are forwarded for a transfer hook. Accounting uses the vault's measured balance change, so transfer fees are recorded net.

## Accounts

All integers are little-endian. Offsets are in bytes.

### Gift: 232 bytes, PDA `["gift", claim_key]`

| Offset | Field | Type | Notes |
|---|---|---|---|
| 0 | disc | u8 | `1` |
| 1 | version | u8 | `1` |
| 2 | bump | u8 | |
| 3 | kind | u8 | 0 single, 1 pot |
| 4 | status | u8 | 0 open, 1 accepted, 3 cancelled (2 opened and 4 emptied are transient: the account closes in the same instruction) |
| 5 | flags | u8 | bit0 pot_closed, bit1 passphrase (informational) |
| 6 | token_program_kind | u8 | 0 SPL Token, 1 Token-2022 |
| 7 | padding | u8 | |
| 8 | claim_key | Pubkey | |
| 40 | sender | Pubkey | cancel authority / pot organiser |
| 72 | mint | Pubkey | |
| 104 | recipient | Pubkey | zero until `accept` |
| 136 | rent_payer | Pubkey | the `payer` at create (relayer); receives all rent back |
| 168 | unlock_ts | i64 | unix seconds, compared with the Clock sysvar |
| 176 | created_ts | i64 | |
| 184 | total_in | u64 | sum of measured vault deltas. After a pot is cancelled it counts down as refunds are paid (it is the spec's `remaining_in`) |
| 192 | contributors | u32 | Contribution accounts (pots); counts down during refunds |
| 196 | padding | u32 | |
| 200 | receipt_hash | [u8; 32] | sha256 of the off-chain "why this token" receipt |

### Contribution: 128 bytes, PDA `["chip", gift, contributor]`

| Offset | Field | Type |
|---|---|---|
| 0 | disc (`2`) | u8 |
| 1 | bump | u8 |
| 2 | refunded | u8 |
| 3 | padding | 5 B |
| 8 | gift | Pubkey |
| 40 | contributor | Pubkey |
| 72 | rent_payer | Pubkey |
| 104 | amount_in (measured, net of fees) | u64 |
| 112 | first_ts | i64 |
| 120 | chips (number of deposits) | u32 |
| 124 | padding | u32 |

Finding things with `getProgramAccounts`:
* gifts: `dataSize 232`. By sender: `memcmp offset 40`. Accepted: `memcmp offset 4 = 0x01`.
* contributions of a pot: `dataSize 128`, `memcmp offset 8 = gift`.

## Instructions

The first data byte is the discriminator. `w` = writable, `s` = signer. "Hook accounts" are any extra accounts a Token-2022 transfer hook needs (hook program id, its `ExtraAccountMetaList` PDA `["extra-account-metas", mint]`, and the resolved extras), appended in order. No mint used today has a hook program set, so clients pass none.

### 0 `create`
Data (76 B): `[0, kind u8, flags u8, gift_bump u8, claim_key [32], unlock_ts i64, receipt_hash [32]]`

| # | Account | |
|---|---|---|
| 0 | payer (relayer, becomes `rent_payer`) | w, s |
| 1 | sender | s |
| 2 | gift PDA | w |
| 3 | mint | |
| 4 | vault = ATA(gift, mint, token program) | |
| 5 | system program | |

The vault must already exist: put an ATA `CreateIdempotent` (owner = gift PDA, payer = relayer) **before** `create` in the same transaction. Checks: mint owned by SPL Token or Token-2022 and initialised; the vault is a token account of that mint whose owner is the gift PDA; `kind` ∈ {0, 1}; flags ⊆ {passphrase}; claim key ≠ 0; `unlock_ts` ≤ now + 20 years (`unlock_ts` ≤ now means "open any time"). A gift address pre-funded with lamports (a grief attempt) still initialises.

### 1 `deposit`
Data (11 B): `[1, mode u8, value u64, chip_bump u8]`, mode 0 = Exact(amount), 1 = Delta(pre_balance). For single gifts `chip_bump` is ignored (send 0).

| # | Account | |
|---|---|---|
| 0 | contributor (owner of the source account) | s |
| 1 | gift | w |
| 2 | mint | |
| 3 | source token account | w |
| 4 | vault | w |
| 5 | token program | |
| 6 | contribution PDA `["chip", gift, contributor]` (pots); any read-only account for single gifts (clients pass the program id) | w (pots) |
| 7 | payer: must equal `gift.rent_payer` and sign when the Contribution is being created; otherwise unused | w, s (new Contribution) |
| 8 | system program | |
| 9.. | hook accounts | |

Delta mode sends `source.amount − pre_balance`. A Jupiter swap earlier in the **same** transaction therefore feeds the deposit exactly (read `pre_balance` off chain just before building). The gift status must be open or accepted, and not pot_closed. For single gifts the contributor must be the sender. Paused Token-2022 mints fail with `MintPaused` before any CPI.

### 2 `accept`
Data (33 B): `[2, recipient [32]]`

| # | Account | |
|---|---|---|
| 0 | claim key | s |
| 1 | gift | w |

Status open → accepted. Works on sealed gifts (time capsule: "accept now, opens on the date").

### 3 `open`
Data: `[3]`

| # | Account | |
|---|---|---|
| 0 | claim key: must sign while the gift is open (not accepted); after accept pass the claim pubkey unsigned | s (if not accepted) |
| 1 | gift | w |
| 2 | mint | w (for harvesting withheld fees) |
| 3 | vault | w |
| 4 | recipient token account (owner field must equal account 5); usually ATA(recipient, mint), created by the relayer earlier in the tx | w |
| 5 | recipient wallet: the claim key's choice if not accepted; must equal `gift.recipient` if accepted | |
| 6 | rent payer = `gift.rent_payer` | w |
| 7 | token program | |
| 8.. | hook accounts | |

Requires now ≥ `unlock_ts`. It transfers the **entire live vault balance** (whatever is left, even 0 after a seizure), harvests withheld transfer fees to the mint if there are any, closes the vault, and closes the Gift. All rent goes to `rent_payer`. Pots leave their Contributions behind for `close_chip`.

### 4 `cancel`
Data: `[4]`

| # | Account | |
|---|---|---|
| 0 | sender | s |
| 1 | gift | w |
| 2 | mint | w |
| 3 | vault | w |
| 4 | sender token account (owner field = sender) | w |
| 5 | rent payer = `gift.rent_payer` | w |
| 6 | token program | |
| 7.. | hook accounts | |

Only while status = open, so never after `accept`. Single gift, or a pot nobody chipped into: vault → sender, then everything closes. Pot with contributors: status becomes cancelled and nothing moves; then crank `refund` once per contributor.

### 5 `refund` (permissionless crank)
Data: `[5]`

| # | Account | |
|---|---|---|
| 0 | gift (cancelled) | w |
| 1 | contribution | w |
| 2 | contributor wallet | |
| 3 | contributor token account (owner field = contributor) | w |
| 4 | mint | w |
| 5 | vault | w |
| 6 | rent payer = `gift.rent_payer` = `contribution.rent_payer` | w |
| 7 | token program | |
| 8.. | hook accounts | |

It pays `amount_in × live_vault ÷ total_in` (rounded down) and closes the Contribution. The last contributor receives whatever remains, and that refund also closes the vault and the Gift. Refunds can run in any order. Rounding favours the contributors still waiting, never the program.

### 6 `close_pot`
Data: `[6]`. Accounts: 0 sender (s), 1 gift (w). Sets `pot_closed` on a pot, which stops further chip-ins.

### 7 `sweep_empty` (permissionless crank)
Data: `[7]`. Accounts: 0 gift (w), 1 mint (w), 2 vault (w), 3 rent payer (w), 4 token program.
For when an issuer's permanent delegate seized or burned the whole vault. Requires vault balance = 0 **and** `total_in` > 0. A fresh pot that is still empty can't be swept; its organiser uses `cancel` instead. It harvests any withheld fees, then closes the vault and the Gift.

### 8 `close_chip` (permissionless crank)
Data: `[8]`. Accounts: 0 contribution (w), 1 the gift address (must no longer be a live Gift), 2 rent payer = `contribution.rent_payer` (w).
After a pot was opened or swept, this closes a leftover Contribution and returns its rent.

## Errors

Custom codes start at 6000 so they never collide with token-program errors, which a failed CPI surfaces unchanged (for example Token-2022 `0x1` insufficient funds, `0x11` account frozen, `0x43` mint paused).

| Code | Name | Plain words for the UI |
|---|---|---|
| 6000 | InvalidInstruction | Something went wrong building this request. |
| 6001 | InvalidAccountOwner | That token account isn't on the right token program. |
| 6002 | InvalidGift | This isn't a Keepsake gift. |
| 6003 | InvalidMint | The token doesn't match this gift. |
| 6004 | InvalidTokenProgram | Wrong token program for this token. |
| 6005 | InvalidVault | The gift's vault doesn't match. |
| 6006 | InvalidKind | Unknown gift type. |
| 6007 | InvalidFlags | Unknown gift option. |
| 6008 | UnlockTooFar | A gift can be sealed for at most 20 years. |
| 6009 | MissingSigner | This step needs the gift link's key. |
| 6010 | NotSender | Only the person who sent it can do that. |
| 6011 | WrongClaimKey | This link doesn't open this gift. |
| 6012 | NotOpen | This gift has already been opened or cancelled. |
| 6013 | AlreadyAccepted | This gift is already accepted, so it can't be cancelled or re-bound. |
| 6014 | Sealed | Sealed until the date on the tag (UTC). |
| 6015 | PotClosed | The organiser has closed this pot. |
| 6016 | NegativeDelta | The swap returned less than expected. Nothing was sent. |
| 6017 | ZeroDeposit | Nothing to put in. |
| 6018 | WrongRecipient | This gift is bound to someone else. |
| 6019 | InvalidDestination | That account can't receive this gift. |
| 6020 | WrongRentPayer | Fee sponsor mismatch. |
| 6021 | NotCancelled | Refunds only run after a pot is cancelled. |
| 6022 | InvalidContribution | That chip-in record doesn't match. |
| 6023 | NotAPot | Only pots can be closed to chip-ins. |
| 6024 | VaultNotEmpty | The vault still holds the gift. |
| 6025 | NothingDeposited | Nothing was ever put in this gift. |
| 6026 | MintPaused | The issuer has paused transfers of this token. Your gift is safe; try again later. |
| 6027 | VaultFrozen | The issuer has frozen this gift's vault. |
| 6028 | GiftStillLive | The pot is still live. |
| 6029 | MathOverflow | Amount too large. |
| 6030 | InvalidClaimKey | The claim key can't be empty. |
| 6031 | InvalidPda | Address doesn't match the gift's seeds. |
| 6032 | AlreadyInitialized | That account already exists. |
| 6033 | NotSingle | Reserved (unused). |

## Measured costs

Compute units are from the devnet round-trip transactions on the deployed binary. LiteSVM prints `open` CU for the real mainnet mint fixtures (`cargo test -- --nocapture`).

| Step | Keepsake CU | Whole tx CU |
|---|---|---|
| create (pSPY, Token-2022) | 2,430 | 31,108 incl. vault ATA creation + deposit |
| deposit Exact (single, pSPY) | 6,214 | (same tx) |
| create pot (pXAU) | 2,426 | 21,623 incl. vault ATA creation |
| deposit into a pot, first chip-in (creates Contribution) | 8,094 | 8,244 |
| deposit into a pot, repeat chip-in | 6,578 | 6,728 |
| open (pSPY, Token-2022) | 9,291 | 15,396 incl. recipient ATA (already existed) |
| open by keeper after accept (pSPY) | 9,287 | 9,437 |
| accept | 254 | 404 |
| close_pot | 242 | 392 |
| cancel (single, SPL) | 3,506 | 3,656 |
| refund ×2 in one tx (last closes all) | 6,503 + 9,256 | 15,909 |
| close_chip ×2 | 208 + 208 | 566 |

Account sizes: Gift 232 B, Contribution 128 B. Vault ATAs measured in the fixtures: 165 B (SPL Token), 179 B (SPYx/SPYon), 187 B (PAXG). For a whole devnet run (5 flows, 23 transactions) the relayer spent 215,000 lamports net, because every Gift, vault and Contribution rent came back.

## Tests (`cargo test`, LiteSVM 0.18 with the bundled SPL Token 3.5, Token-2022 v11 and ATA 1.1.1)

| Test | Covers |
|---|---|
| `spl_token_single_gift_open_by_claim_key` | SPL Token create → deposit → open by claim key; gift + vault closed; relayer recovers rent |
| `token_2022_xstock_like_single_gift` | Token-2022 mint with permanent delegate + pausable + scaled UI amount (1.00747) |
| `token_2022_paxg_like_zero_fee_single_gift` | Token-2022 mint with permanent delegate + transfer fee config (0 bps) |
| `delta_deposit_and_negative_delta` | Delta mode exact amount; negative delta → `NegativeDelta`; zero → `ZeroDeposit` |
| `single_gift_only_sender_deposits` | `NotSender` |
| `wrong_claim_key_and_missing_signature_rejected` | wrong key, unsigned, wrong rent payer, destination not owned by recipient |
| `sealed_gift_accept_then_open_after_unlock` | `Sealed` before date (clock warp), accept binds, second accept and cancel-after-accept refused, wrong recipient refused, keeper open without signature, second open reverts |
| `unlock_more_than_20_years_rejected` | `UnlockTooFar` |
| `create_rejects_vault_not_owned_by_gift` | `InvalidVault` |
| `create_survives_prefunded_gift_address` | lamport-griefing of the gift address |
| `cancel_before_accept_returns_to_sender` | cancel by a stranger refused; sender gets it back; link dead afterwards |
| `pot_many_contributors_then_couple_opens` | 3 guests, one twice; Contribution ledger; rent payer rule; `close_pot` blocks chip-ins; `close_chip` refused while live, then closes after open |
| `pot_cancel_refunds_pro_rata_after_partial_seizure` | delegate burns 10% mid-escrow; refunds 270k/90k/540k out of order; double refund impossible; last refund closes all |
| `delegate_drain_then_open_delivers_rest_and_sweep_closes_empty` | partial seizure → open delivers rest; full burn → `sweep_empty`; empty fresh pot can't be swept; empty pot cancel closes |
| `paused_mint_blocks_moves_then_resumes` | `MintPaused` on deposit and open; gift intact; resume → open works |
| `transfer_fee_raised_net_accounting_and_harvest_before_close` | issuer raises fee to 100 bps; gift records net 99,000; recipient gets 98,010; withheld fees harvested so the vault closes |
| `transfer_hook_accounts_are_passed_through` | a test-only hook program (`hook-test/`): without hook accounts the transfer fails; the hook rejects 13 units (proves it ran); deposit and open succeed with accounts forwarded |
| `mainnet_fixture_spyx` / `spyon` / `paxg` / `xaut0` / `usdc` | real mainnet mint accounts (dumped read-only with `solana account -um`, in `tests/fixtures/`), balances injected into real ATAs, create → Delta deposit → open |

## Devnet round trip (`client/roundtrip.mjs`)

Practice mints (Token-2022 unless noted) mirror the mainnet extensions:

| Mint | Address | Mirrors |
|---|---|---|
| Practice S&P 500 (pSPY, 8 dp) | `84ADvV2w8pCrim1i6x3rtotA3xrBP3mX8EntSDw6B17g` | SPYx: permanent delegate, pausable, scaled UI 1.00747, metadata |
| Practice Gold (pXAU, 6 dp) | `Gj1AyLzyimN1tUmrUnK8iweWYw2ugxJPqfVVJ1oJHCbe` | PAXG: permanent delegate, transfer fee 0 bps, metadata |
| Practice Dollars (pUSD, 6 dp, SPL Token) | `DVr3oCtiXYkiTSnZwyoqRtotwJMM3QPExk3ksUTJUmBX` | USDC |

Flows: **A** single gift create+deposit in one tx, then open by claim key. **B** pot: 2 guests (one chips in twice), `close_pot`, a refused chip-in, the couple opens, `close_chip` ×2. **C** SPL single gift (Delta deposit), then sender cancel. **D** time capsule: sealed 70 s, accepted, `Sealed` and `AlreadyAccepted` refusals, keeper open without a claim signature after the date. **E** pot cancel with pro-rata refunds via the crank; both guests restored exactly. Every signature is in `devnet-roundtrip.json`.

## Build, test, deploy (WSL)

Toolchain used: solana-cli 4.2.2 (Agave), cargo-build-sbf 4.1.0 (platform-tools v1.54, rustc 1.89 for SBF), rustc 1.99.1 host.

```bash
# from WSL; copies to ~/work/keepsake-program (builds over /mnt are slow)
bash program/scripts/build-test.sh          # cargo build-sbf + hook-test + cargo test
bash program/scripts/deploy-devnet.sh       # devnet only; keys in ~/.config/long-tail/keepsake/
cd ~/work/keepsake-program/client && npm ci && node roundtrip.mjs   # STAGES=A,B,C,D,E,D2,CLEANUP
```

`opt-level = 3` gives the smallest binary here (47,696 B (sbpf v3), against 50,904 B for `"s"` and 54,352 B for `"z"`).

## Clients

* TypeScript (web3.js v1): `client/keepsake.mjs`. It has builders for all 9 instructions, `giftPda` / `chipPda` / `ata`, `decodeGift`, `decodeContribution` and the error map.
* Rust: `tests/common/ix.rs`, with the same builders.

## Differences from SPEC §2.2 (and why)

1. **Contribution is 128 B, not 96 B.** It also stores `rent_payer`, so a Contribution left behind after the pot opens can be closed by anyone (`close_chip`, a new instruction #8) and its rent returned to whoever paid it.
2. **No separate `remaining_in` field.** After a pot is cancelled, `total_in` and `contributors` count down as refunds pay out. Gift stays 232 B.
3. **Statuses `opened` and `emptied` are never stored.** `open` and `sweep_empty` close the Gift account in the same instruction. "Gift account gone" is the on-chain signal; the Firestore index keeps the history.
4. **Vault check by token-account fields, not ATA re-derivation.** On every instruction the program checks that the vault is a token account of the gift's mint whose owner is the Gift PDA, and that the destination's owner field equals the recipient. That is cheaper and just as safe for funds. Clients still use the ATA addresses.
5. **New Contributions must be paid for by `gift.rent_payer`.** Chip-ins are built by the server (Solana Pay transaction request / Blink / in-app), with the relayer as fee payer and partial signer. A guest can't chip in through a transaction the server didn't co-sign. Repeat chip-ins need no relayer signature.
6. **`sweep_empty` also requires `total_in` > 0.** Otherwise anyone could close a brand-new, still-empty pot.
7. **Paused mints are detected before the CPI** (`MintPaused` 6026) by reading the Token-2022 `PausableConfig` extension. Without that check, the token program's own error would surface instead.

## Security notes

* Funds move only by `TransferChecked`, signed by the Gift PDA and sent to a token account whose owner field is the recipient, the sender (cancel) or the contributor (refund). It can never go to the vault itself.
* The claim key's signature covers the full transaction message. For an unaccepted gift the recipient wallet is account 5 of that same message, so a server relaying the signature can't redirect the gift.
* Issuer powers sit outside the program's control. A permanent delegate can move or burn vault tokens, a pause authority can freeze transfers, a fee authority can raise fees. The program handles each case: `open` delivers whatever is left, `sweep_empty` closes empty gifts, `MintPaused` keeps the gift intact, accounting is net with withheld fees harvested.
* Upgrade authority on devnet: Squads v4 multisig vault `8LzguoJGTbNqY4dajvYucsDzUqvJkadByRzdgrK77pEH` (2 of 3, moved from the deployer key `C19gQjj8L7Qy2PYj7QxgiMhJhi9dvC89TrU8gA5BK4mM` on 4 Dec 2026; see `docs/UPGRADE-AND-VERIFY.md`).
* Not audited.
