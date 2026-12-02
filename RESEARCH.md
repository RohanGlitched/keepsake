# Keepsake — research notes (Dec 2)

**Gap.** Stockpile (stock gifting) shut down Apr 17 2026 (giveashare.com/giveashareblog-stockpile-shutting-down-alternatives). No product gifts tokenized stocks/gold by claim link on Solana. Generic link gifting exists: TipLink (Google-login wallet), SolPacket (USDC escrow, devnet only), Fluidkey Red Envelope (Base). Outside Long Tail: Sendu/kinto (github.com/hahzterry/sendulink, xStock claim links, WIP), Slyz (github.com/Cryptojigi/slyz, neo-broker gifting by expiring links), Sowmorrow/StockNest (Base), Bell (BSC). 0 Long Tail repos.

**Demand.** 87% of couples add cash funds to registries; 24% say a cash fund is their most-wanted item (Zola 2026); 75% ask for cash (The Knot 2026). xStocks 80k+ on-chain holders, $3.5B on-chain volume (Kraken); Ondo 200+ stocks on Solana; Solflare 750+ xStocks; gold on Solana: PAXG (Jun 2026, Token-2022), XAUt0, XAUm. Newcomer pains: security (46.8%), not understanding (43%), terminal-like apps; fake "$TSLA" token kits sold for $500.

**Blockers and fixes.**
1. Eligibility: xStocks barred for US, UK, EEA, CH, CA, AU; Ondo bars US/CA → recipient declares country at claim; restricted → the gift converts to gold (PAXG) or USDC, shown honestly.
2. Backed holds a permanent delegate on xStocks; xStocks and PAXG are Token-2022 → escrow must use the Token-2022 interface; day-1 $2 mainnet spike: deposit a real xStock into escrow and claim it out.
3. Custody: program-owned escrow PDA; claiming requires a signature from a one-time key held only in the URL fragment (#), so the server never sees it; recipient gets an embedded wallet via Google (Privy/Web3Auth); sender can cancel before claim; optional unlock date enforced by the program; app relayer pays network fees; sender pays the ~0.002 SOL token-account rent. Program deploy rent is refundable when the program is closed after the event.
4. Advice: sender buys in their own wallet via Jupiter; the app states objective numbers only (premium vs cross-issuer price, depth) + disclaimers; cap gift size (~$100).
5. Data: `/rwas/{id}/market_chart` is Enterprise; `/rwas/{id}` has no underlying spot → use each token's `/coins/{id}/market_chart` (xStocks since Jun 30 2025 → ≥ 1 yr history); phrase it "premium vs cross-issuer price".
6. Exit: one-tap convert to USDC / send to an exchange, fees sponsored.

**10x.** Group pot registry (one link/QR/Blink; 30 guests chip in to "Priya & Arjun's first portfolio"); time-capsule opening enforced on-chain; a living card with anniversary nudges ("Aunt Rita's gift grew 9% since your wedding"); plain baskets ("A slice of America (S&P 500)", "A gram of gold", "Some Bitcoin", "Dollars") priced in the recipient's currency (60+ fiat); one-line data receipt ("We chose SPYx over SPYon: 0.04% closer to the cross-issuer price and a 3× deeper pool"); fake-token guard; printable QR card (PDF); corporate tier (work anniversaries). Revenue: 1% gift fee, paid registry tier, corporate gifting.

**Data-weight warning** (landscape research): Coingecko use must be heavy — issuer pick from `/rwas/{id}?tokens=true` + `/coins/{id}` + on-chain pools; fiat pricing; growth since gift; hindsight "if given a year ago"; fake-token guard via token info.

**Backup idea** if Token-2022 escrow fails: "Landed" (where your USDC becomes the most local cash, via `/coins/usd-coin/tickers?depth=true` on local exchanges).
