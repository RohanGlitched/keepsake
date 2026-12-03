# Keepsake — product + design spec (Dec 2 2026)

Consumer Apps track, Long Tail (Coingecko API x Superteam, Solana). Deadline **Dec 16 05:29 IST** (Dec 15 23:59 UTC); we submit **Dec 15 by 20:00 IST**. Results Dec 22.
Read with `../BRIEF.md` (rules, quality bar) and `RESEARCH.md` (gap, demand). Live spike data lives in `spikes/` (see §0).

**One line.** Gift a slice of something real (the S&P 500, NVIDIA, gold, Bitcoin, dollars) as a link or a printed card. The recipient needs no crypto knowledge: they sign in with email, watch the gift's live value in their own currency, and open it. Pots let many people chip in. Gifts can be sealed until a date. Where tokenized stocks aren't allowed, the gift becomes gold or dollars. Coingecko data picks the token and explains the choice in one line.

**Named user.** Priya, 29, Pune, organising her sister's wedding. Guests live in Pune, Dubai, London and Lagos. 87% of couples add cash funds to registries (Zola 2026), and Stockpile, the only stock-gifting product most people knew, shut down on Apr 17 2026. She wants one link and one QR for the invitation, "a first portfolio" instead of envelopes of cash, and every guest seeing the amount in their own currency.

---

## 0. Spike results (live, Dec 2 2026, ~08:50 UTC)

Scripts and raw data are in `spikes/`. All are read-only: they make GET quotes and RPC reads, and sign nothing.

| File | What |
|---|---|
| `spikes/mint_inspect.py` → `mints.json`, `mints_tsla.json`, `mints_extra.json` | Mainnet `getAccountInfo jsonParsed` per mint: program, decimals, authorities, every Token-2022 extension |
| `spikes/jup_quotes.py` → `jup_quotes.json` | Jupiter `lite-api.jup.ag/swap/v1/quote` USDC→asset at $5 / $25 / $100 |
| `spikes/cg_fetch.py` → `raw/*.json` | Coingecko Pro (Analyst key, read from `../.env.local`, never printed) + onchain endpoints, 45 calls |
| `spikes/acct_size.py` → `acct_size.json` | Real token-account sizes (holder found via `/onchain/.../top_holders`) |
| `spikes/rent.json` | Mainnet rent per account size (`solana rent -um`) |
| `spikes/analyze.py` → `catalogue.json` | Effective price incl. scaled-UI multiplier, cost vs cross-issuer price, pools, 1-year growth |

### 0.1 Asset catalogue (real Solana mints)

SOL = **$73.02**. "Fill @ $100" = $100 ÷ (Jupiter outAmount ÷ 10^dec × **effective** UI multiplier). "vs cross" compares that fill with the median Coingecko price across issuers of the same underlying.

| Plain basket | Token (issuer) | Mint | Program | Dec | Coingecko id | CG $ | Fill @ $100 | vs cross | Route @ $100 | Solana pools (GT page 1 reserve) | Holders |
|---|---|---|---|---|---|---|---|---|---|---|---|
| A slice of America (S&P 500) | **SPYx** (xStocks/Backed) | `XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W` | Token-2022 | 8 | `sp500-xstock` | 736.77 | 737.16 | −0.20% | Raydium CLMM, 1 hop | $4.27M (top $1.96M) | 86,026 |
| | SPYon (Ondo) | `k18WJUULWheRkSpSquYGdNNmtuE2Vbw1hpuUi92ondo` | Token-2022 | 9 | `spdr-s-p-500-etf-ondo-tokenized-etf` | 740.44 | 739.20 | +0.08% | Raydium+Meteora, 2 hops | $28k | 2,154 |
| | SPY (Backpack Securities) | `SPYBo66VJPFjh1pXMb9Le53kDYWTK1zzYVDeVRWtsbi` | Token-2022 | 6 | `state-street-spdr-s-p-500-etf-trust-backpack-securities` | — | 736.88 | — | 3 hops, impact 0.21% | — | — |
| NVIDIA | **NVDAx** | `Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh` | Token-2022 | 8 | `nvidia-xstock` | 153.67 | 153.56 | −0.14% | Whirlpool | $5.23M (top $2.44M) | 233,436 |
| | NVDAon | `gEGtLTPNQ7jcg25zTetkbmF7teoDLcrfTnQfmn2ondo` | Token-2022 | 9 | `nvidia-ondo-tokenized-stock` | 153.87 | **341.07** | **+121.8%** | Manifest, impact 54.9% | $11k | 2,447 |
| Apple | **AAPLx** | `XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp` | Token-2022 | 8 | `apple-xstock` | 353.72 | 352.79 | −0.15% | Hadron | — | — |
| | AAPLon | `123mYEnRLM2LLYsJW3K6oyYh8uP1fngj732iG638ondo` | Token-2022 | 9 | `apple-ondo-tokenized-stock` | 352.90 | 389.81 | +10.3% | Meteora DLMM | — | — |
| Tesla | **TSLAx** | `XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB` | Token-2022 | 8 | `tesla-xstock` | 419.26 | 419.09 | — | Whirlpool | — | — |
| | TSLAon / TSLA (Backpack) | `KeGv7bsfR4MheC1CkmnAVceoApjrkvBhHYjWb67ondo` / `TSLAqBbv4CNCnzWFeB7LmydAyEiNMJtve7DYKLpdK4S` | Token-2022 | 9 / 6 | `tesla-ondo-tokenized-stock` / `tesla-backpack-securities` | — | TSLAon impact 73% | — | Manifest | — | — |
| Nasdaq 100 | QQQx | `Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ` | Token-2022 | 8 | `nasdaq-xstock` | — | 2 hops, impact 0.11% | — | Phoenix+Whirlpool | — | — |
| Gold | **XAUt0** (Tether) | `AymATz4TCL9sWNEEV9Kvyz45CHVhDZ6kUgjTJPzLpU9P` | **SPL Token** | 6 | `tether-gold-tokens` | 3609.19 | 3615.59 | +0.02% | Manifest+Byreal | $1.20M | 7,173 |
| | PAXG (Paxos) | `5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW` | Token-2022 | 6 | `pax-gold` | 3614.94 | 3619.25 | +0.12% | Whirlpool×2 | $284k | 1,662 |
| | XAUm (Matrixdock) | `5aLhp9VnUEKcsdtkfsf2DUgpJfomx7GmYVny24dHUZoB` | Token-2022 | 9 | `matrixdock-gold` | 3619.50 | 3630.09 | +0.42% | Raydium CLMM | — | 319 |
| Some Bitcoin | **cbBTC** (Coinbase) | `cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij` | SPL Token | 8 | `coinbase-wrapped-btc` | 60,153 | 60,182.59 | +0.05% vs BTC | Phoenix+Scorch | — | 79,768 |
| | WBTC (Portal) / zBTC (Zeus) | `3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh` / `zBTCug3er3tLyffELcvDNrKkCymbPWysGcWihESYfLg` | SPL Token | 8 | `wrapped-bitcoin` / — | — | 60,193 / 60,113 | +0.07% / −0.07% | 2–3 hops | — | — |
| Dollars | **USDC** | `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` | SPL Token | 6 | `usd-coin` | 0.9996 | no swap | — | — | — | — |
| Euros | EURC | `HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr` | SPL Token | 6 | `euro-coin` | 1.086 | 1.0865 | — | Meteora DLMM | — | — |

Bold = what the issuer-choice algorithm (§5.1) picks today. Prices are per **UI token**, matching Coingecko once the scaled-UI multiplier is applied. All $5/$25/$100 quotes were routable. Price impact was ≤0.002 for every bold token, so a $5–$100 gift costs nothing extra in slippage.

### 0.2 Token-2022 facts that shape custody (read from mainnet)

| Mint family | Extensions (live) | What it means for Keepsake |
|---|---|---|
| xStocks (SPYx, NVDAx, AAPLx, TSLAx, QQQx) | permanentDelegate `5aMNNLQJwAEeoemTEMkv5NVjqKwvvefRYCQ5Z67HFvEq`; pausableConfig (authority `JDq14…`, paused=false); defaultAccountState=**initialized**; transferHook (authority set, **programId = None**); scaledUiAmountConfig (authority `S7vYF…`); confidentialTransferMint; tokenMetadata | The issuer can move or burn tokens from **any** account, our escrow vault included. It can pause every transfer, and it can switch on a transfer hook later. Displayed amounts must apply the multiplier. New accounts are not frozen. |
| Ondo (*on) | scaledUiAmountConfig, pausableConfig, defaultAccountState=initialized, transferHook (None), confidentialTransferMint; **no permanent delegate** | Same as xStocks, minus the delegate |
| Backpack Securities | permanentDelegate `2cVYp…`, pausable, hook (None), scaledUi (1.0) | Same as xStocks |
| PAXG | permanentDelegate = freeze authority `2apBG…`; **transferFeeConfig (0 bps now, authority can raise it)**; transferHook (None); mintCloseAuthority | Deposits and claims use `transfer_checked`, and accounting goes by the balance actually received. A vault holding withheld fees can't be closed until they are harvested. |
| XAUm | permanentDelegate, transferFeeConfig (0), pausable | Same as PAXG |
| XAUt0, cbBTC, WBTC, zBTC, USDC, EURC | Plain SPL Token | Simplest custody. USDC, EURC and cbBTC have freeze authorities. |

**Scaled UI amount trap (found in the spike).** The multiplier that counts is `newMultiplier` once `newMultiplierEffectiveTimestamp` has passed. SPYx moved from 1.00573 to 1.00747 on Oct 31 2026, and NVDAx moved to 1.00282 around 01:30 UTC today. With the stale multiplier, SPYx priced at $738.44. With the effective one it prices at $737.16, against Coingecko's $736.77. Rule: `ui = raw / 10^dec × effectiveMultiplier(now)`, computed in one shared helper with tests. The raw balance never changes when the multiplier does.

**Account sizes (measured).** An xStocks/Ondo ATA is 179 B (immutableOwner + pausableAccount + transferHookAccount) and costs 0.00155956 SOL. A PAXG ATA is 187 B (immutableOwner + transferFeeAmount + transferHookAccount) and costs 0.0016002 SOL. An SPL ATA is 165 B and costs 0.00148844 SOL. Mainnet rent works out to ≈5,080 lamports per byte including the 128 B overhead, lower than the old 6,960.

**Data caveat.** Onchain token info reports `mint_authority: null` for SPYx but `"yes"` for NVDAx. RPC shows both have an authority (`7pt9…`). The guard (§5.5) therefore takes authority facts from RPC and identity from Coingecko's issuer mapping. This mismatch goes in Docs → Limits.

### 0.3 Coingecko facts measured

- `/rwas/{id}?tokens=true` gives every issuer token with `platforms.solana` and `issuer_details`. This is the authoritative "which mints represent this asset" map: S&P 500 has 3 Solana tokens, NVIDIA 3, Apple 4, gold 6, Tesla 3, Microsoft 3, QQQ 3.
- `/rwas/markets` returns `tokenized_market_data`: tokenized gold market cap is $5.13B, NVIDIA $432M, S&P 500 $199M. This supplies the context line "You hold part of $5.1B of tokenized gold".
- `/simple/price` on Pro returns **73 fiat currencies**, probed in one call (`raw/fiat_probe.json`), including KES, UGX, GHS, XOF, XAF, ETB, ZMW and UZS. The advertised `supported_vs_currencies` lists only 46 fiat. TZS, NPR, QAR and 21 others are missing, so the currency picker shows the 73 and says so.
- `/coins/{id}/market_chart?days=365&interval=daily` returns 366 points. xStocks history starts Jul 1 2025 (`days=max`: 521 points), so "if given a year ago" works for every xStock.
- One-year results, Dec 3 2025 → Dec 2 2026, in USD: SPYx **+7.96%**, gold (PAXG) **−14.2%**, BTC **−34.1%**, NVDAx **−15.3%**, USDC −0.02%. **In rupees** SPYx returned **+12.2%** (₹61,203 → ₹68,657, from `/coins/sp500-xstock/history?date=02-12-2025`), because the rupee weakened. That gap is a real insight for gift recipients, and the gift page shows both figures.
- `/coins/sp500-xstock/tickers?depth=true` returns 33 venues with ±2% depth. Kraken SPYX/USD has $140k of depth above the price and a 0.014% spread. The Solana DEX tickers each show about $4.3k of depth with ~0.60% spread. These give a third, non-issuer reference price.
- Analyst key status: 500 rpm, 500k credits/month. Keepsake used 46 credits.

---

## 1. Product in one screen

| | |
|---|---|
| Who sends | Anyone with a Solana wallet holding USDC or SOL (Phantom, Solflare, Backpack). The sender is the crypto-literate side. |
| Who receives | Anyone. Signs in with email or Google through an embedded wallet. Never sees a seed phrase, a gas fee or a token symbol unless they ask. |
| What | 7 plain baskets: A slice of America (S&P 500), NVIDIA, Apple, Tesla, Gold, Some Bitcoin, Dollars (plus Euros) |
| How it's held | In our own **Keepsake escrow program** on Solana mainnet, in a vault account owned by the gift, until a one-time key from the link opens it |
| Data | Coingecko picks the token, prices it in 73 currencies, draws the ribbon, guards against fakes, and writes the receipt |
| Money in | 1% of each gift (Jupiter platform fee, taken in USDC) + $0.25 postage. Registry and Teams plans (§8) |
| Caps (beta) | $100 per gift, $1,000 per pot, $5 minimum |

---

## 2. Custody + escrow (the crux)

### 2.1 Options compared

| Option | Time lock enforced on chain | Token-2022 (xStocks/PAXG) | Pots (many senders) | Cancel before claim | Relayer-paid claim | Server never sees secret | Deploy cost | Build time | Judge's view of "Solana integration" |
|---|---|---|---|---|---|---|---|---|---|
| **(a) Own program, Pinocchio** | Yes (Clock sysvar) | Yes, via the token-program-agnostic `transfer_checked` CPI with remaining accounts passed through for a future hook | Yes (Contribution PDAs) | Yes (sender signer) | Yes | Yes (claim key is a signer) | ~30–45 KB → **0.15–0.23 SOL ($11–17) rent, refundable on `program close`**; ~2× that held for a few minutes while deploying (buffer + programdata) | 3.5 days incl. tests | Strongest: a real mainnet program built for the job |
| (a') Own program, Anchor 0.31 | Yes | Yes (`token_interface`) | Yes | Yes | Yes | Yes | Rise's Anchor `.so` was 305,360 B → **1.52 SOL ($111) rent**, ~3 SOL ($220) while deploying | 2.5 days | Same |
| (b1) TipLink-style keypair link: tokens sent to a fresh keypair whose secret is in the URL fragment | **No.** The link holder can move funds at any time. | Yes (it's an ordinary wallet) | Partly: anyone can send to the address, but there's no ledger and no refunds | Only by racing the recipient with the same key | Yes | Yes | 0 | 1 day | Weak ("a wallet in a URL") |
| (b2) Jupiter Lock (`LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn`, open source, audited, upgradeable) | Yes (cliff) | "Supported, but some extensions may conflict." Its own UI warns about transfer hooks. | No (one creator per escrow) | Configurable cancel mode, though sources conflict | Yes (recipient = gift keypair, which signs) | Yes | 0 | 1.5 days | Medium (a third-party lock) |
| (b3) Streamflow lock | Yes | Not confirmed in public docs for hooks or pausable mints; protocol fee | No | Yes | Yes | Yes | 0 + fee | 1.5 days | Medium |
| (b4) Squads v4 smart account | Time lock only on config transactions | Yes | Members, not guests | Members vote | Awkward | — | 0 | 3+ days | Wrong tool |
| (b5) Solana program-examples escrow | Not deployed: it's a code sample, and still Anchor | — | — | — | — | — | Same as (a') | — | — |
| (c) Hybrid: (b1) keypair for pots + (b2) Jupiter Lock for sealed gifts | Sealed gifts only | Mixed | Weak | Mixed | Yes | Yes | 0 | 2 days | Medium, and two trust stories to explain |

**Pick: (a) our own program in Pinocchio, with (c) as the written fallback.** Reasons:
1. It is the only option that does all four jobs (seal, pot, cancel, sponsored claim) in one trust story a newcomer can read in Safety ("the gift sits in a vault that only the link can open, and only after the date").
2. Pinocchio keeps the binary near 40 KB, so deploy rent is ~$15 at today's $73 SOL and comes back when we close the program after results. Anchor would tie up ~$111–220, over the ~$25 per-project budget.
3. Token-2022 support is simple without Anchor. `TransferChecked` has the same instruction layout (discriminator 12, `amount u64`, `decimals u8`) on both token programs, so one CPI builder takes the token program id from the mint's owner and appends `remaining_accounts` for any future transfer hook.
4. Judges score "meaningful use of Solana: programs, Actions/Blinks, payments". A purpose-built escrow on mainnet plus a Blink plus Solana Pay QR covers all three.

**Fallback trigger.** If the program isn't passing the LiteSVM suite plus the mainnet $2 round trip by **Dec 6 23:59 IST**, ship (c): keypair links for instant gifts and pots, Jupiter Lock for sealed gifts. Every UI string is kept honest about which mechanism holds which gift.

### 2.2 Program spec (`program/`, Pinocchio, Rust)

**Accounts**

| Account | Seeds | Size | Rent (mainnet) | Fields |
|---|---|---|---|---|
| `Gift` | `["gift", claim_pubkey]` | 232 B | ~0.00183 SOL | `disc u8, version u8, bump u8, kind u8 (0 single, 1 pot), status u8 (0 open, 1 accepted, 2 opened, 3 cancelled, 4 emptied), flags u8 (bit0 pot_closed, bit1 passphrase), token_program_kind u8, _pad u8`, `claim_key Pubkey`, `sender Pubkey` (cancel authority / pot organiser), `mint Pubkey`, `recipient Pubkey` (zero until accepted), `rent_payer Pubkey` (relayer, gets rent back), `unlock_ts i64`, `created_ts i64`, `total_in u64` (sum of balance deltas), `contributors u32, _pad u32`, `receipt_hash [u8;32]` (sha256 of the Coingecko "why this token" receipt JSON) |
| Vault | ATA(owner = Gift PDA, mint, token program) | 165 / 179 / 187 B | 0.00149–0.00160 | Ordinary token account, so explorers show "held by the gift" |
| `Contribution` | `["chip", gift, contributor]` | 96 B | 0.00113792 | `disc, bump, refunded u8`, `gift`, `contributor`, `amount_in u64` (balance delta), `ts i64`, `_pad [u8;5]` (notes live off chain in Firestore) |

**Instructions** (1-byte discriminator; every token movement uses `transfer_checked` against the vault's **live balance**)

| # | Name | Signers | Checks | Effect |
|---|---|---|---|---|
| 0 | `create` {kind, claim_pubkey, unlock_ts, receipt_hash, flags} | payer (relayer), sender | mint owner ∈ {Token, Token-2022}; vault = ATA(gift, mint); `unlock_ts` ≤ now + 20 y | Init Gift; vault created in the same tx by an `ATA create_idempotent` ix (payer = relayer) |
| 1 | `deposit` {mode: Exact(amount) \| Delta(pre_balance)} | contributor | gift open / accepted, not `pot_closed`; single gifts: contributor == sender | `transfer_checked` source → vault. In `Delta` mode amount = source.amount − pre_balance, so a Jupiter swap earlier in the **same tx** feeds the deposit exactly. Records the vault balance delta (handles transfer fees). For pots, init or update `Contribution`. |
| 2 | `accept` {recipient} | claim_key | status open | Binds the recipient (time capsule: "accept now, opens on the date"). After this, a leaked link is useless. |
| 3 | `open` {recipient?} | claim_key (if not accepted) **or nobody** (if accepted) | now ≥ unlock_ts; recipient_ata == ATA(recipient, mint, token program) | Transfers the **entire live vault balance** to the recipient ATA, harvests withheld transfer fees if any, closes vault and Gift; rent → `rent_payer` |
| 4 | `cancel` | sender | status open (not yet accepted) | Single gift: vault → sender ATA, close. Pot: status = cancelled (refunds via #5). |
| 5 | `refund` | nobody (crank) | status cancelled | Pays `contribution.amount_in × live_vault / remaining_in` to the contributor, closes the Contribution; the last refund closes the vault and Gift |
| 6 | `close_pot` | sender | kind pot | Sets `pot_closed` (no more chip-ins) |
| 7 | `sweep_empty` | nobody | vault balance == 0 and status ∉ {opened} | Closes accounts after an issuer seizure or burn; status emptied |

**Edge cases the tests must cover.** (1) The issuer's permanent delegate drains the vault mid-escrow: `open` delivers whatever is left and `sweep_empty` closes cleanly. (2) Mint paused: every transfer fails with a mapped error ("The issuer has paused transfers of this token. Your gift is safe; try again later."). (3) Transfer fee raised to N bps: deposits record the net amount, and `open` harvests before closing. (4) A transfer hook is enabled later: the client resolves the `ExtraAccountMetaList` and passes the accounts through. (5) Delta deposit with a negative delta reverts. (6) A second `open` reverts because the Gift is closed. (7) `cancel` after `accept` reverts. (8) Clock drift: `unlock_ts` is compared with the `Clock` sysvar, and the UI says "opens on Dec 20 (UTC)".

**Permanent-delegate honesty (Safety page).** "xStocks and PAXG are issued with a power that lets the issuer move or burn tokens from any account, including a Keepsake vault. Issuers use it for legal orders and corporate actions. Keepsake can't block it, and no wallet can. If it ever happens to a gift, the gift page says so and links the transaction." Ondo tokens don't carry a delegate, but they are pausable. XAUt0, cbBTC and USDC carry none of these powers apart from freezing.

**Tests.** Rust LiteSVM with the bundled Token and Token-2022 programs. Fixtures are real mainnet mint accounts dumped with `solana account -um <mint> --output json` (SPYx, SPYon, PAXG, XAUt0, USDC), so extension configs are real. We also re-create local mints we control with the same extensions to drive the delegate, pause and fee cases. Then a fork rehearsal: `solana-test-validator --url mainnet-beta --clone <mints> --clone-upgradeable-program <none>` plus the TS client. Then the mainnet $2 round trip.

**Toolchain (checked in WSL today).** solana-cli 4.2.2 (Agave), cargo-build-sbf 4.1.0 (platform-tools v1.54), anchor-cli 0.31.1 (not used), rustc 1.99.1, node 22.23.5. Pinocchio and LiteSVM crates aren't cached yet, so the first build downloads them. No surfpool, so use `solana-test-validator --clone` instead.

### 2.3 Claim cryptography (the server never sees the claim secret)

1. **Sender's browser** draws `s = crypto.getRandomValues(32 B)`.
   - Plain gift: claim key = Ed25519 keypair from seed `s`.
   - Protected gift (printed cards): `s' = HKDF-SHA256(ikm = s ‖ scrypt(passphrase, salt = "keepsake/v1" ‖ giftAddress, N=2^15, r=8, p=1), info = "keepsake/claim/v1")`, and the claim key comes from `s'`. The QR carries `s`; the passphrase is spoken or handwritten.
2. **Link** `https://<site>/g/<giftAddress>#<base58(s)>` (≈44 chars after `#`). Browsers never send the fragment to servers. `/g/*` and `/card/*` set `Referrer-Policy: no-referrer` and a strict CSP (scripts from self + Privy only, no analytics, no third-party fonts at runtime because fonts are self-hosted by `next/font`). After reading the fragment, the page calls `history.replaceState` to drop it from the address bar and keeps `s` in memory only.
3. **Private message.** `k_msg = HKDF(s or s', info = "keepsake/msg/v1")`. The note, sender name, occasion and photo are encrypted with AES-256-GCM in the sender's browser. Only ciphertext reaches Firestore, so even we can't read "Love, Aunt Rita". Public metadata is just what's already on chain (mint, amount, unlock date).
4. **Create tx** (sender signs; relayer pays fees and rent): `ComputeBudget` → `ATA create_idempotent(vault)` → `keepsake::create` → [Jupiter swap instructions USDC→asset, platformFeeBps=100, fee taken in USDC] → `keepsake::deposit(Delta)` → `USDC transfer $0.25 postage → treasury`. The claim *public* key is an instruction argument.
5. **Open tx.** The recipient's browser derives the keypair and calls `POST /api/claim/prepare {gift, recipient}`. The server builds the v0 tx [`ComputeBudget`, `ATA create_idempotent(recipient)` payer=relayer, `keepsake::open`] with fee payer = relayer and returns the unsigned message. **The browser decodes it and refuses to sign unless** program ids ⊆ {ComputeBudget, ATA, Keepsake}, the `open` ix targets this gift, the destination equals ATA(recipient, mint, token program) and the fee payer is the relayer. It then signs the message bytes with the claim key and posts `{gift, signature}` to `/api/claim/submit`. The server checks the message hash matches the one it cached for 90 s, adds the relayer signature, simulates, sends and confirms. **The server only ever sees one signature over one message, and that message fixes the recipient.** It can't redirect funds and can't reuse the signature: the Gift closes, and the blockhash expires.
6. **Bearer-link risk, stated plainly.** Anyone holding the full link can open an unprotected, unsealed gift. Mitigations: protected gifts (passphrase), `accept` on first visit (which binds the gift to the recipient's wallet), sender cancel until accepted, and the "Who opened it" line on the sender's My gifts page.

### 2.4 Fee sponsorship (measured rents, SOL = $73.02)

| Who pays | Item | SOL | $ | Recovered? |
|---|---|---|---|---|
| Relayer at create | Gift PDA 232 B | 0.00183 | 0.134 | Yes, at open/cancel → relayer |
| Relayer at create | Vault ATA (xStock 179 B) | 0.00156 | 0.114 | Yes, at open/cancel |
| Relayer at open | Recipient ATA (179 B) | 0.00156 | 0.114 | No (the recipient keeps the account) |
| Relayer | Tx fees: create (2 sigs) + open (2 sigs) + priority (~2×10⁵ CU × 5,000 µlamports) | ~0.000022 | 0.0016 | No |
| Contributor (pot) | Contribution PDA 96 B | 0.00114 | 0.083 | Yes, to relayer at close (contributor pays via postage) |

**Per gift: ~0.0035 SOL ($0.26) working capital, recycled, plus ~0.0016 SOL ($0.12) spent.** Covered by the $0.25 postage. One exit conversion (asset→USDC) is sponsored per gift (≈0.0015 SOL USDC ATA + fees).

**Relayer rules (PLAYBOOK J1/J7).** Sponsor only transactions the server built, with an allowlisted program set (Keepsake, ATA, ComputeBudget, Jupiter v6 `JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4` for exits). Pace per IP, per gift and overall. Reserve floors by class: opens and cancels keep working down to 0.01 SOL; creates pause below 0.03 SOL; exits pause below 0.05 SOL. `GET /api/health` prints the relayer balance against each floor. A notice bar appears on every page while anything is paused. One-line top-up script.

---

## 3. Recipient onboarding without crypto knowledge

| Option | Free tier (Dec 2026) | Solana | What we create | Notes |
|---|---|---|---|---|
| **Privy (Stripe)** | 0–499 MAU, 50k signatures/mo, $1M volume/mo | Embedded Solana wallets | App at dashboard.privy.io → **App ID** (public) + App Secret (server) + allowed origins | Email OTP, Google, Apple. Key export available to the user. **Chosen.** |
| MetaMask Embedded Wallets (ex-Web3Auth) | 1,000 monthly active wallets | Yes | Client ID in dashboard | Good backup, heavier SDK |
| Phantom Connect | Free | Native | Portal app + App ID | **The Portal is "not accepting new applications"** (docs.phantom.com/phantom-connect), so it's out unless the user already has an app |
| Dynamic / Para | Free dev tiers | Yes | Env ID | No advantage here |
| Device key + passkey backup | Free | Yes | Nothing | Lose the phone, lose the gift. Offered only as "Keep it on this phone (advanced)". |

**Simplest honest choice:** Privy email or Google login, an embedded Solana wallet created silently, and "I already have a Solana wallet" (wallet-standard: Phantom, Solflare, Backpack) as a secondary link. **The recipient never has to sign to open**: the claim key signs, the relayer pays. Privy signs only for exits.

**Exit path** (gift page → "Use it"):
- Keep it (default).
- Turn it into dollars: Jupiter `/swap-instructions` asset→USDC, assembled into a v0 tx with the relayer as fee payer and the Privy wallet as owner. One sponsored exit per gift.
- Send dollars to an exchange: paste a Solana USDC deposit address. The app checks the address is on the curve or is an ATA owner, shows a "Solana network only" warning and runs a test send of $1 first if the balance is ≥ $20.
- Export the wallet key (Privy).

No fiat off-ramp during the event (MoonPay KYC isn't available in India; see memory). Docs say so.

---

## 4. Eligibility and compliance

**Sources.** Ondo docs (`docs.ondo.finance/ondo-global-markets/eligibility`) list as **prohibited**: US, Canada, Russia, Belarus, Iran, North Korea, Cuba, Syria, Sudan, South Sudan, Somalia, Libya, Myanmar, Afghanistan, Venezuela, and occupied Ukrainian regions. **Restricted** (eligibility requirements apply): EEA, UK, Switzerland, Brazil, Hong Kong, Singapore, Malaysia. Kraken's xStocks pages say xStocks are not available in the US, UK, Canada, Australia (and Belgium in some locales), plus "prohibited regions"; EEA users must pass a questionnaire. RESEARCH.md adds Switzerland. **Day-3 task:** read Backed's Base Prospectus restricted list and pin the date read in Docs.

**Rule table (conservative union, shipped as `lib/eligibility.ts`, versioned, dated):**

| Recipient country | Stocks (xStocks) | Stocks (Ondo) | Gold | Bitcoin | Dollars/Euros |
|---|---|---|---|---|---|
| US | No → becomes **Gold (PAXG)** or Dollars | No | PAXG only (XAUt0 excludes US persons) | cbBTC | USDC |
| UK, EEA, CH, CA, AU, BE | No → becomes Gold or Dollars | No (UK/EEA/CH "restricted", treated as no) | XAUt0 / PAXG | cbBTC | USDC / EURC |
| Sanctioned list (above) | No gift at all | No | No | No | No |
| Everywhere else (India, Philippines, Nigeria, UAE, Indonesia, Kenya, Mexico…) | Yes | Yes (only if pools are deep enough, §5.1) | Yes | Yes | Yes |

**How the country step works.**
1. At create, the sender answers "Where does Maya live?" (default from the `x-vercel-ip-country` header, editable). A restricted pick changes the basket live, with one line of explanation: "Tokenized stocks aren't offered to people in the UK. Maya's gift will be gold instead."
2. At open, the recipient confirms "I live in …". If the answer is restricted for the gift's asset, the open tx becomes **open + convert** in one atomic tx: vault → claim-key ATA → Jupiter swap → recipient gets XAUt0/USDC only. The restricted recipient never holds the stock token.
3. Self-declared, and the Docs say so. No KYC. Caps: $100 per gift, $1,000 per pot.

**Disclaimers** (footer + create summary + gift page): "Keepsake is software, not a broker or adviser. Tokenized stocks are issued by Backed Assets (xStocks) and Ondo Global Markets under their own terms; they track the share price but aren't the share itself and carry no voting rights. Prices move: a gift can lose value. Nothing here is investment advice." The numbers we show are objective: price, cost vs cross-issuer price, depth, history. They are never "buy" signals.

**India context (builder).** India isn't on any issuer's restricted list. For Indian recipients, gains on crypto assets ("VDAs") are taxed at 30% with 1% TDS on transfers above the thresholds, and gifts from non-relatives above ₹50,000 a year are taxable income. The $100 cap (≈₹9,300) keeps any one gift under that line, and the Docs carry a plain-words note. Keepsake never holds user funds: the sender swaps in their own wallet, and the program holds the gift. This is a hackathon beta with a disclaimer, not legal advice. Before any launch beyond the event, a fintech lawyer should review it (roadmap item).

---

## 5. Coingecko data at work (heavy by design)

### 5.1 Issuer choice ("why this token")

For basket B and amount A (USD) at time t:
> **Superseded by the code (Dec 4 2026, rounds 2 and 3).** This section is the original plan; what runs is in `lib/pick.ts`, `lib/choose.ts` and `README.md`. Candidates are our reviewed catalogue, gated by `/rwas/{id}?tokens=true` (not discovered from it). Depth is `cost_to_move_up/down_usd` from `/coins/{id}/tickers?depth=true` over the token's own Solana pools, not pool TVL (`/pools` is no longer called). The floor is 20 times the gift and never under $2,500, not $100k. The reference is a median of independent sources (same-issuer tokens skipped, at least 3 wanted, the registry's all-issuers price shown as a cross-check only). Within the sources' own spread, the cost difference is called a tie. The receipt line reads "Only token that passed" or "Best of the tokens that passed", never "We chose". The guard confirms identity only. The /rwas/markets cache is 5 minutes, not 6 hours.

1. **Candidates.** `/rwas/{rwaId}?tokens=true` → tokens with `platforms.solana`. Keep issuers with published holder terms (xStocks, Ondo; gold: Tether, Paxos, Matrixdock; BTC: Coinbase, Portal). Drop anything paused (RPC) or ineligible for the recipient's country (§4).
2. **Identity check.** `/coins/{tokenId}` → `detail_platforms.solana.contract_address == mint` and `decimal_place == mint.decimals` (RPC), plus `/onchain/networks/solana/tokens/{mint}/info` → `gt_verified == true`.
3. **Cost.** Jupiter quote USDC→mint for A (ExactIn), converted to UI amount with the effective multiplier, gives the effective price p_eff. Reference price p_ref = median of {Coingecko `/simple/price` for every issuer token of B, top-3 CEX `converted_last.usd` from `/coins/{id}/tickers?depth=true` weighted by volume}. **cost_vs_ref = p_eff / p_ref − 1.**
4. **Depth.** Σ `reserve_in_usd` from `/onchain/networks/solana/tokens/{mint}/pools`, plus ±2% depth from DEX tickers. Exclude a token if its pools hold < $100k or cost_vs_ref > +1%.
5. **Pick** the lowest cost_vs_ref. Ties within 0.05% go to the deeper pool, then to more holders (`/onchain/.../info` `holders.count`).
6. **Receipt** (JSON, sha256 → `Gift.receipt_hash`, stored in Firestore, shown on the gift page and on `/r/<hash>`): inputs, every candidate's numbers, the rule applied, timestamps, endpoint list. **One-line form** (today's live numbers):
   - "We chose NVDAx. $100 of it costs 0.14% less than the cross-issuer price, while the same $100 of NVDAon would cost 2.2× the share price: its Solana pools hold $11k against NVDAx's $5.2M."
   - "We chose SPYx: $100 buys 0.28% more of the S&P 500 than SPYon, and SPYx pools hold $4.3M."
   - "We chose XAUt0 for gold: 0.14% cheaper than PAXG for $25 today and $1.2M in pools. (PAXG for US recipients.)"
   - The Docs show why the cheapest quote isn't always the pick, using a live case: Backpack's SPY filled 0.04% cheaper at $100, but it routes through 3 hops and its holder terms aren't published for gift recipients.

*Not the Builder Kit "issuers side by side" recipe.* The comparison is one line inside a gift receipt that drives a purchase. There's no issuer-comparison table as a product.

### 5.2 Live value in the recipient's currency

`/simple/price?ids=<all catalogue ids>&vs_currencies=<73 fiat>&include_24hr_change=true&include_last_updated_at=true`: **one call** prices the whole catalogue in every currency. Cached 60 s (Next data cache, shared across functions). The gift page ticks gently on refresh, using tabular figures, and shows "as of 14:02, Coingecko".

### 5.3 Growth since the gift, and "if given a year ago"

- **Since gift:** `/coins/{id}/market_chart/range?vs_currency={fiat}&from={gift_ts}&to={now}`, cached per (token, fiat, day). Shows "₱1,599 → ₱1,662 (+3.9%) since Rita sent it. In dollars: +2.1%. The gap is the peso."
- **A year ago:** `/coins/{id}/market_chart?days=365&interval=daily&vs_currency={fiat}`, cached daily per (token, fiat). "Given a year ago, this gift would be ₹2,612 today (+12.2% in rupees, +8.0% in dollars)." Losses are shown the same way: gold −14.2%, Bitcoin −34.1%.
- **Ribbon data:** the same series, downsampled to 120 points (largest-triangle-three-buckets).

### 5.4 Pots priced for every guest

Each guest sees the pot total and their own chip-in in their own currency (from `x-vercel-ip-country` or the picker), all from the one cached `/simple/price` call. The pot page also says "Priya & Arjun's pot holds 0.83 g of gold, part of $5.13B of tokenized gold on all chains" (`/rwas/markets`).

### 5.5 Fake-token guard

Wherever a mint appears (vault, a pasted "check a token" box on the gift page and in Docs):
`/onchain/networks/solana/tokens/{mint}/info` (gt_verified, gt_score and details, holders, categories, mint/freeze authority), plus a lookup of the mint in our catalogue map built from `/rwas/{id}?tokens=true` and `/coins/{id}`, plus RPC (program owner, extensions, paused).
Verdicts: **"Real: NVIDIA xStock by Backed, Coingecko id nvidia-xstock"** / **"Not a known tokenized stock: this mint isn't listed by Coingecko for any real-world asset"**. The live demo pastes `/onchain/search/pools?query=TSLA&network=solana` look-alikes. A "TSLA" mint `TSLAqBbv…` turns out to be Backpack Securities' real token, and the guard says exactly that, which proves the guard doesn't just flag unfamiliar tickers.

### 5.6 Anniversary card

On each yearly anniversary of a gift, `/g/<id>` shows the anniversary version: value then vs now in the recipient's currency, the year's ribbon, and the best and worst month (from `market_chart`). The OG image is regenerated so a reshared link previews "Aunt Rita's gift, one year on". If the recipient opted in at open, an email nudge goes out (Resend free tier, post-event).

### 5.7 Endpoints and call volumes (Analyst key; Keepsake budget ≤ 60k credits/month of the shared 500k)

| Endpoint | Powers | Cache | Calls/day |
|---|---|---|---|
| `/simple/price` (catalogue × 73 fiat) | Every live value, pot totals, landing shelf | 60 s | 1,440 |
| `/rwas/{id}?tokens=true` (8 baskets) | Candidate map, guard | 24 h | 8 |
| `/rwas/markets?per_page=100` | Context lines | 6 h | 4 |
| `/coins/{id}` (15 tokens) | Identity, decimals, image, ATH | 6 h | 60 |
| `/coins/{id}/tickers?depth=true` (8 picked) | Reference price, depth | 30 min | 384 |
| `/coins/{id}/market_chart?days=365` × fiat in demand | Ribbon, "a year ago" | 24 h per (token, fiat) | ~60 |
| `/coins/{id}/market_chart/range` | Since-gift growth | 24 h per (token, fiat, day) | ~40 |
| `/coins/{id}/history?date=` | Gift-day snapshot for anniversary cards | Forever | ~5 |
| `/onchain/networks/solana/tokens/{mint}/info` | Guard, holders, gt_score | 24 h | 15 + on-demand ~20 |
| `/onchain/networks/solana/tokens/{mint}/pools` | Depth for issuer choice | 15 min | 1,440 (15 × 96) |
| `/onchain/simple/networks/solana/token_price/{mints}?include_total_reserve_in_usd=true` | On-chain price cross-check, one call | 5 min | 288 |
| `/onchain/search/pools?network=solana` | Guard demo / search | On demand | ~10 |
| `/key` | `/status` page | 1 h | 24 |
| **Total** | | | **≈3,800/day ≈ 114k/month.** Trim `/pools` to every 30 min and tickers to hourly → **≈2,400/day ≈ 72k/month**; the final cap at 60k means pools every 45 min. |

Client: `lib/cg.ts` (`import "server-only"`). Pro base + header from env, a request gate (max 4 in flight, ≥120 ms between starts), backoff on 429/5xx (1 s, 2 s, 4 s, jitter), Next `fetch` revalidate per row above, and a stale-while-error fallback returning the last good value with `stale: true`, so the UI shows "as of 14:02" instead of "—". Every response surface carries "Data provided by Coingecko" (linked to coingecko.com/en/api) near the number, and pool depth carries "On-chain data provided by GeckoTerminal".

---

## 6. Flows

### 6.1 Send a gift (sender, desktop or phone)
1. **Occasion:** birthday, wedding, new baby, graduation, thank you, work anniversary, just because. Sets card art and copy.
2. **What:** basket shelf, each box with its live price in the sender's currency, 1-year ribbon, and today's pick plus its one-line reason.
3. **How much:** amount in the sender's currency (₹2,329 = $25). Shows the token amount, fee 1%, postage $0.25, and "they'll see ≈ ₱1,599".
4. **Who:** recipient's first name and country (eligibility swap shown inline).
5. **Card:** message (Caveat handwriting preview), sign-off, card design (3 per occasion), optional photo, optional passphrase ("for printed cards").
6. **When:** now, or "Seal until" a date (birthday, wedding day, 18th birthday, capped at 20 years).
7. **Wrap and pay:** connect wallet → summary → sign once (create + swap + deposit + postage in one v0 tx, relayer as fee payer). Buttons lock while in flight. The steps show "Buying SPYx… Sealing the vault… Done".
8. **Done:** the gift box closes on screen. Copy link, share (WhatsApp/Telegram/email intents carry only the link), show QR, print card, "Save a copy on this device" (IndexedDB). Proof: tx signature, vault address and receipt link.

### 6.2 Open a gift (recipient, phone first)
1. Scan or tap the link → **box with ribbon** (`/g/<id>`). The ribbon is the asset's price history and the tag reads "For Maya, from Rita". The tag decrypts locally.
2. Sealed? Then "Opens on 20 Dec 2026". "Accept it now" signs in and binds the gift to her (`accept`).
3. "Open your gift" → sign in (Privy email OTP / Google) → confirm country → **untie** (signature moment, §9.4) → relayer submits `open`.
4. **Opened:** value now in her currency, growth since the gift, "a year ago" line, what it is in plain words, "Verified: real SP500 xStock", where it's held (her wallet, explorer link), what she can do (keep / turn into dollars / send to an exchange), and the receipt.

### 6.3 Group pot (registry)
1. Organiser: `/pot/new` → names, occasion, date, asset (gold default for weddings, editable), goal (optional), cover photo, public or unlisted → wallet signs `create(kind=pot)`. They get **two links**: the public chip-in page `/pot/priya-arjun` and the **private claim link** for the couple (fragment key, like a gift; optionally sealed until the wedding day).
2. Guest: opens the pot page → amount in their currency → name plus a short note (public, as guests intend) →
   - **Wallet on this device:** sign [Jupiter swap USDC→XAUt0 + `deposit(Delta)` + Contribution init].
   - **Solana Pay QR** (`solana:https://<site>/api/actions/pot/priya-arjun?amount=25`): a transaction request any Solana Pay wallet can scan (Phantom/Solflare mobile).
   - **Blink:** the same Action URL. `actions.json` maps `/pot/*` to `/api/actions/pot/*`. GET returns icon/title/amount buttons ($10/$25/$50/custom); POST returns the base64 tx. Headers: `Access-Control-Allow-Origin: *`, `X-Action-Version: 2.4`, `X-Blockchain-Ids: solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`. X unfurl needs the Dialect registry, whose status is unclear (Dialect's developer services were reported offline Nov 10 2026), so the in-app Blink card and dial.to link are the primary path, and X unfurl is a bonus.
3. The chip-in slip drops into the box (motion), the total updates for everyone (poll `/api/pot/<slug>` every 10 s, which reads the vault from RPC), and the contributor wall gains a card.
4. Couple opens with the claim link, same as §6.2. The organiser can `close_pot`, or `cancel`, which triggers pro-rata refunds via the crank.

### 6.4 Time capsule
`unlock_ts` is set at create and enforced by the program. Before the date: the seal with a countdown, and "Accept now". At or after the date: an accepted gift is released by anyone, either when the recipient visits (the page triggers a relayed `open`) or by a daily keeper (GitHub Actions workflow calling `/api/keeper` with `ADMIN_TOKEN`; Cloud Scheduler's 3 free jobs are taken by Sheaf until Dec 15). An unaccepted gift opens on the recipient's next visit.

### 6.5 Printed card
`/card/<id>#<s>`, available only from the sender's Done page or My gifts (the fragment is known locally). Print CSS for A5 landscape, folded to A6:
- Front: the ribbon artwork (price history up to the gift day) and the occasion line.
- Inside left: the message in handwriting.
- Inside right: the QR (generated client-side with `qrcode`, never sent), "1. Scan 2. Sign in with your email 3. Untie", the passphrase line if protected, and the seal date.
- Back: the wordmark and "No crypto knowledge needed."

"Save as PDF" uses the browser print dialog. No server-side PDF, because the server must not see the secret.

---

## 7. Information architecture (every page, top to footer)

The global header has the wordmark (ribbon-knot glyph), How it works, Registries, Pricing, Docs, plus "Open a gift" (opens a paste-a-link sheet) and **Send a gift**. On phones, a Menu button opens a sheet (no sideways strip). The global footer has three groups (Use / Read / About), the data attribution (Coingecko, GeckoTerminal), the program id with an explorer link, the live relayer status dot, the changelog, and the disclaimer.

| Page | Sections, top to footer | 390 px behaviour |
|---|---|---|
| `/` Landing | 1 Hero: live gift box, ribbon = SPYx 1-year in the visitor's currency, tag "₹2,329 of the S&P 500", CTAs Send a gift / Open a sample gift · 2 "What's inside" shelf: 7 boxes with live price, ribbon and today's pick line · 3 How it works (4 steps; really a sequence) · 4 Real gifts on mainnet (latest opened/sealed/pots, anonymised city + value + tx link; honest count) · 5 Registries: the live demo pot with progress + QR · 6 Time capsule: a sealed real gift with countdown · 7 Why this token: live NVDAx vs NVDAon receipt · 8 Safety in plain words · 9 Where it works: country lookup ("In the UK, stock gifts become gold") · 10 Pricing teaser · 11 FAQ (8) · 12 Closing CTA · footer | Box full width, then "Send a gift" right under it (B3); shelf becomes a 2-column grid of boxes; mainnet feed becomes cards |
| `/send` Create | Stepper (7 steps, §6.1), a live summary rail (desktop right; phone collapsible bottom sheet), receipt preview, disclaimers, Done screen with share/QR/print/proof | One step per screen; sticky bottom action bar (Back / Continue) ≥ 48 px |
| `/g/[id]` Gift / claim | States: loading (box-sized skeleton) / sealed / ready / opening / opened / opened-by-someone-else / cancelled / emptied by issuer / paused by issuer / not found / bad link (no fragment). Opened sections: value hero · growth since gift (ribbon laid flat, labelled) · "a year ago" · what it is · verified badge + guard detail · where it's held · Use it (keep / dollars / exchange / export) · receipt · safety · footer | Box, then the primary action ("Open your gift") in the first viewport; the value hero stays sticky while the ribbon chart scrolls |
| `/pot/new`, `/pot/[slug]` | Cover (names, date, photo) · the pot box filling with slips · total in your currency + goal · Chip in panel (amount, name, note, wallet / QR / Blink) · contributor wall · what's inside + receipt · how the couple opens it · FAQ · organiser panel (claim link handover, close, cancel) · footer | Chip-in panel directly under the box; QR behind "Pay from another phone" |
| `/me` My gifts | Tabs Sent / Received / Pots. Sent: status, value, opened-by, cancel (confirm dialog, G13), reprint card. Received: value now, growth, Use it. Empty states with next steps | Cards, no tables |
| `/card/[id]` Print | Screen preview of the folded card (front/inside/back), Print button, print stylesheet | Preview stacks vertically; print is the same |
| `/r/[hash]` Receipt | Plain-words summary, the full candidate table (numbers, sources, timestamps), hash check against chain | Table → cards |
| `/docs` (designed booklet, §9.6) | How it works · Safety (custody, link key, issuer powers, what we can't do) · Data sources (every endpoint in §5.7 with its last fetch time from our cache) · Issuer choice method · Program (accounts, instructions, ids, verify build, tests count, SECURITY summary) · Actions & API (`/api/actions/pot/*`, `/api/catalogue`, `/api/guard?mint=`) · Eligibility table (dated) · Limits & known issues · Glossary for newcomers | Section index becomes a "Sections" button opening a sheet |
| `/pricing` | Personal / Registry / Teams cards with what each includes · worked example ($40 gift → you pay $40.65) · cost transparency (network costs we pay per gift, from §2.4) · FAQ | Stacked plans, Personal first |
| `/about` | Why (Stockpile shut down, cash envelopes, newcomer pains) · who builds it · roadmap · changelog · contact | — |
| `/status` | Relayer balances vs floors, program id + upgrade authority, RPC health, Coingecko cache freshness per endpoint, credits used this month | — |
| `/practice` | Devnet mode: a test wallet created in the browser + one-tap faucet of practice USDC (devnet Token-2022 "Practice S&P" mint with the same extensions, priced off the real SPYx price). Banner on every page while practice is on. | — |

---

## 8. Business

**Segments**
1. **Personal gifting** (birthdays, Diwali/Eid/Christmas, graduations), across borders first: the Indian, Filipino and Nigerian diasporas send money home, and a gift beats a transfer.
2. **Registries** (weddings, new babies, coming-of-age): "first portfolio" pots, sealed until the day. Paying customer: the organiser (Priya), who'd otherwise collect cash envelopes and spreadsheets.
3. **Teams** (work anniversaries, spot awards) for remote companies paying people in many countries: one CSV upload, each person gets the gift in their currency, with eligibility handled.

| Plan | Price | Includes |
|---|---|---|
| Personal | Free to send; **1% of the gift (min $0.25) + $0.25 postage** | Every basket, sealing, printed card, claim fees paid for the recipient |
| Registry | **$19 one-time per pot**, plus 1% on each chip-in (paid by the guest) | Custom pot address and cover, thank-you list export (CSV), 6 card designs, $5,000 cap after review, no Keepsake branding on the card back |
| Teams | **$79/month** (30 gifts included, then $2/gift) + 0.5% | CSV upload, scheduled anniversary gifts, branded cards, invoices, API |

**Unit economics.** A $40 gift earns $0.40 + $0.25 = $0.65, costs $0.12 in network spend (§2.4) → **$0.53 gross**. Working capital of $0.26 per open gift is recycled. Why people pay: it's cheaper than a remittance plus a broker, the gift arrives in a form that grows, and the claim is effortless. The pricing page shows these numbers.

---

## 9. Design system

### 9.1 Pass 1 (first instinct) → review → Pass 2

- **Pass 1** reached for kraft-paper beige, a soft serif display (Fraunces), red ribbon and gold. That's the cream/serif/terracotta default in gift wrap, and kraft beige is just cream with a story.
- **Review against the brief.** Keepsake's world is the **keepsake box and the envelope liner**: cool cotton card stock, the plum velvet lining a jewellery box, grosgrain ribbon, a foil-stamped seal, lilac tissue paper. The data is the ribbon. So the base goes cool (card stock in daylight), and dark mode becomes "inside the box" (velvet), not generic black. Fraunces is replaced by an engraved-stationery face used small. Gold is demoted from "brand colour" to the seal only, so "gold = money" doesn't become decoration.

### 9.2 Tokens

| Token | Light (daylight on the card) | Dark (inside the box) | Use | Contrast (measured) |
|---|---|---|---|---|
| `--card` | **#F1F0F6** cool cotton card stock | **#1B1121** velvet night (plum black) | Page background (`body` explicit) | — |
| `--ink` | **#24203F** letterpress violet-navy | **#F2ECF6** | Text | 13.7:1 / 15.8:1 |
| `--velvet` | **#4A1C4C** box lining plum | **#2C1B33** lining | Primary buttons (white text 13.5:1), the box interior, the hero band | button text 13.5:1 / 13.8:1 |
| `--ribbon` | **#B8325C** grosgrain rose | **#F27396** | The ribbon, focus ring, the one live accent | 5.1:1 / 6.7:1 |
| `--foil` | **#8E6E1F** foil stamp | **#E2C36E** | Seals (sealed-until stamp, verified mark) and large numerals only, never body text | 4.2:1 (large/graphics only) / 10.7:1 |
| `--tissue` | **#E3DCEF** lilac tissue | **#3A2944** | Envelope liners, secondary surfaces, inputs | — |

**Asset ribbon colours** (information, not decoration; each passes ≥4.5:1 on its card): stocks = `--ribbon`; gold = `--foil`; Bitcoin = satin indigo #3A4AA0 / #9DA8F0; dollars and euros = banknote sage #2F6B4F / #7CC6A0. Charts and legends use the same mapping.

Theme: `prefers-color-scheme` under `:root:not([data-theme="light"])`, and again under `:root[data-theme="dark"]`. A toggle sits in the footer.

### 9.3 Type

| Role | Face (Google Fonts, self-hosted via next/font) | Use |
|---|---|---|
| Display | **Gloock** 400 | Card-title headings only, never above 48 px. Engraved-stationery high contrast, the voice of a printed card |
| Text/UI | **Hanken Grotesk** 400/500/600, `font-variant-numeric: tabular-nums` on every amount | Everything else |
| Hand | **Caveat** 500 | The sender's own note and sign-off on cards, never UI |

Scale (classic, base 16): 12 · 14 · 16 · 18 · 21 · 24 · 36 · 48. Body 16/1.55, measure ≤ 68ch. Headings 1.15 with −0.01em tracking. Amounts on the opened gift are 48 px Gloock numerals with tabular figures on. Sentence case everywhere. Labels are plain words above inputs, not tracked caps.

### 9.4 Layout concept: "the gift table"

(Figures inside the wireframes are illustrative layout text; the build uses live values only.) Content sits in one centred 720 px column (a letter's width). The gift object (box, envelope, pot) sits on a full-bleed "table" band in `--tissue`, and everything else stays left-aligned in the column. Desktop uses a 2-column split only where a summary rail genuinely helps (create flow, receipt).

```
DESKTOP 1440 — landing hero + shelf
┌──────────────────────────────────────────────────────────────────────────┐
│ (knot) Keepsake   How it works  Registries  Pricing  Docs   Open a gift [Send a gift]│
├──────────────────────────────────────────────────────────────────────────┤
│░░░░░░░░░░░░░░░░░░░░░░░░ tissue "table" band ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░│
│░░   Give a slice of something real.            ┌───────────────────┐  ░░│
│░░   Gold, the S&P 500, Bitcoin or dollars,      │  velvet gift box  │  ░░│
│░░   in a link or a printed card. They open it ~~│~~~ribbon=SPYx 1y~~│~~░░│
│░░   in their own currency.                      │      (bow)        │  ░░│
│░░   [Send a gift]  Open a sample gift           └──────┬────────────┘  ░░│
│░░                                         tag: ₹2,329 of the S&P 500 ░░│
│░░                                         Data provided by Coingecko ░░│
├──────────────────────────────────────────────────────────────────────────┤
│  What's inside                                                           │
│  [box S&P]  [box NVIDIA] [box Apple] [box Tesla] [box Gold] [box BTC] [Dollars]│
│   ₹68,657    ₹14,320     …   each: ribbon 1y · "We'd buy SPYx today: …"   │
└──────────────────────────────────────────────────────────────────────────┘

PHONE 390 — gift page (/g/id), primary surface
┌──────────────────────────┐
│ (knot) Keepsake    Menu  │
│░░░░░░░░░░░░░░░░░░░░░░░░░░│
│░  ┌──────────────────┐  ░│
│░  │   velvet box     │  ░│
│░ ~│~~ribbon (price)~~│~ ░│
│░  │      (bow)       │  ░│
│░  └──────────────────┘  ░│
│░  For Maya, from Rita    ░│
│░░░░░░░░░░░░░░░░░░░░░░░░░░│
│ [   Open your gift   ]   │  ← 52 px, first viewport
│ Sign in with email. No   │
│ crypto knowledge needed. │
│──────────────────────────│
│ What's inside            │
│ ₱1,599 of the S&P 500    │
│ +3.9% since Dec 13       │
│ Data provided by Coingecko│
│ … safety · receipt · FAQ │
└──────────────────────────┘

PHONE 390 — opened state
┌──────────────────────────┐
│  ₱1,662                  │  48 px Gloock, tabular
│  of the S&P 500 (SPYx)   │
│  +3.9% in pesos · +2.1% $│
│ ~~~ribbon laid flat~~~~~ │  labelled: Dec 13 ₱1,599 → today
│  Verified: SP500 xStock  │  (foil seal)
│ [ Keep it ]  Use it ▾    │
│  Given a year ago: ₱1,727│
│  Why this token (receipt)│
└──────────────────────────┘

PHONE 390 — pot
┌──────────────────────────┐
│ Priya & Arjun · 14 Feb   │
│ ░ pot box, slips inside ░│
│ AED 1,240 of gold so far │
│ [ Chip in ]  amount AED  │
│ Pay from another phone ▸ │  (QR / Blink)
│ Wall: Rhea · AED 50 · "…"│
└──────────────────────────┘
```

### 9.5 Signature moment: untying a ribbon made of the price

- **Geometry.** The ribbon is an SVG band (14 px at 390 wide) running across the box lid. Its vertical path is the asset's price series in the viewer's currency: since the gift date for sent gifts, the last 365 days on the landing page. The series is downsampled to 120 points, Catmull-Rom smoothed, and scaled to ±18% of the box height. The band is two strokes, the face in `--ribbon` (or the asset's colour) and a 30% darker underside. Where the slope changes sign, the band "twists", swapping face and underside over 6 px, so the ups and downs read like real ribbon folds. **The bow sits at the gift date.** History before the gift is drawn at 45% opacity, history since at full strength.
- **Untie (on "Open your gift").**
  - 0–350 ms: the bow loops shrink and rotate apart.
  - 350–1,250 ms: the ribbon slides off along its length (`stroke-dashoffset`, ease-out), drifting right and down.
  - 900–1,400 ms: the lid lifts (−24 px, −4°).
  - 1,200–1,800 ms: the card rises from the box with the amount counting up (tabular, 600 ms).
  - 1,800–2,400 ms: the ribbon re-lays flat under the card as the labelled chart (gift-date price → today), with endpoint labels and a hover/tap scrubber. Values are written straight to the DOM.
  - The relayed `open` tx runs in parallel. If it hasn't confirmed by 2.4 s, the card shows "Sealing it to your wallet…" and then the proof link.
  - The moment is skippable with a second tap. It's honest: the chart is the data, not decoration.
- **Reduced motion:** a 200 ms crossfade to the opened state, with the chart drawn statically.
- **Performance:** pure SVG, no canvas or 3D (memory: no slow 3D heroes). Paths below the fold are built after mount (PLAYBOOK J9).

### 9.6 Motion rules

Only two orchestrated moments: untying (§9.5) and a chip-in slip dropping into the pot (500 ms). UI feedback (press, open a sheet) is ≤ 180 ms. No scroll-triggered entrances and no hover lifts on cards. Numbers animate gently on change (≤ 400 ms). Everything respects `prefers-reduced-motion`.

### 9.7 Docs as a care booklet

The docs look like the folded care card inside a keepsake box. A left index of **tabbed dividers**: each section is an index-card tab with its own small glyph (knot, seal, chart, vault, plug), and the active tab sits raised in `--card` against a `--tissue` rail. Content is set on a card with a deckle edge drawn in SVG. "Data sources" is a real table: endpoint, what it powers, cache, calls/day, and **last fetched** (live from our cache). Code blocks use the system mono, the one place mono appears. On phones, the dividers become a "Sections" sheet.

### 9.8 Defaults avoided, and why these choices are Keepsake's own

| Default | Avoided by |
|---|---|
| Cream #F4F1EA + serif + terracotta | A cool card #F1F0F6 and a plum/rose palette from a box lining and grosgrain. The serif is confined to card titles ≤ 48 px. |
| Near-black + one acid accent | Dark mode is velvet plum #1B1121 with rose and foil, i.e. the inside of the box |
| Broadsheet hairlines | One letter-width column on a tissue "table" band |
| SaaS card kit | Boxes, envelopes, slips and tags carry the hierarchy. Objects differ by role; there's no single radius-and-shadow kit. |
| ALL-CAPS eyebrows, "A · B · C" meta strings, "WORD — fragment", mono labels, "→" on links, one highlighted word | Not used. Meta reads as sentences ("From Rita, 13 Dec"). Mono appears only in Docs code. |
| Big number + small label + gradient hero | The hero is an object made from live data (a ribbon from the price), not a stat block |

Why this is Keepsake-specific: every colour names a gifting material, the only decoration is the data (the ribbon), the handwriting face appears only where a person actually wrote something, and the one bold moment is the product's real job (opening the gift).

---

## 10. Tech

- **App:** Next.js 16 (App Router, TS, RSC), Tailwind v4 with CSS-variable tokens, deployed to Vercel in the user's team with the $1 spend cap on (memory). Project `keepsake-gifts` → `keepsake-gifts.vercel.app`. Check a custom domain's real price before suggesting one (PLAYBOOK V6).
- **Solana client:** `@solana/kit` v8+ (v0 txs, Jupiter v2-compatible) with a hand-written instruction builder for the program (or Codama from a Shank IDL). Wallet-standard connect for senders. `@privy-io/react-auth` for recipients.
- **Server routes:**
  - `/api/catalogue` (cached basket shelf), `/api/quote` (Jupiter + pick + receipt), `/api/send/build` (create tx), `/api/claim/prepare|submit`, `/api/pot/[slug]`, `/api/actions/pot/[slug]` + `/actions.json`, `/api/guard?mint=`, `/api/exit/build`.
  - `/api/keeper` (`ADMIN_TOKEN`), `/api/health`.
  - All Coingecko calls go through `lib/cg.ts` (server-only, gate/backoff/cache, §5.7).
- **Jupiter:** `lite-api.jup.ag/swap/v1/quote` + `/swap-instructions`, so the swap composes with our ix in one tx. `platformFeeBps=100` with `feeAccount` = treasury USDC ATA (the input mint, avoiding Token-2022 fee-account caveats). V1 is "available but not actively maintained" (Jupiter changelog, Mar 2026). Fallback: Swap V2 `api.jup.ag/swap/v2` `/order` with `payer` = relayer + `referralAccount`, which needs a free Jupiter API key, and a two-tx flow (swap, then `deposit(Delta)`).
- **RPC:** Helius free (mainnet + devnet) behind a narrow server proxy. Public mainnet RPC rate-limits `getTokenLargestAccounts` immediately (spike hit 429), so never call it from clients.
- **Storage:** Firestore (native, asia-south1) in the user's GCP project, reached keylessly through the existing Vercel workload-identity pool. No shared monthly cap like Vercel Blob (memory). Collections:
  - `gifts/{address}`: public meta + AES-GCM ciphertext + sender pubkey + receipt hash.
  - `pots/{slug}`: public profile, contributions mirror, notes.
  - `receipts/{hash}`: receipt JSON.
  - `index/sender/{pubkey}`.
  - Chain state is the source of truth; Firestore is an index re-checked against RPC on read.
- **Program:** `program/` crate, Pinocchio, built with `cargo build-sbf` in WSL from the WSL filesystem (PLAYBOOK G7), tested with LiteSVM, deployed devnet first, then mainnet. Upgrade authority = deployer key (the user's wallet or a project key in `.keys/`, gitignored) until results; after Dec 22, `solana program close` returns the rent.

**Env vars (`.env.example` lists names only):** `COINGECKO_API_KEY`, `COINGECKO_BASE=https://pro-api.coingecko.com/api/v3`, `SOLANA_RPC_MAINNET`, `SOLANA_RPC_DEVNET`, `KEEPSAKE_PROGRAM_ID`, `KEEPSAKE_PROGRAM_ID_DEVNET`, `RELAYER_SECRET_KEY` (base58, server only), `TREASURY_USDC_ATA`, `NEXT_PUBLIC_PRIVY_APP_ID`, `PRIVY_APP_SECRET`, `GCP_PROJECT_ID`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_SERVICE_ACCOUNT_EMAIL`, `FIRESTORE_DATABASE`, `ADMIN_TOKEN`, `PRACTICE_FAUCET_SECRET_KEY` (devnet), `NEXT_PUBLIC_SITE_URL`, `JUPITER_API_KEY` (optional fallback).

**Repo layout (`RohanGlitched/keepsake`, public; commits authored "Rohan Borade", no AI attribution):**
```
app/            Next.js routes (site, /g, /pot, /send, /me, /card, /r, /docs, /api)
components/     gift-box, ribbon, envelope, slip, seal, tag, stepper, sheet
lib/            cg.ts gt.ts jup.ts pick.ts receipt.ts eligibility.ts fiat.ts amount.ts (scaled-UI)
lib/solana/     program client, tx builders, relayer, verify-message
lib/crypto/     claim-key.ts (seed, HKDF, scrypt), seal.ts (AES-GCM)
program/        Pinocchio crate: src/{lib,state,error,token}.rs, src/ix/*.rs, tests/ (LiteSVM), fixtures/mainnet-mints/*.json
scripts/        deploy.sh, seed-demo.ts, health.ts, top-up.ts, close-program.sh
e2e/            Playwright (desktop 1440 + phone 390, practice mode + mainnet read paths)
docs/           VERIFY.md (addresses, tx links, rebuild steps), SECURITY.md (trust boundaries, attack table)
spikes/         these spikes
```

---

## 11. README, demo, judging, plan, human tasks

### 11.1 README plan (PLAYBOOK H7; cover image first, never a screenshot first)
Cover image (the ribbon box) → one-line pitch → live link + video → "Try it in one minute" (open the sample gift; practice mode for sending; judges' real gift links) → **How Coingecko API is used** (the §5.7 table + issuer-choice method + a receipt example + attribution) → **How Solana is used** (program id + explorer, instruction table, the claim-crypto diagram (mermaid), Token-2022 handling incl. permanent delegate/pausable/scaled UI, Jupiter composition, Solana Pay + Actions/Blink, relayer and costs table from §2.4, real mainnet tx links) → setup (`pnpm i`, `.env.example`, `pnpm dev`; `cd program && cargo build-sbf && cargo test`) → architecture → screenshots (2–4: box, opened gift, pot, receipt) → limits → built Dec 1–15 → roadmap.

### 11.2 Three-minute demo (real mainnet, ~$6 of gifts)
| Time | Shot (surface) | What happens |
|---|---|---|
| 0:00–0:12 | Hands, printed card (phone camera) | "My cousin Maya in Manila has never owned crypto. Tonight she gets a slice of the S&P 500." |
| 0:12–0:40 | Desktop `/send` | Choose the S&P 500, ₱290 (≈ $5), Philippines. The receipt line appears live ("We chose SPYx…"), with Coingecko attribution in view. Write the note and seal "now". Sign once in Phantom. |
| 0:40–0:52 | Desktop Done + proof panel | Link, QR, print card; tx signature, vault address, receipt hash on chain |
| 0:52–1:35 | Phone 390 (Playwright true-viewport recording) | Open link → box with ribbon → "Open your gift" → email code → untie → ₱ value, since-gift growth, "a year ago", Verified seal |
| 1:35–2:00 | Phone, pot page + second phone with Phantom | Wedding pot in AED/₹/£; scan Solana Pay QR → chip in $1 → slip drops in; the London guest sees "gold" |
| 2:00–2:15 | Phone, sealed gift | "Opens 20 Dec": try to open → the seal explains, "Accept it now" binds it |
| 2:15–2:35 | Desktop, receipt + Docs data sources | NVDAx vs NVDAon one-liner; the endpoint table with live "last fetched" |
| 2:35–2:50 | Desktop, guard | Paste a look-alike "TSLA" → the verdict |
| 2:50–3:00 | Box closes | "Keepsake. Give something real." URL |

Voice: the user records it (no TTS). Licensed music plus real paper SFX, cut on the beat (memory). Captions burned in.

### 11.3 Judge-proof checklist
| Criterion | Proof a judge can see in 2 minutes |
|---|---|
| Usefulness | Named user (Priya) on landing and About; Stockpile gap; a real pot with real chip-ins; pricing page with unit economics |
| Coingecko data at work | Issuer choice drives the purchase; 73-currency live values; since-gift and a-year-ago in local currency; guard; ribbon; receipts hashed on chain; Docs table with last-fetched times; ≥12 distinct endpoints |
| Execution | README runs in 2 min; practice mode needs no wallet; judges' real gift links work; every state designed; Playwright green on the deployed URL; `/status` page |
| Solana integration | Own mainnet program (Token-2022 aware) with VERIFY.md; Jupiter composed in one tx; relayer-paid claims; Solana Pay QR; Actions/Blink; real mainnet tx links |
| Design & demo | The ribbon signature, a phone-first claim, 3-minute story above |
| Newcomer lens | The recipient never sees a seed phrase, gas or a ticker. Email sign-in, own currency, plain words, glossary. The exit path is sponsored. |

### 11.4 Build plan (IST)
| Day | Program / chain | App / data / design |
|---|---|---|
| Dec 3 | Pinocchio skeleton, state, `create`/`deposit`/`open`; LiteSVM with SPL + real-mint fixtures | Repo, Next app, tokens + fonts, `lib/cg.ts`, `amount.ts` (scaled UI) with tests, catalogue job; send human tasks |
| Dec 4 | `accept`/`cancel`/pots/`refund`/`sweep_empty`; delegate-drain, pause, fee>0 and hook-passthrough tests; devnet deploy + practice mint | Issuer pick + receipt; eligibility; `/practice` |
| Dec 5 | **Mainnet deploy (user OK + funding)** + $2 SPYx round trip (create → open to a second wallet), costs measured into VERIFY.md | Claim crypto (`lib/crypto`), `/api/claim/*`, Privy |
| Dec 6 | Relayer, health, reserves; **fallback decision 23:59** | Ribbon + untie signature moment; `/g` all states |
| Dec 7 | Pot deposit (Delta) + Jupiter composition; Solana Pay + Actions | `/pot/*`, contributor wall, polling |
| Dec 8 | Exit (swap to USDC, sponsored); guard | `/send` full flow, Done, share, IndexedDB copy |
| Dec 9 | Time capsule keeper (GitHub Action) | `/card` print, `/me`, `/r` |
| Dec 10 | — | Landing (all 14 sections), Docs booklet, pricing, about, status, OG images |
| Dec 11 | SECURITY.md, VERIFY.md | Mobile 390/375 pass, dark mode, a11y, every empty/error state |
| Dec 12 | Mainnet seed: 2 gifts, 1 pot + 3 chip-ins, 1 sealed gift, 5 judge gifts | Playwright E2E on prod build + deployed URL; two cold judge agents (PLAYBOOK H2), fix P0/P1 |
| Dec 13 | — | README + screenshots; record demo |
| Dec 14 | — | Edit video; judge-agent loop round (criteria + adversaries); fixes |
| Dec 15 | — | Final checks, **submit by 20:00 IST**; user posts on X tagging @coingecko_api @superteam |

### 11.5 Human tasks (one list, day one)
1. **Approve the real-money spend** (all on Solana mainnet; you fund wallets and sign deploys; I never sign or send):
   - Deployer wallet: **0.45 SOL ($33)**. ~0.20 SOL is locked as program rent until `program close` after Dec 22 (refundable); ~0.23 SOL comes back minutes after deploy and becomes the relayer float.
   - Relayer float: covered by the above. Top up only if `/status` says so.
   - Demo sender wallet: **$15 USDC + 0.02 SOL ($1.50)** → ~$6 of demo gifts (go to our own recipient wallets, recoverable) + **$5 for five $1 judge gifts** (given away) + chip-ins.
   - **Upfront ≈ $50; expected net spend ≈ $8** (judge gifts $5 + rents kept by recipient ATAs and fees ~$2 + Jupiter fees ~$0.10), with ~$15 recoverable after Dec 22 (program rent).
   - This is over the ~$25 guideline upfront but within it net. Say if you'd rather skip the judge gifts ($5) or deploy only after the devnet suite is green (planned anyway).
2. **Privy:** create an app at dashboard.privy.io (free Developer plan). Enable Solana embedded wallets, email + Google login. Allowed origins: `http://localhost:3000`, `https://keepsake-gifts.vercel.app`. Send me the App ID (public) and put the App Secret in `hackathons/60-long-tail/.env.local` yourself.
3. **Helius:** free account (or reuse your existing one) → mainnet + devnet RPC keys into `.env.local`.
4. **GCP:** OK for me to create a Firestore database (asia-south1) and bind it to the existing Vercel workload-identity pool in your project.
5. **Phones:** a second phone with Phantom mobile (and ~$2 USDC) for the pot chip-in shot, plus a second email address for the recipient.
6. **Voiceover:** record the narration (script will be ready Dec 13), plus the printed-card hand shot.
7. **X:** post build-in-public updates (drafts provided) tagging @coingecko_api and @superteam.
8. Optional: a Jupiter API key from portal.jup.ag (free), only if the v1 lite API breaks.

---

## 12. Riskiest assumptions (and the test that retires each)

| # | Assumption | Test / mitigation | By |
|---|---|---|---|
| 1 | A PDA-owned Token-2022 vault can receive and release xStocks/PAXG through our CPI on mainnet (pausable, delegate, scaled-UI and transfer-fee mints) | LiteSVM with real mint fixtures, then the $2 mainnet round trip; fallback (c) | Dec 5 |
| 2 | Jupiter v1 `/swap-instructions` composes with our deposit in one tx within size limits (v0 + address lookup tables) | Build the create tx on Dec 4 against a mainnet simulation; fallback to 2 txs / Swap V2 | Dec 4 |
| 3 | Privy free tier + embedded Solana wallet works smoothly on mobile Safari/Chrome with email OTP | Phone test Dec 5; fallback Web3Auth / device key | Dec 5 |
| 4 | Issuers don't switch on transfer hooks or pause during judging | Hook passthrough implemented + paused-state UI; `/status` shows the pause flag live | Dec 4 |
| 5 | Eligibility via self-declared country is acceptable for a hackathon consumer beta | Conservative union table, atomic convert at open, caps, dated Docs; legal review on roadmap | Dec 8 |
| 6 | Deploy rent stays ~$15 (SOL $73) and the program fits ~40 KB | Measure `.so` size Dec 3; if > 60 KB, strip logging and `opt-level="z"`; re-quote | Dec 3 |
| 7 | Judges can try it without spending money | Practice mode (devnet, same extensions) + 5 real $1 judge gifts | Dec 12 |
| 8 | Blinks unfurl on X | Treated as a bonus; in-app Blink + Solana Pay QR are the primary path | — |
| 9 | Coingecko call budget holds while sharing 500k credits across 4 entries | §5.7 cache plan ≈ 60–72k/month; `/key` monitored on `/status` | ongoing |
| 10 | A bearer link isn't leaked in transit (chat apps' link previews fetch the URL but never the fragment) | Fragment-only secret; preview bots see only the public box; protected gifts for printed cards | Dec 5 |
