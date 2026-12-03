# Keepsake: progress

Long Tail hackathon, Consumer Apps track. Phase 1 status as of 2 Dec 2026.

## Done (phase 1)

### Escrow program (`program/`)
- Pinocchio 0.12, no Anchor. One code path for SPL Token and Token-2022, covering the permanent delegate, pausable, transfer fee, scaled UI amount and transfer hook extensions.
- 9 instructions: create, deposit, accept, open, cancel, refund, close_pot, sweep_empty, close_chip.
- 22 LiteSVM tests, all passing. They include real mainnet SPYx, SPYon, PAXG, XAUt0 and USDC accounts as fixtures. See `program/README.md`.
- Deployed to **devnet only**, then upgraded once. Program id `75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV`, upgrade authority `C19gQjj8L7Qy2PYj7QxgiMhJhi9dvC89TrU8gA5BK4mM`.
- Scripted devnet round trip of 5 flows: single gift, pot, cancel, time capsule, pot cancel with refunds. Every signature is in `program/devnet-roundtrip.json`.
- 8 devnet practice mints carry the same extensions as the real tokens: pSPY, pNVDA, pAAPL and pTSLA (Token-2022, permanent delegate + pause + UI multiplier), pXAU (Token-2022), pBTC, pUSD and pEUR (SPL). Mint addresses are in `lib/catalogue.ts`.

### App (Next.js 16, React 19, port 3103)

**Coingecko client** (`lib/cg.ts`)
- Server-only, Pro base URL with the key sent in a header.
- Gate: 4 calls in flight, 120 ms spacing.
- Backoff of 1, 2 and 4 s on 429 and 5xx errors.
- Memory and disk cache, with stale-while-error fallback.
- Per-endpoint call counter in `.data/cg-meta.json`, shown live in Docs → Data sources.

**Issuer choice** (`lib/pick.ts`, pure, unit-tested; `lib/choose.ts` gathers the facts)
- Inputs, all from mainnet: Coingecko RWA, coins and tickers; GeckoTerminal info and pools; Jupiter quotes; RPC mint extensions.
- The reference price is a median of several prices.
- The receipt is hashed with SHA-256, and the hash is stored in the gift account on chain (`receipt_hash`).

**Live value**
- 73 fiat currencies.
- Growth since the gift, counted in the viewer's currency and in dollars.
- "If given a year ago".

**Fake-token guard** (`/api/guard`, the "Check a token" box in Docs)
- Identity comes from Coingecko's issuer mapping.
- Issuer powers are read from Solana RPC.

**Storage adapter** (`lib/store`)
- One interface, with a local JSON backend. Firestore will slot in behind the same interface.

**Signature moment** (`components/GiftBox.tsx`)
- The box ribbon is drawn from the real price history in the viewer's currency. Rises show the ribbon's face, falls its underside, and the bow sits on the gift day.
- Untie sequence (WAAPI, SPEC §9.5): the bow, then the ribbon slides off, the lid lifts, the card rises and the amount counts up.
- After that, the ribbon lays flat as a chart with a scrubber.
- Reduced motion gets a 200 ms fade.

**Pages**
- `/` landing: 12 sections, ending in a rich footer.
- `/send`: a 7-step flow with a live quote rail. The done screen has the link, share intents, QR, printable card and proof.
- `/g/[id]` gift page:
  - states: sealed, ready, accepted, opened, cancelled, emptied, paused and gone
  - bad-link and passphrase handling
  - the note is decrypted in the browser
  - `/g/sample` is a live sample gift, clearly labelled
- `/pot/new` and `/pot/[slug]`: group pot with a public wall polled every 10 s, a goal bar, chip-in, and the organiser's close-pot control.
- `/card/[id]`:
  - printable A5 card folded to A6
  - the QR is made in the browser from the #fragment, which is then removed from the address bar
  - a passphrase field decrypts the message for printing
  - `/card/sample` shows a sample
- `/r/[hash]`: the full receipt, with the reference sources, every candidate, the hash recomputed, and the hash compared with what is stored on chain.
- `/docs`, the care booklet:
  - tabbed dividers on desktop, a Sections sheet on phones
  - sections: How it works, Safety, Check a token, Data sources (live last-fetched times), Choosing a token (live NVDAx receipt), The gift program, Actions and API, Where it works, Practice mode, Limits, Glossary, Changelog
- `/pricing`: plans, a worked example in the viewer's currency, and network costs per gift using rent read live from Solana and the live SOL price.
- `/me`, My gifts:
  - Sent, Received and Pots tabs, read from this browser
  - live status and value for each gift
  - copy link and reprint card
  - cancel, behind a confirm sheet

**Wallets** (`lib/wallet`)
- A `GiftWallet` interface with two implementations for now: a practice keypair kept in the browser, and Phantom on devnet. Privy will plug in behind the same interface.

**Security**
- Gift and card pages send `no-referrer` and a strict CSP.
- The fragment key never reaches the server.
- The relayer only co-signs transactions the server built, checked against a fee-payer rule and a program allowlist.
- The browser checks the claim message before it signs.

**Checks**
- `npm run build` passes.
- `npm run typecheck` is clean.
- `npm test` passes 11 vitest tests.

### Verified end to end in the browser (devnet)

| Flow | Transaction |
|---|---|
| Create gift CgRCT8J…3xd | `ptzMAKsWmzA4b3Md34nzuEy6ebfkAohXBogjU1xJkZ5DCF6q3rhBDP87Nhxq2D5RgkBY6qwQ1JHWupRKwdvonFA` |
| Open it by claim key (relayer-paid); the note decrypted | `3LB4pHZ349cfhnBtT8tvJDNENdNBPcS6t3K8QC3BiRN4XYyX3V9A24J3h1T5NNLvcz3VGjnKWiycRnnxyQGcRWXS` |
| Create pot `priya-arjun-vxam` (gold) | `5eoFyCQpPMmzr7PXS9awhXvvfiCnUfPLxDonLjUKvpDVMgatHfF1tLY5gbZvnuTQLPu7yq5Wp1jfZZPEGxTfdyWT` |
| Chip-in of $25 from "Rhea"; the wall and total updated | `FdFyzqU9LEP4YP1ibPfWz279LtZCELZcodiiiKLYDXzJ71CmmavesFta7YcPFRMFybp8FXcoW8v3Q7gFUG9MmmV` |

### Screenshots
- `node scripts/shots.mjs http://localhost:3103` writes to `shots/` (gitignored).
- Pages: landing, send, gift (closed and opened), pot, docs, card, pricing, receipt and me.
- Each at 1440 and 390 px, in light and dark.
- The script also checks for sideways scroll against the set width. Every shot has 0 px overflow at 390.

## Coingecko calls used
- App, this month: **104 calls**, counted by `lib/cg.ts`.
  - By endpoint: simple/price 19, coins 18, token info 18, pools 16, market_chart 16, tickers 7, rwas 5, range 4, rwas/markets 1.
- The spike phase made a few dozen more (`spikes/raw/_log.txt`), mostly `/rwas/*`.
- Well inside the ≤60k/month budget.

## Decisions and deviations from SPEC
- **Plain CSS tokens instead of Tailwind.** The tokens come from SPEC §9.2.
- **@solana/web3.js v1 instead of kit.** It works with spl-token 0.4 and Phantom's legacy transactions.
- **Passphrase salt.** The salt is bound to sha256(seed), not to the gift address, because the address derives from the claim key and that would be circular.
- **Practice mode.** A practice-mint `mintTo` (signed by the issuer key) stands in for the Jupiter swap in the same transaction. Values are priced off the real token. No fee or postage is taken.
- **Contribution account is 128 B**, not 96. Opened and emptied statuses are never stored, because the account closes in that instruction.
- **Prepared claims live in an in-memory map for 90 s.** That is fine on one server but not across serverless instances. Phase 2 should move it to a KV store or Firestore.
- **Local JSON store.** Firestore is pending.
- **Moving country after a gift is sent.** If the recipient's country no longer allows stocks, practice mode delivers the gift as it is. The conversion to gold at open is a mainnet task.
- **Pot cancel and refund.** The program supports it and it is tested, but there is no organiser button yet.

## How to run
```
npm ci
cp ../.env.local values into .env.local   # names in .env.example
npm run dev          # http://localhost:3103
npm run build && npx next start -p 3103
npm test
# program (WSL): program/scripts/build-test.sh, program/scripts/deploy-devnet.sh
```

## Human tasks / blockers
- **Privy app ID.** Needed for email sign-in, which replaces the practice wallet in the browser.
- **Helius (or similar) RPC keys** for devnet and mainnet. Public RPC is rate-limited.
- **OK to use Firestore** as the store backend, and which project to use.
- **Relayer top-up.** It holds about 0.14 devnet SOL; new gifts pause below 0.03. The devnet faucet is rate-limited, and earlier funding came from the WSL default wallet.
- **Mainnet deploy** needs an explicit OK and a spend estimate. It has not been done.

## Phase 2
1. Privy email sign-in behind `GiftWallet`, with embedded wallets for recipients.
2. Firestore store backend, and prepared claims moved out of memory.
3. Mainnet path:
   - a real Jupiter swap in the create transaction, plus postage and fee collection
   - the exit path: one sponsored conversion to USDC
   - convert-to-gold at open for restricted countries
4. Solana Actions (Blinks) and Solana Pay for pot chip-ins (`/api/actions/pot/*`).
5. A keeper for time capsules, and a permissionless crank for refunds and sweeps. Add the organiser's cancel-pot button with pro-rata refunds.
6. `/status`, `/about` and `/practice` pages (SPEC §7). Return proper 404 statuses for not-found pages.
7. Judge-agent loop and README with a cover image. After the user OKs it, a mainnet deploy and the demo (SPEC §11.2).

## Solana Actions (owner: actions agent)

Live on devnet, proof in `docs/actions-e2e-proof.json`, full map in `docs/SOLANA.md`. Links the UI should surface (all from `lib/actions.ts`, safe to import client side):
- **Pot page:** `potActionUrl(site, slug, {amount})` is the Blink and Solana Pay URL; `solanaPayUrl(url)` is the string for the QR; `dialToUrl(url)` is the "Open as a Blink" link. Or fetch `/api/actions/pot/<slug>/pay?amount=25` (JSON: `solanaPay`, `actionUrl`, `dialTo`, `qrSvg`) and `...&format=svg` for the picture.
- **Gift done screen / My gifts:** `giftActionUrl(site, address)` and `dialToUrl(...)` for the gift Blink (sealed card, sender top-up and cancel).
- **Wall gap for the protocol agent:** a guest who pays by Solana Pay QR does not follow `links.next`, so the chain has the contribution but `store.addChip` never runs. `/api/pot/[slug]` could add on-chain contributions with no stored chip to the wall as "A guest". The Blink's own total and guest count already come from the chain.
- Also added: `buildTopUp` in `lib/solana/relayer.ts` (single-gift deposit by the sender), used by the gift Blink.

### How Solana is used (for the README)
- Own escrow program on devnet (`75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV`), Pinocchio, no Anchor: one claim-key-controlled vault per gift, a Contribution PDA per pot guest, time lock enforced on chain, cancel and refund paths.
- Solana Actions and Blinks: `/api/actions/pot/<slug>` (chip-in, parameters, chained thank-you card with the wall), `/api/actions/gift/<address>` (sealed card, sender-only top-up and cancel), `/actions.json`; headers per Actions 2.4 with the devnet chain id.
- Solana Pay: the same pot endpoint as a transaction request, QR data from `/api/actions/pot/<slug>/pay`.
- Fee wallet pays fees and rent (sponsored, partially signed); practice mints mirror real Token-2022 and SPL tokens. Mainnet is read-only.

## Data and Coingecko (owner: data agent, Dec 4)

Fixes from the R1 coingecko-engineer and rival-scout reports. Code: `lib/cgdata.ts` (fetchers), `lib/cgmath.ts` (pure maths, tested), `lib/pick.ts`, `lib/choose.ts`, `lib/guard.ts`, `lib/cg.ts`, `app/api/quote`, `app/api/quote/history`, `app/api/health`, `app/r/[hash]`, `README.md`, `scripts/*.mjs`. Tests: `tests/pick.test.ts` (16), run with `npm test`.

**Pick is data-driven now**
- Candidates are the tokens in `lib/catalogue.ts` (reviewed by us). `/rwas/{id}?tokens=true` is a gate on them: a catalogue token the registry does not list is dropped (`listedByRwa === false`). Solana tokens in the registry that we have not reviewed are shown on the receipt with the reason and never picked (`vetted: false`). (R2: this used to say every registry token is a candidate; the code never did that, and README and /docs/method now say what the code does.)
- Identity fails closed: if Coingecko's identity data is missing the token is left out (before, null passed).
- Reference price = median of sources that are NOT Solana candidates: the same asset issued by other companies on other chains (one `/simple/price` call). R2: the registry's all-issuers price (`/rwas/markets`) is shown as a cross-check only, not in the median, because it includes the Solana candidates; gold adds spot gold implied by bitcoin in USD and XAU; euros use EUR/USD implied by bitcoin; dollars use the 1:1 peg and show no cost. Sources more than 10% from the median are dropped (per-gram and per-mg gold tokens), and the receipt says so.
- Depth = Solana �2% depth from `/coins/{id}/tickers?depth=true` (`cost_to_move_up/down_usd`, the token's OWN pools only: R2 stopped counting pairs where it is just the quote side, so SPYx went from about $84k to about $62k), not both-sided pool TVL. Floor = max($2,500, 20 x the gift) (R3: was 50x; a US $100 gold gift was a dead end). Plus Jupiter price impact (<= 1%) and cost (<= 1% over the reference).
- The pick changes with the data (tests): thin xStock depth flips NVDAx to NVDAon; a $25 gold gift picks PAXG for a US recipient, a $100 one picks XAUt0 for anyone because PAXG's $4.4k depth is under the $5k floor; a registry delisting drops a token.
- No more "2.2x the price" headline; a thin pool reads "Thin pool: $N of depth within 2% on Solana, under the $2,500 needed", and a token with no Solana market on Coingecko reads "No Solana market data: Coingecko's tickers show no Solana pool for it, so its depth can't be measured".
- Dec 4 live picks (IN, $25): S&P SPYx, NVIDIA NVDAx, Apple AAPLx, Tesla TSLAx, gold XAUt0 (US: PAXG), Bitcoin cbBTC, dollars USDC, euros EURC.
- `choose()` returns null when there is nothing real to record (key missing, Coingecko down) and never stores a receipt for it; `chooseDetailed()` says which. Receipts are no longer minted for blocked countries.

**Guard**: contract lookup `/coins/solana/contract/{mint}` is the identity source; RPC (with a fallback endpoint) and GeckoTerminal only add facts. USDC and QQQx (Nasdaq xStock) now come back "real"; a failed read is "unknown", never "not a token". Headline and detail come from the same facts.

**Fiat**: every number from the chosen token's own `/simple/price` row in the recipient's currency; no USDC-implied FX. `gap` field (quote and gift view) = year in local currency vs dollars with the sentence "+11.7% in Indian rupee terms vs +7.9% in US dollar terms, because the Indian rupee weakened 3.5% against the dollar".

**Analyst plan use**: cash-out cost (Jupiter sell quote + ticker depth), "held by N people" (`holders` from token info), hourly history (`/api/quote/history`, `hourlyHistory()`; verified 337 hourly points for 14 days).

**Counters**: one monthly counter across all instances (Firestore on Vercel, `.data/cg-meta.json` locally), the same number in Docs and `/api/health`. Hard stop at `CG_MONTHLY_BUDGET` (72,000). Price TTL raised to 2 min, tickers to 1 h (pool TVL fetch removed). Worst-case estimate with constant traffic: about 25k to 35k calls a month. Gift value uses the practice mint's real on-chain multiplier (`lib/gifts.ts`, `mintMultiplier`).

**Receipts**: `/r/<hash>` is a real 404 for unknown hashes; stored through `store.putReceipt` (Firestore on Vercel), so it resolves on any instance.

**Keys**: `scripts/setup-keys.mjs`, `scripts/fund-relayer.mjs`, `scripts/create-practice-mints.mjs` (tested on devnet: makes the 8 mints; `PRACTICE_MINTS_JSON` overrides the mint addresses in `lib/catalogue.ts`). The public RPC faucet is closed on devnet: use https://faucet.solana.com.

### Data -> UI (copy and wiring for the UI agents)
1. **Home "Why this token" and Docs "How we choose a token"**: demote. Show `receipt.line` plus a link to `/r/<hash>`; drop the issuer comparison rows from the home page (Builder Kit "issuers side by side" risk). `components/ReceiptLine.tsx` still renders `receipt.rows`: switch it to the line only. Lead with price, history, FX, guard and receipt.
2. **Renames**: `Facts.poolsUsd` and `MIN_POOLS_USD` are deprecated aliases; use `depthUsd` (Solana depth within 2%) and `MIN_DEPTH_USD`, `DEPTH_MULT` (20), `depthFloor(amount)`. Docs "Depth" bullet should say: at least 20 times the gift and $2,500 of depth within 2% of the price on Solana.
3. **Gift page**: lead with `giftView.gap.sentence` (null for dollars). `yearAgo` remains.
4. **Quote response** (`GET /api/quote?basket=&usd=&country=&rfiat=&cashout=`): `status` is `ok | no-token | blocked | key-missing | data-unavailable` with `message`. Show "Coingecko key missing" for `key-missing` (never "paused"), the country reason for `blocked`, "paused" only for `no-token`. New fields: `recipientFiat.{tokenPrice,amount,perUsd}`, `gap`, `heldBy.{count,top10Pct}`, `cashOut.{receiveUsd,costPct}`, `depth`, `reference`. `amount` works as an alias of `usd`.
5. **Banner**: read `GET /api/health` -> `capabilities.off` (array of strings) and `capabilities.sending`; show a site banner when non-empty (read-only mode).
6. **Sealed-gift timeline**: `GET /api/quote/history?cg=<coingecko id>&fiat=inr&days=14` returns hourly `points: [ms, price][]`.
7. **Copy bugs from the reports**: send step 3 "Where does they live?", receipt copy "paused" for a blocked country (fixed at the API; the page should show `message`), dollars "above the reference price" no longer appears.
8. **README screenshots**: add 2 to 4 images under `docs/screens/` and replace the placeholder comment in the Screens section.

### For the protocol agent
- `send/build` should price a gift by the chosen token's Coingecko id (`pick.receipt.rows` entry with `symbol === pick.receipt.chosen`, field `cgId`) instead of `PRACTICE[basket].mirrors`, so a US gold gift (PAXG) is not valued as XAUt0. `choose()` can return null (no live decision): refuse or pause rather than send a zero receipt hash.
- The quote's `pricedAs` field is the id to use.

### Round 2 (data agent, Dec 4)
Done from `judging/R2-coingecko-engineer.md` and `R2-fabrication-hunter.md`:
1. `depthOf` counts only the token's own pools (`lib/cgmath.ts`). Tests use a quote-side-only pair that must not count.
2. Reference: the all-issuers registry row is out of the median, shown as `crossCheck` (receipt page marks it "Cross-check only"). `singleSource` is true for bitcoin, euros and dollars and the receipt says "one source only".
3. Candidate discovery: reworded, not changed. README, `/docs/method` and `RULE` say candidates are our reviewed list, gated by the registry; unreviewed registry tokens are listed and never picked. The line no longer says "We chose" (a basket with one passing token reads "Only token that passed: X").
4. Gift baseline: `usdAtGift` (the sender's dollars, stored on the gift) is the baseline for single gifts of any age; the fiat baseline is those dollars at the gift day's exchange rate. `since` is the one time basis (see below). Under 24 h: `justGiven`, percentages null. Pots and gifts rebuilt from chain with no stored amount fall back to the price series (`baseline: "series"`).
5. Recipient currency: `giftView(id, fiat, auto)`. On `/g/*` and `/card/*` the proxy now uses the key `auto` when the viewer made no choice (`?cur=` or the cookie), and the page shows the currency of the recipient country the sender chose (`meta.recipientCountry`, already stored); the IP is only the fallback. `view.fiatSource` says which: `sender-choice | viewer | ip`.
6. `app/api/send/build` runs `guard()` on the chosen mint and refuses unless it is "real" (503 if the guard can't tell). Minimal edit to the protocol agent's file.
7. Keyless: `fixtures/coingecko.json` (real recorded responses, about 2 MB), `DEMO_FIXTURES=1` or `npm run demo`, `tests/keyless.test.ts` (no key, no env), `npm run record-fixtures`. `/api/health` reports `recorded-fixtures`.
8. `/docs/data` rewritten from the code: no `/pools` row, `/rwas/markets` is the cross-check at 5 min, `/coins/solana/contract/{mint}` added, and the total equals the sum of the rows (contract calls were keyed per mint; `lib/cg.ts` now folds them into one family) with an "as of" time. `/simple/price` now sends `precision=full`. `getPools` deleted.
9. Gift view carries `heldBy`, `cashOut`, `hourly` (below).

### Data -> UI, round 2 (flows and landing agents; the data agent does not edit pages)
`giftView()` (the `v` in `GiftClient`) now has these fields, all stable in shape (null or empty when Coingecko/Jupiter can't answer, never missing):
- `v.since`: ONE time basis for the hero pair. `{ fromTs, justGiven, label, usd: { then, now, pct }, fiat: { code, then, now, pct } }`. `label` is "Just given" or "Since 4 Dec 2026". Show `since.fiat` and `since.usd` as the hero pair; do not mix in `yearAgo` (that is "what a year ago would have given", a different basis). When `justGiven` is true, show "Just given" and NO percentage (pct is null). Existing `valueAtGift`, `pctSinceFiat`, `pctSinceUsd` are the same numbers. "In dollars" = `since.usd.now`.
- `v.baseline`: `"sender"` (stored dollars) or `"series"` (no stored amount).
- `v.fiatSource`: `"sender-choice" | "viewer" | "ip"`. When `sender-choice`, you can say "shown in naira because the sender chose Nigeria" and keep the currency chips so the viewer can switch.
- `v.heldBy`: `{ count, top10Pct, symbol } | null`. "Held by 86,309 people" (the real mainnet token this gift is priced as).
- `v.cashOut`: `{ symbol, sellUsd, receiveUsd, receiveFiat, costPct, route, fetchedAt } | null`. Copy: "If this were real, selling today gives about {receiveFiat} after costs" (Jupiter sell quote, read only). `costPct` can be slightly negative (the quote beat the price): show "about", never a minus fee.
- `v.hourly`: `{ fiat, granularity: "hourly" | "daily" | "unknown", points: [ms, price][] }` for the sealed-gift timeline, up to 7 days since the gift.
Also for the UI: `/send` crashed with no Coingecko key (it read `recipientFiat.amount` from a `key-missing` quote; guard it); "Fakes are refused" copy is now true on the send path (guard runs in `send/build`) but "finds the safest" should read "picks the cheapest of the ones that pass".

### For the protocol and actions agents (R2)
- `lib/actions-server.ts` `potNow`, `app/api/pot/[slug]/route.ts` and `app/api/practice/chip/route.ts` still price with `PRACTICE.mirrors` and a constant multiplier; price by the stored `meta.mirrors` and the mint's real multiplier like `lib/gifts.ts` does.

### Round 3 (data agent, Dec 4)
1. **Time machine fixed.** `lib/tm.ts` `buildSeries` replaces `alignSeries`: today's partial UTC day is dropped from both daily series, and the series ends with ONE live point taken from a single `/simple/price` row (USD and local together, via `getPriceBook`). The implied rate is checked against the live one; more than 1% off sets `rateOk: false` and the currency sentence is suppressed. `lib/timemachine.ts` `getSeriesFor(cgId, fiat)` is the one builder. Pinned by `tests/pick.test.ts` ("time machine series"). `TmSeries.fetchedAt` is now the time of the live point: the "as of" time.
2. **One year-ago baseline.** `yearOf(series)` in `lib/tm.ts` feeds `fiatGap` (quote, gift page), the home shelf (`lib/views.ts` yearPctFiat/Usd), the time machine and the gift's `yearAgo`. `docs/cover.png` was regenerated from it: +11.8% rupees, +8.0% dollars (recorded fixtures).
3. **Gold reference.** `otherIssuerTokens` skips other-chain tokens by a candidate's issuer (XAUT by Tether is out; the receipt says so). At least 3 independent sources, else "too few independent sources" (`thin`). Gold's outlier filter is anchored on spot gold, not the median (per-gram tokens used to outvote the per-ounce ones). `decide` takes `spreadPct`: when the top two differ by less than the sources differ from each other it is a tie (`Decision.tied`, the line says "Too close to call on price", the deeper market wins).
4. **No dead end.** Depth floor is 20x the gift, min $2,500, so a US $100 gold gift passes with PAXG. If only thin depth blocks a gift, `Decision.capUsd`/`Receipt.capUsd` and the line say "Right now Solana can take a gold gift of up to $N ... Pick $N or less". `send/build` returns that line with a 409.
5. **Guard is identity only.** Verdict `real` now means "Coingecko lists this exact address for this token" and says it says nothing about quality; the `|| known` pass is gone (a reviewed mint that Coingecko can't confirm right now is "unknown"). The headline reads "Matches Coingecko's listing: ...". It runs in `/api/practice/gift` too.
6. **API hardening.** `/api/quote/history` serves only `days` in {7, 14, 30, 90} (400 otherwise; `hourlyHistory` snaps to the same four, the gift view uses 7), adds `rateOk` (newest point within 2% of the live price). `/api/quote` rejects unknown countries (`isCountry` in `lib/fiat.ts`) and currencies. The keeper pre-warms seven top basket and country pairs (`lib/warm.ts`) after its chores.
7. **Practice token honesty.** `v.token` on the gift view: `{ kind: "practice" | "real" | "sample", symbol, standsInFor, standsInForName }`.
8. Copy: gold "about 0.2 g" for $25, "No Solana market data" wording, `PORT` for `npm run demo`, README example from `npm run demo`, SPEC.md note.

### Data -> UI, round 3 (flows agent a1d1ebbffecb1fe89)
- `v.token`: `{ kind: "practice"|"real"|"sample", symbol: "pSPY", standsInFor: "SPYx", standsInForName: "SP500 xStock" }`. Do not call the vault token real. Suggested line when `kind === "practice"`: "Practice token {symbol}, standing in for {standsInFor} (real: held by {v.heldBy.count})". `heldBy`, `cashOut` and the guard verdict describe the REAL token.
- Guard badge: `GuardBox.tsx` labels `real` as "Real". Rename to "Matches Coingecko's listing" (identity only); the API headline already says it.
- Time machine: `TmSeries.rateOk` false means no currency sentence (`tmCompute` already returns `gap: null`); `fetchedAt` is the live point's time. History: `/api/quote/history` accepts days 7, 14, 30 or 90 only (`PriceLine` passes 30, `HistoryChart` 14: both fine) and returns `rateOk`.
- Quote: a gift too big for Solana depth comes back `status: "no-token"` with `message` = "Right now Solana can take a gold gift of up to $N ...", and `receipt.capUsd`. Show it as a size cap, not "paused".
- Gold copy now says about 0.2 g (lib/catalogue.ts).

### Coingecko calls used (Dec 4)
- Production (shared counter, Docs and `/api/health` agree): 123 calls in December as of Dec 4 about 01:25 IST, budget 72,000. This laptop's own counter, from dev and tests: 323.


## Backend, storage and protocol (owner: infra agent, Dec 3 to 4)

### State audit (what was mock or local-only, and what is real now)
- **Why the home page took 11.9 s.** Every page was `force-dynamic` and every Coingecko, RPC and Jupiter answer was cached only in memory and `/tmp` of one serverless instance, so a cold instance re-fetched about 100 Coingecko calls through the 120 ms request gate. Fixed twice: pages are ISR, and the cache has a third, shared layer in Firestore.
- **Was local-only, is now durable (Firestore `keepsake_*`, shared database, keyless):** gifts, pots and the pot wall, receipts, pending builds and pending chip-ins, the Coingecko cache and its call counter, claim-failure counters.
- **Still per instance (best effort only):** the request pace limits in `paced()` (per IP, in memory) and the relayer balance cache. Claim prepare is now stateless, so nothing about a claim lives in memory.
- **Still practice mode:** the swap into the vault is a faucet `mintTo` of a practice mint. No mainnet code path has been exercised. Mainnet stays read-only.
- Proof the live store is Firestore: `GET /api/store-check` (writes and reads back a document, lists counts).

### Page load (live, `curl` from India, first request after a deploy vs. cached)
- Before: `/` 10.6 s first load on a cold instance (0.8 s warm), `/api/health` 0.96 s, every page `Cache-Control: private, no-store`.
- After: `/` about 2 to 3 s on the first request after a deploy (it reads the shared Firestore cache instead of Coingecko), then `x-vercel-cache: HIT` at 0.15 to 0.4 s. Re-measure after each deploy; the first request per viewer key after a deploy always renders once.

### Architecture notes the UI must keep
- **Viewer pages are ISR under `app/v/[vc]/...`.** `proxy.ts` rewrites `/`, `/send`, `/me`, `/pricing`, `/pot/:slug`, `/g/:id`, `/card/:id` to `/v/<fiat>.<COUNTRY>[.<basket>]/...`, so the public URLs are unchanged and the CDN caches one copy per currency and country. Pages read the viewer with `viewerFrom((await params).vc)`, never `cookies()` or `headers()` (that would make them dynamic again). Gift, pot and card pages revalidate every 15 s, the rest every 300 s. Every page with its own dynamic segment needs `generateStaticParams() { return [] }`.
- No `cache: "no-store"` on server fetches in render paths (it opts the page out of ISR).
- GET APIs send `public, s-maxage=...`; after an action, bust the cache with `?_=<time>`.
- A missing gift or pot should return a real 404 status: call `notFound()` in the page (UI task).
- `giftView` falls back to what the chain says when the index has no record. When a gift has closed, `resolveClosed` reads its history to learn whether it was opened or cancelled (covers Blinks and Solana Pay).
- `potWithChain(pot)` (lib/closed.ts) adds on-chain contributions that never passed through the server to the wall as "A guest". The pot GET API uses it; the pot page should too.

### Claim flow
- **Stateless and unforgeable.** `/api/claim/prepare` needs the link's public key (`claim`) and refuses a wrong one (counted as a failure per IP, shared across instances). `/api/claim/submit` re-runs the recipient's own message check on the server (`checkClaimMessageStrict`: one gift instruction, fee payer is the relayer, recipient and mint fixed, no price instruction, no stray accounts) and only then co-signs. A stranger can neither overwrite nor lock a claim: nothing is stored, and only the link's key can sign.
- Mint allowlist on claim prepare/submit and chip build (`lib/solana/allow.ts`: practice mints plus the catalogue's real mints).
- Tests: `tests/claim.test.ts` (accepts the app's own messages; refuses another recipient, another payer, an extra transfer, a compute-price instruction, another mint, another link key), `tests/hooks.test.ts`.

### Recipient wallet seam (Privy)
- `NEXT_PUBLIC_PRIVY_APP_ID` and `PRIVY_APP_SECRET` are in Vercel production and preview (secret marked sensitive). `lib/wallet/recipient.tsx` gives the UI `<RecipientWalletProvider>` and `useRecipientWallet()`: `signInWithEmail()`, `signInWithGoogle()`, `useDeviceWallet()`, `useAddress(addr)`, `downloadRecovery()`, `exportPrivyKey()`, and `wallet` (the chosen receiving wallet). The Privy SDK is lazy-loaded (`privy-bridge.tsx`). A recipient never signs to open, so only the public key matters.
- Gift and card pages' CSP allows Privy's frames and `auth.privy.io` only when the app id is set.
- Not yet done: a real email or Google login has not been tested end to end (needs an OTP). Privy dashboard settings to check: allowed origins `https://keepsake-seven-nu.vercel.app` and `http://localhost:3103`, login methods Email and Google, Solana embedded wallets on. Do not change anything else (another project uses this app id).
- Recovery downloads: `recoveryFile()` (device wallet) and `claimLinkFile()` in `lib/wallet/index.ts`.

### Keeper and cranks
- `lib/solana/keeper.ts`: opens accepted gifts after their date, closes leftover Contribution accounts after a pot opens, refunds every guest of a cancelled pot, sweeps vaults emptied by an issuer.
- `POST /api/keeper` (header `x-admin-token`, `ADMIN_TOKEN` in Vercel and `.env.local`). Runs every 5 minutes from `/etc/cron.d/keepsake-keeper` on the `longtail-workers` VM (not a Vercel cron). Log: `/var/log/keepsake-keeper.log` on the VM.
- Organiser cancel and refund: `POST /api/pot/<slug>` with `{action:"cancel-build", sender}` then `{action:"relay-cancel", tx}`; the server cranks the refunds straight after and returns their signatures.

### Practice routes for newcomers
- `POST /api/practice/gift` makes a practice gift with Keepsake's own practice wallet as sender (claim key still made in the browser; only the public key is sent). $5 to $25, 8 per IP per hour, 400 per day overall. Not cancellable.
- `POST /api/practice/chip` is a no-wallet chip-in for pot guests: a one-time wallet signs and is discarded, so those practice dollars can't be refunded. $1 to $50, 10 per IP per hour.
- Honest residual: a scripted attacker can still make the relayer pay a sender-account rent that isn't returned (about 0.002 SOL per gift), limited by the per-IP and global pace limits. It disappears on mainnet, where the sender's account already exists.

### Hook accounts, passphrase, upgrades
- `lib/solana/hooks.ts` appends a mint's transfer-hook accounts to open, cancel and refund when the mint names a hook program (none of SPYx, SPYon, PAXG does today). Test uses a mocked mint; a mainnet-fixture test needs a mint that actually sets a hook.
- `lib/crypto/claim-key.ts`: scrypt N = 2^16 (this changes the key derived from a passphrase, so any passphrase-protected gift made before Dec 4 can no longer be opened with it), `passphraseProblem()` (8+ characters) and `generatePassphrase()`. The send form must call them.
- `docs/UPGRADE-AND-VERIFY.md`: solana-verify recipe and the upgrade-authority plan (multisig, time lock, immutable later).

### Proof and examples
- `scripts/e2e-devnet.ts [baseUrl]` runs five flows through the live HTTP API with fresh keypairs: single gift, pot with 3 guests, 2-minute time capsule, single cancel, pot cancel with refunds. Output: `docs/e2e-proof.json`.
- `scripts/seed-devnet.ts` seeds persisted examples (opened gift, unopened gold gift, one-year capsule, cancelled gift, wedding pot with guests from five countries): `docs/seed-examples.json`.

### Open items
- Relayer wallet holds about 0.09 devnet SOL; each e2e run costs a few thousandths. Top up with `scripts/fund-relayer.mjs` when it nears the 0.03 floor.
- Country fallback (xStocks barred in US, UK, EEA, CH, CA, AU): `lib/eligibility.ts` swaps to gold and `/api/send/build` and the practice route apply it (tested in `tests/core.test.ts` and exercised below).

### Round 2 backend fixes (infra agent, Dec 4)
- Critical: the vault is now required to be the canonical ATA in every instruction, and `create` refuses a non-empty vault (SECURITY.md, `6ace1c3`). 25 LiteSVM tests. Redeployed to devnet as sbpf v3 (devnet no longer takes v0), sha256 `2903cd27...`.
- Thanks route reads name and note from the stored chip record, is rate limited, and gives up on an unknown signature in about 8 s.
- Rate limits are shared Firestore counters (`lib/limits.ts` `rateOk`); at most 200 chip-ins per pot; practice gifts 10 per hour per IP.
- Hooks probe fixed (it needs the four transfer accounts in the probe, and spl-token returns nothing on success). The test now runs the real spl-token resolver against a real validation-account layout; only the RPC is faked.
- Mint allowlist on `openAccepted` (release and keeper). The e2e capsule is now opened by the VM keeper cron, not by the test.
- CSP allows `explorer-api.walletconnect.com`.
