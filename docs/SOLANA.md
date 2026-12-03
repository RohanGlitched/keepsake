# Solana in Keepsake

Every Solana touchpoint, what is read from mainnet and what is written to devnet, and how to try each one in about a minute.

**The rule:** mainnet is read-only. Keepsake never signs or sends anything on mainnet. Every transaction a wallet signs, and every one the server signs, is on **devnet**, in practice mode: the tokens are practice mints that mirror real ones, with no value. The server checks nothing is sent anywhere else (`SOLANA_CLUSTER=devnet`; the e2e script also checks the RPC's genesis hash before it signs).

Live site: https://keepsake-seven-nu.vercel.app. Chain ids: devnet `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1` (every Action response says so in `X-Blockchain-Ids`), mainnet `solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp` (not used for any transaction).

## The map

| Touchpoint | Cluster | Read or write | Where |
|---|---|---|---|
| **Keepsake escrow program** `75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV` (Pinocchio, no Anchor). Instructions `create`, `deposit`, `accept`, `open`, `cancel`, `refund`, `close_pot`, `sweep_empty`, `close_chip`. Gift and Contribution PDAs. [Explorer](https://explorer.solana.com/address/75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV?cluster=devnet) | devnet | write (wallets sign; the fee wallet co-signs) | `program/`, `lib/solana/program.ts`, `lib/solana/relayer.ts` |
| **Pot chip-in Blink**, `deposit` into a pot plus a `Contribution` PDA for the guest | devnet | write (the guest's wallet signs) | `app/api/actions/pot/[slug]` |
| **Chained thank-you card** (`links.next`): verifies the signature on chain, writes the wall, answers with the wall | devnet | read (RPC `getTransaction`) | `app/api/actions/pot/[slug]/thanks` |
| **Gift Blink**: a sealed gift card; sender-only top-up (`deposit`) and cancel (`cancel`) | devnet | read for the card; write when the sender signs | `app/api/actions/gift/[id]` |
| **Solana Pay QR**: a transaction request for a pot chip-in | devnet | write (the scanning wallet signs) | `app/api/actions/pot/[slug]/pay`, `lib/actions.ts` |
| **`/actions.json`**: maps `/pot/*` and `/g/*` links to the Action routes | n/a | discovery file | `app/actions.json/route.ts` |
| **Practice mints**, 8 of them, with the same Token-2022 extensions as the real tokens (permanent delegate, pausable, scaled UI amount): pSPY, pNVDA, pAAPL, pTSLA, pXAU (Token-2022), pBTC, pUSD, pEUR (SPL Token). The practice faucet key mints them in the same transaction as a deposit, standing in for a swap | devnet | write | `lib/catalogue.ts`, `lib/solana/relayer.ts` |
| Mint facts for the real tokens (SPYx, SPYon, PAXG, XAUt0, USDC, ...): supply, authorities, extensions, scaled-UI multiplier | **mainnet** | read only (`getMultipleAccounts`) | `lib/rpc.ts`, `lib/choose.ts`, `/api/guard` |
| Jupiter quotes for the token-choice receipt | mainnet (quotes only; no swap is built) | read only (HTTP) | `lib/jup.ts`, `lib/choose.ts` |
| Relayer (fee wallet) | devnet | pays fees and rent; only co-signs transactions the server built, from an allowlist of programs | `lib/solana/relayer.ts`, `/api/health` |

Devnet keys (relayer, practice faucet) are server-side secrets, never in the repository. The e2e script uses throwaway keypairs that hold no SOL.

## Try each one in 60 seconds

Use a devnet wallet (Phantom: Settings, Developer Settings, Testnet Mode). No devnet SOL is needed: the fee wallet pays, and the practice tokens are minted for you in the same transaction.

1. **Make a pot (20 s).** https://keepsake-seven-nu.vercel.app/pot/new: pick gold or the S&P 500, name it, sign once. Practice wallet (in the browser) works without any extension. You get a `/pot/<slug>` link.
2. **Open the pot as a Blink.** `https://dial.to/?action=solana-action%3Ahttps%3A%2F%2Fkeepsake-seven-nu.vercel.app%2Fapi%2Factions%2Fpot%2F<slug>&cluster=devnet`. Press "Chip in $10". After it confirms, the chained card says thank you and lists the wall. Example pot made by the e2e run: https://keepsake-seven-nu.vercel.app/api/actions/pot/actions-e2e-test-pot-by7a (raw JSON; wrap it in the dial.to link above).
3. **Solana Pay QR.** Fetch the data (the pot page's "Pay from another phone" panel uses it): `https://keepsake-seven-nu.vercel.app/api/actions/pot/<slug>/pay?amount=5` (JSON with `solanaPay`, `actionUrl`, `dialTo`, `qrSvg`) or `...&format=svg` for the picture. Scan with a Solana Pay wallet set to devnet.
4. **Gift Blink.** Make a gift on `/send`; its address is on the proof screen. Open `https://dial.to/?action=solana-action%3Ahttps%3A%2F%2Fkeepsake-seven-nu.vercel.app%2Fapi%2Factions%2Fgift%2F<address>&cluster=devnet`. The card shows the sealed gift and no key. "Top up" and "Cancel" work only from the sender's wallet; anyone else gets a refusal.
5. **Read the transactions.** Every signature in [`actions-e2e-proof.json`](actions-e2e-proof.json) opens on Explorer with `cluster=devnet`.

Raw checks (no wallet):

```
curl -s https://keepsake-seven-nu.vercel.app/api/actions/pot/<slug>
curl -s -X POST "https://keepsake-seven-nu.vercel.app/api/actions/pot/<slug>?amount=5&name=Rhea" \
  -H 'content-type: application/json' -d '{"account":"<any devnet pubkey>"}'
curl -s https://keepsake-seven-nu.vercel.app/actions.json
```

## The Actions spec, point by point

- **CORS** on every Action route and `/actions.json`: `Access-Control-Allow-Origin: *`, `Allow-Methods: GET,POST,PUT,OPTIONS`, `Allow-Headers` including `Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Action-Version, X-Blockchain-Ids`; `OPTIONS` answered. `next.config.ts` repeats the CORS headers on `/api/actions/*` as a backstop for platform errors. The site's other security headers are untouched; gift and card pages keep their strict CSP.
- **`X-Action-Version: 2.4`** and **`X-Blockchain-Ids`** (devnet) on every response, errors included.
- **GET** returns `type: "action"` with `icon` (an absolute PNG), `title`, `description`, `label` and `links.actions`: `transaction` buttons ($10, $25, $50), one `transaction` with `parameters` (`amount` number 1 to 100, `name` text, `note` textarea), and an `external-link`. A closed or opened pot returns `disabled: true` and `error.message`.
- **POST** returns `type: "transaction"` (base64, `message`) or a non-2xx `{message}` the wallet shows (bad account, amount out of range, pot closed, beta cap, fee wallet paused, rate limit). Messages never leak internals.
- **Action chaining**: the pot POST returns `links.next = {type: "post", href}`. The wallet POSTs `{account, signature}` there. The server waits for the transaction, checks it is a successful Keepsake `deposit` by that account into this pot (reading the amount from the instruction itself), writes the wall once per signature, and answers with an `action` card: thank you, the last five wall entries, and "Chip in again", "See the wall", "Start a pot like this".
- **Solana Pay** (transaction request): `solana:` + the URL-encoded https Action URL. The same endpoint serves it: GET gives `label` and `icon`, POST `{account}` gives `{transaction, message}`.
- **Tests**: `tests/actions.test.ts` (11 tests) validates card, POST and header shapes against the spec's fields, including the `{param}` placeholders, `disabled`/`error`, `links.next` post and inline, and the Solana Pay URL encoding. `scripts/actions-e2e.ts` runs the same validator against the live site.

## What the Blinks do and do not claim

- **Practice mode.** A chip-in moves practice tokens (for example pXAU) that the faucet mints in the same transaction. The amounts are sized from the live price of the real token the practice mint mirrors, from Coingecko. No real money moves, and the practice token has no value.
- **Fee payer.** The transaction's fee payer is Keepsake's fee wallet (it pays fees and the rent of the guest's Contribution account), already partially signed. The guest's wallet adds its signature. A wallet that refuses partially signed (sponsored) transactions cannot send it; this was tested with a keypair signer, not yet with every wallet.
- **The wall.** The chained card writes the wall. A wallet that does not follow `links.next` (a plain Solana Pay scan) still chips in on chain, and the pot's total and contributor count come from the chain, but that guest's name is not on the wall. The e2e run shows this: guest 2 paid through the Solana Pay path and the chain has 2 contributions, while the wall has Rhea only.
- **The gift card shows no key.** Keepsake never stores the claim key (it lives in the link's `#fragment`) and never returns the sealed note, so the Blink cannot show either. The gift's address, state, date and value are public chain data.
- **Top up and cancel** are checked twice: by the server against the gift's sender, and by the program, which rejects any other signer.
- **Unfurling on X** needs the Blink client (the browser extension or an X partner) to read `/actions.json`; Dialect's registry status is unclear, so the dial.to link is the dependable path.

## The e2e proof

[`actions-e2e-proof.json`](actions-e2e-proof.json) (re-run on the fixed binary, hash and slot in the file; the pre-fix run is `actions-e2e-proof.pre-fix.json`), run by `scripts/actions-e2e.ts` against the live site on devnet with fresh keypairs. It records the Explorer link of every signature: the organiser's pot and gift creation, guest 1's Blink chip-in plus the chained card, guest 2's Solana Pay chip-in, a stranger's refused top-up, the sender's top-up and cancel. The run needs the fee wallet to have devnet SOL (about 0.005 SOL for a full run, measured; rent comes back when a gift is cancelled).
