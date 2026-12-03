<p align="center"><img src="docs/cover.png" alt="Keepsake: give a slice of the S&amp;P 500, gold, Bitcoin or dollars, by link. SP500 xStock over one year: +11.7% in Indian rupees, +7.9% in US dollars." width="100%"></p>

<p align="center">
<a href="https://keepsake-seven-nu.vercel.app"><b>Live app</b></a> ·
<a href="https://keepsake-seven-nu.vercel.app/docs"><b>Docs</b></a> ·
<a href="docs/SOLANA.md"><b>Solana in Keepsake</b></a> ·
<a href="program/README.md"><b>Escrow program</b></a> ·
<a href="#how-coingecko-api-is-used"><b>How Coingecko API is used</b></a> ·
<a href="#how-solana-is-used"><b>How Solana is used</b></a>
</p>

<p align="center">
<img alt="Solana devnet" src="https://img.shields.io/badge/Solana-devnet%20practice%20gifts-2a47c9">
<img alt="Coingecko API" src="https://img.shields.io/badge/Coingecko%20API-Pro-0a7a4b">
<img alt="Tests" src="https://img.shields.io/badge/tests-vitest%20%2B%2022%20LiteSVM-0f1222">
</p>

**Keepsake lets you gift a slice of the S&P 500, gold, Bitcoin or dollars by link.** The person who opens it sees what it is worth in their own currency (73 of them) and how the year looked in it, drawn from real price history. A Solana escrow program holds the gift until they open it, and friends can chip in to one gift as a group pot.

Built for the Long Tail hackathon (Consumer Apps) on the Coingecko API and Solana. Everything here was built from Dec 1 2026.

> **Status, said plainly.** Gifts are on **Solana devnet** with practice tokens that mirror the real ones. Mainnet is only read (mint state, Jupiter quotes, Coingecko). The *choice* of token inside a gift, its price, its history and its guard all use real mainnet data.

Data provided by [Coingecko](https://www.coingecko.com/en/api). On-chain data provided by [GeckoTerminal](https://www.geckoterminal.com).

---

## Run it in 2 minutes, no keys needed

You need Node 20 or newer. A recorded set of real Coingecko responses is included, so you can run the whole app with no API key and no wallet:

```bash
git clone https://github.com/RohanGlitched/keepsake && cd keepsake
npm ci
DEMO_FIXTURES=1 npm run dev       # http://localhost:3103 (on Windows PowerShell: $env:DEMO_FIXTURES=1; npm run dev)
npm test                          # 6 files, 55 tests, all passing
```

Open the landing page, the [gift time machine](http://localhost:3103/time-machine) and the sample gift at `/g/sample`. Prices come from the recorded responses; anything they do not cover shows as unavailable. Sending a real practice gift needs the relayer keys, so it stays off and the site says so.

### With your own Coingecko key

You need a Coingecko **Pro** (paid) API key. The RWA registry and onchain endpoints are not on the Demo plan, so a Demo key shows the app but not the live picks.

```bash
git clone https://github.com/RohanGlitched/keepsake && cd keepsake
npm ci
cp .env.example .env.local        # then set COINGECKO_API_KEY=...
npm run dev                       # http://localhost:3103
npm test
```

With only that key the app runs in **read-only mode**: every page works, and so do the quote and the token check. Sending a gift is off, and the site says so (`/api/health` lists what is off under `capabilities`).

Try the data layer without a browser:

```bash
# the live pick, the value in the recipient's currency, the rupee-vs-dollar gap, who holds it, what cashing out costs
curl "http://localhost:3103/api/quote?basket=sp500&usd=25&country=IN&rfiat=inr&cashout=500"
# is this the real token? (USDC: "real". Change one character of an xStock mint: "invalid")
curl "http://localhost:3103/api/guard?mint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
curl "http://localhost:3103/api/health"
```

Example of what `/api/quote` returned on Dec 4 2026 (abridged; live numbers move):

```json
{
  "status": "ok",
  "chosen": "SPYx",
  "line": "We chose SPYx: $25 of it costs 0.05% below the reference price, and $84k can trade within 2% of the price on Solana. SPYon is a thin pool, not recommended.",
  "reference": { "usd": 738.38, "sources": 7, "thin": false },
  "recipientFiat": { "code": "inr", "tokenPrice": 68576, "amount": 2322.89, "source": "Coingecko /simple/price sp500-xstock" },
  "gap": { "sentence": "+11.7% in Indian rupee terms vs +7.9% in US dollar terms, because the Indian rupee weakened 3.5% against the dollar" },
  "heldBy": { "count": 86309, "top10Pct": 64.8583 },
  "cashOut": { "usd": 500, "receiveUsd": 500.09, "costPct": -0.02 }
}
```

### Turn on sending (devnet)

Sending needs two devnet keypairs and your own practice mints. The three scripts below make and fund them, outside the repo, and write `.env.local` for you. They refuse to sign on anything but devnet (they check the genesis hash).

```bash
node scripts/setup-keys.mjs                 # makes the relayer and faucet keypairs in ~/.long-tail/keepsake/, fills .env.local
# the public RPC faucet is often closed: get devnet SOL from https://faucet.solana.com for the two addresses it printed
node scripts/fund-relayer.mjs 0.5 --from path/to/funded-devnet-keypair.json     # or: node scripts/fund-relayer.mjs 1   (airdrop)
node scripts/create-practice-mints.mjs      # creates the 8 practice mints with your faucet as authority, writes PRACTICE_MINTS_JSON
```

| Key | What it does | Fund it |
|---|---|---|
| `RELAYER_SECRET_KEY` | Pays fees and rent so senders and recipients never need SOL. New gifts pause below 0.03 SOL. | about 0.5 devnet SOL |
| `PRACTICE_FAUCET_SECRET_KEY` | Mint authority of the practice tokens that stand in for a swap on devnet. | about 0.05 devnet SOL to create the mints |

The practice mints we publish (listed in `lib/catalogue.ts`) have an authority only we hold, so a clone can read them but not mint them: that is why step three exists. Restart `npm run dev` after it.

---

## Modes: what works without what

| You have | Works | Off, and what the site says |
|---|---|---|
| Nothing set | Pages render; sample gift is not priced | "Coingecko key missing" on prices, picks and quotes (never "basket paused") |
| `COINGECKO_API_KEY` | Every page, `/api/quote`, `/api/guard`, receipts, the sample gift, Docs | Sending, opening and chip-ins: "No relayer key: read-only mode" |
| + relayer and faucet keys, funded | Send, open by link, group pots, Blinks, printable card | Nothing |

`GET /api/health` returns `capabilities.coingecko`, `capabilities.sending` and a ready-to-print `off` list, so one banner can say exactly what is off.

---

## How Coingecko API is used

Server only, through one client (`lib/cg.ts`): a request gate (4 in flight, 120 ms spacing, at most 100 starts a minute), backoff on 429 and 5xx, a memory + disk + Firestore cache with a TTL per endpoint, and a stale-on-error fallback. The key never reaches a browser. Every call is counted per endpoint in a shared monthly counter (Docs shows it, `/api/health` serves it), and the client stops at `CG_MONTHLY_BUDGET` (72,000 by default) calls a month.

| Endpoint | What it does in Keepsake | Code | Cache |
|---|---|---|---|
| `/simple/price` (73 fiat currencies) | The price of every token in the recipient's own currency, in one call. Value, growth and "what $25 is in rupees" all come from the token's own row: no exchange rate is derived from a stablecoin. Also bitcoin priced in USD, EUR and XAU, which gives spot gold and EUR/USD without a gold or FX endpoint. | `lib/market.ts`, `lib/cgdata.ts` | 2 min (reference book 5 min) |
| `/coins/{id}/market_chart` | The ribbon on the gift box and the year behind it, in the viewer's currency and in dollars. The currency gap ("+11.7% in rupees vs +7.9% in dollars, because the rupee weakened") is computed from these two series. | `lib/market.ts`, `lib/cgdata.ts` | 24 h |
| `/coins/{id}/market_chart/range` | The ribbon from before the gift to today, and the hourly history for a sealed gift's timeline (`hourlyHistory`, 2 to 90 days, hourly). | `lib/market.ts`, `lib/cgdata.ts` | 24 h / 1 h |
| `/rwas/{id}?tokens=true` | **Where the candidates come from, and a gate.** Every Solana token Coingecko's registry lists for the asset is a candidate. A token the registry doesn't list for the asset is dropped. Registry tokens we haven't reviewed are shown with the reason and never picked. Tokens issued on other chains feed the reference price. | `lib/choose.ts`, `lib/cgdata.ts` | 24 h |
| `/rwas/markets` | The registry's asset-level price (all issuers, all chains): one of the reference sources. | `lib/cgdata.ts` | 5 min |
| `/coins/{id}` | The listing's mint and decimals, checked against the token we are about to use. | `lib/choose.ts` | 6 h |
| `/coins/{id}/tickers?depth=true` | **Real depth**: for each token, the cost to move the price 2% on its Solana venues (`cost_to_move_up/down_usd`), summed. This is the gate ("at least 50 times the gift") and the "what it would cost to cash out" number, not pool TVL. | `lib/cgdata.ts`, `lib/choose.ts` | 1 h |
| `/coins/solana/contract/{mint}` | The fake-token guard: which coin does Coingecko list at exactly this address, and is it a tokenized asset, a stablecoin or a ranked coin. | `lib/guard.ts` | 6 h |
| `/onchain/networks/solana/tokens/{mint}/info` | GeckoTerminal's verification flag and score, and "held by N people" (holder count and the top-10 share). | `lib/market.ts`, `lib/cgdata.ts` | 24 h |

### What the data decides

- **The token inside a gift.** Candidates come from the registry. The reference price is built only from sources that are *not* Solana candidates: the registry's asset price and the same asset issued by other companies on other chains (for gold, spot gold implied by bitcoin in USD and XAU). A candidate is judged by what a live Jupiter quote would pay for the gift against that reference, and by its Solana depth. The cheapest token that passes wins. The pick changes when the data changes: a thin pool is dropped, a delisted token is dropped, and the depth floor grows with the gift (`tests/pick.test.ts`).
- **One line, not a table.** The gift shows a single receipt line ("We chose SPYx: $25 costs 0.05% below the reference price, and $84k can trade within 2%…"). The evidence is on `/r/<hash>` behind a fold, and the receipt's SHA-256 is stored in the gift on chain. An unknown hash is a real 404.
- **The fake-token guard.** If Solana RPC or GeckoTerminal return nothing, Coingecko still answers: USDC is "real", Nasdaq xStock (QQQx) is "real", and a read that failed is never reported as "not a token". The headline and its detail lines come from the same facts.
- **Honest counters.** Calls this month are one number across every instance, in Docs, `/api/health` and `PROGRESS.md`.

What Coingecko is *not* doing here: it does not decide who may hold what (issuer terms and country rules are ours, in `lib/eligibility.ts`), and prices are not a recommendation.

---

## How Solana is used

| | |
|---|---|
| **Escrow program** | `75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV` on devnet ([Explorer](https://explorer.solana.com/address/75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV?cluster=devnet)). Rust, Pinocchio, no Anchor. |
| **Instructions** | `create`, `deposit`, `accept`, `open`, `cancel`, `refund`, `close_pot`, `sweep_empty`, `close_chip`. A gift is a PDA at `["gift", claim_key]` whose vault only the one-time claim key can open, never before its unlock date. Pots add a Contribution PDA per guest. |
| **Token coverage** | One code path for SPL Token and Token-2022, including the extensions on real xStocks, Ondo and PAXG: permanent delegate, pausable, transfer fee, scaled UI amount, transfer hook. |
| **Tests** | 22 LiteSVM tests, with real mainnet SPYx, SPYon, PAXG, XAUt0 and USDC accounts as fixtures ([program/README.md](program/README.md)). |
| **Devnet proof** | A gift [created](https://explorer.solana.com/tx/ptzMAKsWmzA4b3Md34nzuEy6ebfkAohXBogjU1xJkZ5DCF6q3rhBDP87Nhxq2D5RgkBY6qwQ1JHWupRKwdvonFA?cluster=devnet) and [opened by claim key](https://explorer.solana.com/tx/3LB4pHZ349cfhnBtT8tvJDNENdNBPcS6t3K8QC3BiRN4XYyX3V9A24J3h1T5NNLvcz3VGjnKWiycRnnxyQGcRWXS?cluster=devnet) in the browser; every signature of the scripted round trip (single gift, pot, cancel, time capsule, pot cancel with refunds) is in [`program/devnet-roundtrip.json`](program/devnet-roundtrip.json). |
| **Receipts on chain** | The receipt hash is written into the gift account at `create`, so the reasoning can't change afterwards. `/r/<hash>` recomputes the hash and compares it with the one stored on chain. |
| **Blinks and Solana Pay** | Pot chip-ins and gift Blinks under `/api/actions/*`, discovery at `/actions.json`, a Solana Pay QR for chip-ins. See [docs/SOLANA.md](docs/SOLANA.md) for the map and a 60-second try-it for each. |
| **Mainnet, read only** | Mint state (authorities, extensions, pause flag, UI multiplier) through RPC, and Jupiter swap quotes. Nothing is signed or sent on mainnet. |
| **Relayer** | Pays fees and rent. It only co-signs transactions the server built, from an allowlist of programs. |
| **Claim key** | Lives in the URL fragment, which never reaches the server. Gift pages send `no-referrer` and a strict CSP. |

---

## Screens

Captured from the live app (https://keepsake-seven-nu.vercel.app) in practice mode.

| | |
|---|---|
| ![Landing page](docs/screens/home.png) | ![Send a gift, step 1 of 7](docs/screens/send.png) |
| The landing page | Sending: seven short steps, a live preview and the price pick |
| ![A sealed gift as the person receives it](docs/screens/gift-open.png) | ![A receipt](docs/screens/receipt.png) |
| A sealed gift, shown in the recipient's currency | The receipt behind a token pick |

---

## Project layout

```
app/                 Next.js App Router: pages, /api/quote, /api/guard, /api/health, /api/actions/*, /r/[hash]
lib/cg.ts            the Coingecko client (gate, backoff, cache, monthly counter and budget)
lib/cgdata.ts        reference price, depth, holders, hourly history, currency gap, cash-out cost
lib/cgmath.ts        the pure maths behind those, unit-tested
lib/pick.ts          the pure decision (what passes, what wins)
lib/choose.ts        gathers the facts for a pick and writes the receipt
lib/guard.ts         the fake-token guard
lib/store/           gifts, pots, receipts: Firestore on Vercel, JSON files locally
program/             the escrow program, its tests and deploy scripts
scripts/             setup-keys, fund-relayer, create-practice-mints, shots
tests/               vitest: scaled UI amounts, the pick, the reference, depth, the currency gap, claims
```

## Limits

- Devnet and practice tokens. A gift made here is not money.
- Gifts are $5 to $100 during the beta. Where tokenized stocks aren't offered (for example the US and UK), a stock gift becomes gold; that rule is self-declared by the recipient, with no KYC, and isn't legal advice.
- Depth is read from the first 100 Coingecko tickers by volume, so a very small venue can be missed. Reference prices from other issuers can lag when those tokens trade thinly; sources more than 10% from the median are dropped and the receipt says so.
- Price history is price only: it does not include dividend accrual that scaled-UI tokens carry in their multiplier.

## Security

No keys are committed (`.env*` and keypairs are git-ignored). Keypairs the scripts make live in `~/.long-tail/keepsake/`, outside the repo.
