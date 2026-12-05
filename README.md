<p align="center"><a href="https://github.com/RohanGlitched/keepsake/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/RohanGlitched/keepsake/actions/workflows/ci.yml/badge.svg"></a></p>
<p align="center"><img src="docs/cover.png" alt="Keepsake: give a slice of the S&amp;P 500, gold, Bitcoin or dollars, by link. SP500 xStock over one year: +11.8% in Indian rupees, +8.0% in US dollars." width="100%"></p>

<p align="center">
<a href="https://keepsake-seven-nu.vercel.app"><b>Live app</b></a> ·
<a href="https://youtu.be/SZn_x89b96c"><b>Demo video (2:35)</b></a> ·
<a href="https://keepsake-seven-nu.vercel.app/docs"><b>Docs</b></a> ·
<a href="docs/SOLANA.md"><b>Solana in Keepsake</b></a> ·
<a href="program/README.md"><b>Escrow program</b></a> ·
<a href="#how-coingecko-api-is-used"><b>How Coingecko API is used</b></a> ·
<a href="#how-solana-is-used"><b>How Solana is used</b></a>
</p>

## Judges: 90 seconds

No wallet and no key needed for any of these. Everything runs on Solana devnet with practice tokens, said plainly below.

| # | Open | What to look for |
|---|---|---|
| 1 | [/time-machine](https://keepsake-seven-nu.vercel.app/time-machine): it opens on the **S&P 500** in your currency, **a year ago** (try Bitcoin after) | The same year in your currency and in dollars, with one sentence on why they differ. Real Coingecko history, no wallet. |
| 2 | [/g/sample](https://keepsake-seven-nu.vercel.app/g/sample): tap **Open your gift** | The value counting up in your own currency, "Is this safe?" listing what the issuer can do, and the receipt behind the token pick. |
| 3 | [/send](https://keepsake-seven-nu.vercel.app/send): go through the five steps | A real devnet gift in about 3 seconds: a link, a printable card, Explorer links, and a receipt whose hash is stored on chain. |
| 4 | [A wedding pot](https://keepsake-seven-nu.vercel.app/pot/priya-and-arjun-aegf) | Guests in five countries adding to one gift, each seeing it in their own currency. The sample guests were made by us. Chip-in and cancel-and-refund run on the escrow program. |

Then [/docs/limits](https://keepsake-seven-nu.vercel.app/docs/limits) and [Known limits](#known-limits) below say what is not finished.

<p align="center">
<img alt="Solana devnet" src="https://img.shields.io/badge/Solana-devnet%20practice%20gifts-2a47c9">
<img alt="Coingecko API" src="https://img.shields.io/badge/Coingecko%20API-Pro-0a7a4b">
<img alt="Tests" src="https://img.shields.io/badge/tests-98%20app%20%2B%2027%20LiteSVM-0f1222">
</p>

**Keepsake lets you gift a slice of the S&P 500, gold, Bitcoin or dollars by link.** The person who opens it sees what it is worth in their own currency (73 of them) and how the year looked in it, drawn from real price history. A Solana escrow program holds the gift until they open it, and friends can chip in to one gift as a group pot.

Built for the Long Tail hackathon (Consumer Apps) on the Coingecko API and Solana. Everything here was built from Dec 1 2026.

> **Status, said plainly.** Gifts are on **Solana devnet** with practice tokens that mirror the real ones. Mainnet is only read (mint state, Jupiter quotes, Coingecko). The *choice* of token inside a gift, its price, its history and its guard all use real mainnet data.

Data provided by [Coingecko](https://www.coingecko.com/en/api). On-chain data provided by [GeckoTerminal](https://www.geckoterminal.com).

---

## Run it in 2 minutes, no keys needed

You need Node 20 or newer and nothing else. A recorded set of real Coingecko responses is included, so you can run the whole app with no API key, no env file and no wallet:

```bash
git clone https://github.com/RohanGlitched/keepsake && cd keepsake
npm ci
npm run demo                      # http://localhost:3103  (same as: DEMO_FIXTURES=1 npm run dev)
npm test                          # 11 files, 98 app tests, all passing, no key needed (the 27 program tests run with cargo, see below)
```

`fixtures/coingecko.json` holds real responses recorded from the Pro API (`npm run record-fixtures` re-records them), trimmed to the fields the app reads. Prices, charts, the pick's reference price and depth, "held by N" and the fake-token check all work, and every page shows the capture time as its "as of" time, so nothing is passed off as live. What it does not do: serve a currency or date outside the recorded set (eight currencies; a year of daily history), call the live API, or send gifts (that needs the relayer keys below). Jupiter quotes and Solana mainnet reads still go to their public endpoints, so you need a network connection. `/api/health` says `recorded-fixtures` while it is on. With a key in `.env.local` and the flag unset, the app uses the live API.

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

Example of what `/api/quote` returns under `npm run demo` (the recorded Dec 3 data; abridged). Live numbers move, and in demo mode the cost line compares a live Jupiter quote with day-old recorded prices, so expect a small offset there. The recording is from Dec 3, before SPYon had a Solana pool in Coingecko; the live site now measures it (about $269 of depth within 2%, under the $2,500 needed):

```json
{
  "status": "ok",
  "chosen": "SPYx",
  "line": "Only token that passed: SPYx. $25 of it trades 0.14% over the reference price, and $63k can trade within 2% of the price on Solana. SPYon was left out: Coingecko's tickers show no Solana pool for it, so its depth can't be measured.",
  "reference": { "usd": 739.01, "sources": 6, "thin": false },
  "recipientFiat": { "code": "inr", "tokenPrice": 68698.71, "amount": 2320.79, "source": "Coingecko /simple/price sp500-xstock" },
  "gap": { "sentence": "+11.8% in Indian rupee terms vs +8.0% in US dollar terms, because the Indian rupee weakened 3.5% against the dollar" },
  "heldBy": { "count": 86302, "top10Pct": 64.8723 },
  "cashOut": { "usd": 500, "receiveUsd": 500.85, "costPct": -0.17 }
}
```

The "+11.8% vs +8.0%" year is one shared calculation (`yearOf` in `lib/tm.ts`): a year of whole UTC days from two daily series, ending in one live point taken from a single `/simple/price` row that carries dollars and the local currency together. The home page, the quote, the gift page, the time machine and the cover all read it, so they cannot disagree. If the exchange rate that series implies is more than 1% away from the live one, the currency sentence is suppressed rather than shown wrong.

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
| `RELAYER_SECRET_KEY` | Pays fees and rent so senders and recipients never need SOL. New gifts pause below 0.1 SOL (`FLOORS.create` in `lib/solana/relayer.ts`). | about 0.5 devnet SOL |
| `PRACTICE_FAUCET_SECRET_KEY` | Mint authority of the practice tokens that stand in for a swap on devnet. | about 0.05 devnet SOL to create the mints |

The practice mints we publish (listed in `lib/catalogue.ts`) have an authority only we hold, so a clone can read them but not mint them: that is why step three exists. Restart `npm run dev` after it.

---

## Modes: what works without what

| You have | Works | Off, and what the site says |
|---|---|---|
| Nothing set, `npm run dev` | Pages render; sample gift is not priced | "Coingecko key missing" on prices, picks and quotes (never "basket paused") |
| Nothing set, `npm run demo` (`DEMO_FIXTURES=1`) | Pages, prices, charts, the pick, `/api/quote`, the sample gift, Docs, on recorded real Coingecko responses shown "as of" their capture time | Sending, opening and chip-ins (no relayer); currencies and dates outside the recording |
| `COINGECKO_API_KEY` | Every page, `/api/quote`, `/api/guard`, receipts, the sample gift, Docs | Sending, opening and chip-ins: "No relayer key: read-only mode" |
| + relayer and faucet keys, funded | Send, open by link, group pots, Blinks, printable card | Nothing |

`GET /api/health` returns `capabilities.coingecko`, `capabilities.sending` and a ready-to-print `off` list, so one banner can say exactly what is off.

---

## How Coingecko API is used

Server only, through one client (`lib/cg.ts`): a request gate (4 in flight, 120 ms spacing, at most 100 starts a minute), backoff on 429 and 5xx, a memory + disk + Firestore cache with a TTL per endpoint, and a stale-on-error fallback. The key never reaches a browser. Every call is counted per endpoint in a shared monthly counter (Docs shows it, `/api/health` serves it), and the client stops at `CG_MONTHLY_BUDGET` (72,000 by default) calls a month.

| Endpoint | What it does in Keepsake | Code | Cache |
|---|---|---|---|
| `/simple/price` (73 fiat currencies) | The price of every token in the recipient's own currency, in one call. Value, growth and "what $25 is in rupees" on the gift, the quote and the receipt come from the token's own row, not an exchange rate derived from a stablecoin. (The amount chips on the send, try and pot pages still convert with a USDC-based rate; they are a convenience, not a price.) Also bitcoin priced in USD, EUR and XAU, which gives spot gold and EUR/USD without a gold or FX endpoint. | `lib/market.ts`, `lib/cgdata.ts` | 2 min (reference book 5 min) |
| `/coins/{id}/market_chart` | The ribbon on the gift box and the year behind it, in the viewer's currency and in dollars. The currency gap ("+11.7% in rupees vs +7.9% in dollars, because the rupee weakened") is computed from these two series. | `lib/market.ts`, `lib/cgdata.ts` | 24 h |
| `/coins/{id}/market_chart/range` | The ribbon from before the gift to today, and the hourly history for a sealed gift's timeline (`hourlyHistory`, 2 to 90 days, hourly). | `lib/market.ts`, `lib/cgdata.ts` | 24 h / 1 h |
| `/rwas/{id}?tokens=true` | **A gate, and the source for the reference.** Candidates are the tokens Keepsake has reviewed (`lib/catalogue.ts`). A reviewed token the registry doesn't list for the asset is dropped. Solana tokens the registry lists that we haven't reviewed are shown on the receipt with the reason and never picked. Tokens issued by other companies on other chains feed the reference price. | `lib/choose.ts`, `lib/cgdata.ts` | 24 h |
| `/rwas/markets` | The registry's asset-level price (all issuers, all chains), shown beside the reference as a cross-check. It is not in the median, because it includes the Solana tokens we are judging. | `lib/cgdata.ts` | 5 min |
| `/coins/{id}` | The listing's mint and decimals, checked against the token we are about to use. | `lib/choose.ts` | 6 h |
| `/coins/{id}/tickers?depth=true` | **Real depth**: for each token, the cost to move the price 2% on its own Solana pools (`cost_to_move_up/down_usd`, smaller side, summed; pairs where the token is only the quote side of another token's pool are not counted). This is the gate ("at least 20 times the gift, never under $2,500") and the "what it would cost to cash out" number, not pool TVL. | `lib/cgdata.ts`, `lib/choose.ts` | 1 h |
| `/coins/solana/contract/{mint}` | The fake-token guard: which coin does Coingecko list at exactly this address, and is it a tokenized asset, a stablecoin or a ranked coin. | `lib/guard.ts` | 6 h |
| `/onchain/networks/solana/tokens/{mint}/info` | GeckoTerminal's verification flag and score, and "held by N people" (holder count and the top-10 share). | `lib/market.ts`, `lib/cgdata.ts` | 24 h |

### What the data decides

- **The token inside a gift.** Candidates are the tokens we have reviewed for the asset; the registry is a gate on them, not the source of them. The reference price is built only from sources that are *not* Solana candidates: the same asset issued by other companies on other chains (for gold, spot gold implied by bitcoin in USD and XAU). The registry's all-issuers price is displayed as a cross-check and left out of the median, because it includes the Solana candidates. Bitcoin, Euros and Dollars each have one reference source (bitcoin itself, EUR/USD implied by bitcoin, the 1:1 peg) and there is no choice to make for them: the receipt says so. A candidate is judged by what a live Jupiter quote would pay for the gift against that reference, and by its Solana depth. The cheapest token that passes wins. The pick changes when the data changes: a thin pool is dropped, a delisted token is dropped, and the depth floor grows with the gift (`tests/pick.test.ts`).
- **One line, not a table.** The gift shows a single receipt line ("Best of the tokens that passed: SPYx. $25 of it trades 0.05% under the reference price, and $62k can trade within 2%…"). The evidence is on `/r/<hash>` behind a fold, and the receipt's SHA-256 is stored in the gift on chain. An unknown hash is a real 404.
- **The fake-token guard.** If Solana RPC or GeckoTerminal return nothing, Coingecko still answers: USDC is "real", Nasdaq xStock (QQQx) is "real", and a read that failed is never reported as "not a token". The headline and its detail lines come from the same facts.
- **Honest counters.** Calls this month are one number across every instance, in Docs and `/api/health`.

What Coingecko is *not* doing here: it does not decide who may hold what (issuer terms and country rules are ours, in `lib/eligibility.ts`), and prices are not a recommendation.

---

## How Solana is used

| | |
|---|---|
| **Escrow program** | `75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV` on devnet ([Explorer](https://explorer.solana.com/address/75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV?cluster=devnet)). Rust, Pinocchio, no Anchor. |
| **Instructions** | `create`, `deposit`, `accept`, `open`, `cancel`, `refund`, `close_pot`, `sweep_empty`, `close_chip`. A gift is a PDA at `["gift", claim_key]` whose vault only the one-time claim key can open, never before its unlock date. Pots add a Contribution PDA per guest. |
| **Token coverage** | One code path for SPL Token and Token-2022, including the extensions on real xStocks, Ondo and PAXG: permanent delegate, pausable, transfer fee, scaled UI amount, transfer hook. |
| **Tests** | 27 LiteSVM tests, with real mainnet SPYx, SPYon, PAXG, XAUt0 and USDC accounts as fixtures ([program/README.md](program/README.md)). |
| **Escape hatch** | With the link key and any wallet keypair that holds a little SOL, `node scripts/open-gift.mjs --key <link key> --keypair <wallet.json>` opens a gift straight from the program, talking only to a Solana RPC node (no Keepsake site, API or relayer). Proven on devnet; see [docs/UPGRADE-AND-VERIFY.md](docs/UPGRADE-AND-VERIFY.md). |
| **Security** | A critical bug (a decoy vault could close a gift while the real vault kept its tokens) was found in internal review and fixed in `6ace1c3`; see [SECURITY.md](SECURITY.md). Every vault-touching instruction now requires the canonical vault address. |
| **Devnet proof** | A gift [created](https://explorer.solana.com/tx/ptzMAKsWmzA4b3Md34nzuEy6ebfkAohXBogjU1xJkZ5DCF6q3rhBDP87Nhxq2D5RgkBY6qwQ1JHWupRKwdvonFA?cluster=devnet) and [opened by claim key](https://explorer.solana.com/tx/3LB4pHZ349cfhnBtT8tvJDNENdNBPcS6t3K8QC3BiRN4XYyX3V9A24J3h1T5NNLvcz3VGjnKWiycRnnxyQGcRWXS?cluster=devnet) in the browser; every signature of the scripted round trip (single gift, pot, cancel, time capsule, pot cancel with refunds) is in [`program/devnet-roundtrip.json`](program/devnet-roundtrip.json). |
| **Receipts on chain** | The receipt hash is written into the gift account at `create`, so the reasoning can't change afterwards. `/r/<hash>` recomputes the hash and compares it with the one stored on chain. |
| **Blinks and Solana Pay** | Pot chip-ins and gift Blinks under `/api/actions/*`, discovery at `/actions.json`, a Solana Pay QR for chip-ins. See [docs/SOLANA.md](docs/SOLANA.md) for the map and a 60-second try-it for each. |
| **Mainnet, read only** | Mint state (authorities, extensions, pause flag, UI multiplier) through RPC, and Jupiter swap quotes. Nothing is signed or sent on mainnet. |
| **Relayer** | Pays fees and rent. It only co-signs transactions the server built, from an allowlist of programs. |
| **Claim key** | Lives in the URL fragment, which never reaches the server. Gift pages send `no-referrer` and are served with a content security policy that restricts where they can connect (it still allows inline scripts and the Privy sign-in code, so it is not a strong barrier). The page code is something you trust. |

---

## Screens

Captured from the live app (https://keepsake-seven-nu.vercel.app) in practice mode.

| | |
|---|---|
| ![Landing page](docs/screens/home.png) | ![Send a gift, step 1 of 7](docs/screens/send.png) |
| The landing page | Sending: five short steps, a live preview and the price pick |
| ![The gift time machine](docs/screens/time-machine.png) | ![A sealed gift as the person receives it](docs/screens/gift-open.png) |
| The gift time machine: what a gift from a date up to a year ago is worth today, no wallet | A sealed gift, shown in the recipient's currency |
| ![A receipt](docs/screens/receipt.png) | |
| The receipt behind a token pick | |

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

## Known limits

- **Currencies.** 73 currencies priced, 44 with Coingecko history, 29 shown as the dollar series at today's rate. The daily history refreshes once a day and the latest point is the live price (refreshed about every 2 minutes); 'given on' is the same day in every currency.
- **Devnet and practice tokens.** A gift made here is not money. A practice mint stands in for the swap, so the token inside a gift is a look-alike of the real one (same extensions), not the real SPYx or XAUt0. Mainnet is only read.
- **The first chip-in to a pot depends on the relayer.** A pot's first chip-in creates the gift and vault accounts, and the relayer pays for them and for the fee. If the fee wallet drops below 0.1 SOL, new gifts and chip-ins pause and the site says so.
- **Upgrade authority is a 2-of-3 Squads multisig on devnet, but all three members are one developer's keys.** The program's upgrade authority is the vault `8LzguoJGTbNqY4dajvYucsDzUqvJkadByRzdgrK77pEH` of multisig `8nsh5BiJ2rkheYBRqVyUteQp81L7kH4NybKAgXbbkC8` (hand-over tx in [docs/UPGRADE-AND-VERIFY.md](docs/UPGRADE-AND-VERIFY.md), which also has the one-command check that the deployed program equals this source). Time lock is 0 on devnet; before any mainnet deploy the members must be separate people and the lock at least 48 hours. The program has not been audited by anyone else.
- **The sender needs a Solana wallet.** The person who receives is the one made simple. The practice path hides the wallet behind a house wallet.
- **Budget caps.** Sponsored creations (gifts and first chip-ins, all callers together) are capped at 1,000 a day, shared, and one IP may ask for at most 60 builds a day (`DAILY_RENT_BUDGET`, `MAX_BUILDS_PER_IP_DAY` in `lib/solana/relayer.ts`).
- **Use a private window on a shared computer.** A recipient who picks "keep on this phone" stores the wallet in that browser. On a shared computer, open the gift in a private window so nothing stays behind.
- **Seal length.** The program allows seals up to 20 years; the app refuses anything over 1 year.
- **Program hash.** The deployed devnet binary is sha256 `300b4c1ea1c4acf0752623757fb0be897714625d9261d96d6fb9734a937f992e`, last upgraded through the Squads 2-of-3 (see docs/UPGRADE-AND-VERIFY.md).
- Gifts are $5 to $100 during the beta. Where tokenized stocks aren't offered (for example the US and UK), a stock gift becomes gold; that rule is self-declared by the recipient, with no KYC, and isn't legal advice.
- Depth is read from the first 100 Coingecko tickers by volume, so a very small venue can be missed. A token with no measurable Solana market shows as "No Solana market data" and is left out rather than called thin. SPYon was in that state on Dec 3; on Dec 4 Coingecko lists a SPYon/SPYx pool on Meteora and the site measures it as thin (about $269 within 2%). Reference prices from other issuers can lag when those tokens trade thinly; sources more than 10% from the median are dropped and the receipt says so.
- Price history is price only: it does not include dividend accrual that scaled-UI tokens carry in their multiplier.
- Test counts come from one script, `node scripts/counts.mjs`, which writes `docs/counts.json`: 98 app tests in 11 files (vitest) and 27 LiteSVM program tests. The program tests are counted from `program/tests`, and run with `cargo test` in `program/`.

## Security

No keys are committed (`.env*` and keypairs are git-ignored). Keypairs the scripts make live in `~/.long-tail/keepsake/`, outside the repo.
