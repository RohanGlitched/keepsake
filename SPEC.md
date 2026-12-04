# Keepsake: specification of the current build

Status as of 4 Dec 2026. Long Tail hackathon (Coingecko API x Superteam), Consumer Apps track. This file describes what is built and deployed. It replaces the planning document the build started from; anything not listed here is either in the README's "Known limits" or not built.

Live: https://keepsake-seven-nu.vercel.app. Repository layout and run steps are in the [README](README.md). Test counts are generated into [`docs/counts.json`](docs/counts.json) by `node scripts/counts.mjs`, and every count in the README, the docs pages and the cover comes from that file.

## 1. What it is

A gift of a slice of the S&P 500, gold, Bitcoin or dollars, sent as a link. The person who opens it sees what it is worth in their own currency (73 are supported) and how the year looked in it, drawn from real Coingecko price history. A Solana escrow program holds the gift until it is opened or, for a sealed gift, until its date. Friends can also chip into a **pot** that becomes one gift.

Two honest scope lines:

- **Devnet and practice tokens.** Gifts are made on Solana devnet with practice mints that carry the same Token-2022 extensions as the real tokens (permanent delegate, pausable, scaled UI amount, transfer fee, transfer hook). The choice of token, its price, history, depth and guard use real mainnet data. A practice mint stands in for the swap. Mainnet is only read.
- **A sender needs a Solana wallet** to give for real. The recipient does not: they open with one tap and can keep the gift with Google, email or a wallet on their phone.

## 2. The escrow program (`program/`)

Rust, Pinocchio 0.12, no Anchor, about 1,270 lines in `program/src` (counted by `scripts/counts.mjs`). Devnet program id `75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV`. Built with `cargo build-sbf --arch v3` in WSL; the deployed binary's sha256 is in [SECURITY.md](SECURITY.md) and [program/README.md](program/README.md), with the steps to rebuild and compare in [docs/UPGRADE-AND-VERIFY.md](docs/UPGRADE-AND-VERIFY.md).

- **Accounts.** A Gift (232 bytes) at `["gift", claim_key]`, its vault (the associated token account of the Gift PDA), and a Contribution (128 bytes) at `["chip", gift, guest]` per pot guest.
- **Instructions.** `create`, `deposit`, `accept`, `open`, `cancel`, `refund`, `close_pot`, `sweep_empty`, `close_chip`.
- **Rules.** Only the one-time claim key can open a gift, never before its unlock date. A sealed gift is accepted first and opens after the date. A sender can cancel until the gift is accepted. A cancelled pot refunds every guest pro rata from the vault's live balance. A gift whose vault an issuer emptied can be closed by anyone. Unlock dates more than 20 years out are refused.
- **Token coverage.** One code path for SPL Token and Token-2022. Deposits are measured, not assumed, so a transfer fee or a seizure is accounted for. Accounts after the fixed list are forwarded for a transfer hook.
- **Vault check.** Every vault-touching instruction requires the canonical vault address, and `create` refuses a vault that already holds tokens. This closes a decoy-vault bug found in review (see [SECURITY.md](SECURITY.md)).
- **Receipt hash.** The SHA-256 of the receipt behind the token pick is written into the Gift at `create`, so the reasoning cannot change afterwards.
- **Tests.** LiteSVM tests in `program/tests/escrow.rs`, including real mainnet SPYx, SPYon, PAXG, XAUt0 and USDC accounts as fixtures. The count is in `docs/counts.json`.
- **Upgrade authority.** One hot key, disclosed on `/safety` and `/docs/program`. The plan to move it to a multisig with a time lock, or make the program immutable, before any mainnet use is in `docs/UPGRADE-AND-VERIFY.md`. Not audited by anyone else.

### Claim cryptography

The claim secret is made in the sender's browser and lives only in the link's `#fragment`, which browsers never send to a server. Gift and card pages send `Referrer-Policy: no-referrer` and remove the fragment from the address bar. The optional note is encrypted in the browser, and a printed card can carry a passphrase as a second lock. What you are trusting is the page code our server sends you; the content security policy limits where pages connect but still allows inline scripts and the sign-in code, so it is not a strong barrier. This is said on `/safety`.

### Relayer and keeper

- **Relayer.** One fee wallet pays fees and rent so senders and recipients never need SOL. It only co-signs transactions the server built, from an allowlist of programs, with pacing per IP, per gift and overall, a shared daily rent budget and a per-sender cap. New gifts and chip-ins pause when it holds less than 0.1 SOL (`FLOORS.create`).
- **Keeper.** A worker calls `POST /api/keeper` every few minutes (not a Vercel cron) to do the permissionless chores: open accepted gifts after their date, refund cancelled pots, close leftover Contribution accounts, sweep emptied vaults. A run is bounded and reports a heartbeat in `/api/health`. It is not a guarantee of the minute.
- **Escape hatch.** `node scripts/open-gift.mjs --key <link key> --keypair <wallet.json>` opens a gift straight from the program through a Solana RPC node, with no Keepsake site, API or relayer. `--dry` simulates it with no SOL.

## 3. Coingecko data (`lib/cg.ts` and friends)

All calls are server side through one client: a request gate (4 in flight, 120 ms spacing, at most 100 starts a minute), backoff on 429 and 5xx, a memory, disk and Firestore cache with a TTL per endpoint, stale-on-error, and a monthly call counter shared across instances (shown in Docs and `/api/health`). The key never reaches a browser. `DEMO_FIXTURES=1` answers every call from recorded real responses so the app runs with no key.

| Endpoint | Used for |
|---|---|
| `/simple/price` (73 fiat currencies) | The token's own price in the recipient's currency, in one call |
| `/coins/{id}/market_chart` and `/range` | The ribbon, the year in the viewer's currency and in dollars, hourly history for sealed gifts |
| `/rwas/{id}?tokens=true`, `/rwas/markets` | The registry as a gate on reviewed candidates, and the asset-level cross-check |
| `/coins/{id}`, `/coins/{id}/tickers?depth=true` | Listing mint and decimals, and real depth: the cost to move the price 2% on the token's own Solana pools |
| `/coins/solana/contract/{mint}` | The fake-token guard |
| `/onchain/networks/solana/tokens/{mint}/info` | Verification flag, score and "held by N people" |

What the data decides: which reviewed token fills a gift (the registry gates candidates, it does not source them; a token needs at least 20 times the gift in depth and never under $2,500), the reference price (a median of sources that are not Solana candidates, with outliers dropped and said so), the one-line receipt on `/r/<hash>`, the currency gap sentence, the guard verdict, and what cashing out would cost. All year figures come from one calculation, `yearOf` in `lib/tm.ts`.

## 4. The app

Next.js 16 (App Router, React 19), plain CSS tokens, Figtree, pure SVG and no 3D. Viewer pages are ISR under `app/v/[vc]/...`; `proxy.ts` rewrites the public URLs to a copy per currency, country and basket.

| Page | What it does |
|---|---|
| `/` | Landing page: the pitch, the time machine, the shelf, FAQ, footer |
| `/time-machine` | What a gift from a date up to a year ago is worth today, no wallet |
| `/send` | Five steps with a live quote rail; the done screen has the link, share intents, QR, printable card and Explorer links |
| `/g/[id]`, `/g/sample` | A gift in every state (sealed, ready, accepted, opened, cancelled, emptied, paused, gone); one-tap reveal, then sign in to keep it |
| `/pot`, `/pot/new`, `/pot/[slug]` | Group pots: a public wall, a goal bar, chip-in, organiser controls |
| `/card/[id]` | Printable A5 card folded to A6; the QR is made in the browser from the fragment |
| `/r/[hash]` | The full receipt, with the hash recomputed and compared with the one stored on chain |
| `/me` | My gifts, read from this browser |
| `/pricing`, `/about`, `/safety`, `/status` | Plans (the $19 pot is labelled planned), what it is made of, what you are trusting, live health |
| `/docs/*` | The care booklet: how it works, data sources, choosing a token, the gift program, API, where it works, practice mode, limits, glossary, changelog |
| `/api/quote`, `/api/guard`, `/api/health`, `/api/actions/*` | Quote with receipt, token guard, health and counters, Solana Actions for pots and gifts |

Wallets (`lib/wallet`): a practice keypair kept in the browser, Phantom set to devnet, and Privy (email or Google, embedded Solana wallets) for recipients who want to keep a gift. Sign-in code loads only when someone taps sign-in. Eligibility (`lib/eligibility.ts`) turns a stock gift into gold where tokenized stocks are not offered; the rule is self-declared, with no KYC.

Blinks and Solana Pay: `/actions.json` maps `/pot/*` and `/g/*` to the Action routes (spec 2.4, devnet chain id), a pot chip-in is a Blink and a Solana Pay QR, and a sealed gift has a Blink for sender-only top-up and cancel. See [docs/SOLANA.md](docs/SOLANA.md).

## 5. Storage and deployment

- **Storage.** `lib/store` has one interface with two backends: Firestore on Vercel (reached keylessly through workload identity) and JSON files locally. Gifts, pots, receipts, rate limits and the keeper heartbeat live there.
- **Deploy.** Vercel project `keepsake-gifts`, served at keepsake-seven-nu.vercel.app, on the team account with a spend cap. Server secrets (Coingecko key, relayer and practice-faucet keys, Privy secret, admin token) are environment variables, never in the repository; keypairs the scripts make live in `~/.long-tail/keepsake/`.
- **Checks.** `npm test` (vitest, no key needed), `npm run typecheck`, `npm run build`, `node scripts/counts.mjs --check`. Program tests run with `cargo test` in `program/`. The devnet proofs are in `program/devnet-roundtrip.json`, `docs/e2e-proof.json` and `docs/actions-e2e-proof.json`.

## 6. Decisions that differ from the first plan

- Plain CSS tokens instead of Tailwind.
- `@solana/web3.js` v1 with spl-token 0.4, for Phantom's legacy transactions.
- The passphrase salt is bound to the seed's hash, not the gift address, because the address derives from the claim key.
- The Contribution account is 128 bytes, not 96. Opened and emptied are never stored as states, because the account closes in that instruction.
- Practice mode takes no fee or postage. `/pricing` shows the planned mainnet plans and network costs.
- Real swaps, the cash-out to USDC, and a mainnet deploy are not built. Cashing out is a quote.
- The wedding pot's $19 price is planned, not charged. There is no checkout. `@stripe/stripe-js` stays in `package.json` only because Privy's bundled onramp code imports it as a peer (the build fails without it); no Keepsake code uses it.
