"""Spike: Jupiter lite-api quotes USDC -> each gift asset at $5 / $25 / $100.

Usage: python -I jup_quotes.py <out.json>
Quotes only (GET /swap/v1/quote). Builds and sends no transaction.
"""
import json, sys, time, urllib.request, urllib.error

USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
TARGETS = {
    "SPYx": "XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W",
    "SPYon": "k18WJUULWheRkSpSquYGdNNmtuE2Vbw1hpuUi92ondo",
    "NVDAx": "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh",
    "NVDAon": "gEGtLTPNQ7jcg25zTetkbmF7teoDLcrfTnQfmn2ondo",
    "AAPLx": "XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp",
    "AAPLon": "123mYEnRLM2LLYsJW3K6oyYh8uP1fngj732iG638ondo",
    "TSLAx": "XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB",
    "PAXG": "5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW",
    "XAUt0": "AymATz4TCL9sWNEEV9Kvyz45CHVhDZ6kUgjTJPzLpU9P",
    "XAUm": "5aLhp9VnUEKcsdtkfsf2DUgpJfomx7GmYVny24dHUZoB",
    "cbBTC": "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij",
    "WBTC": "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh",
    "zBTC": "zBTCug3er3tLyffELcvDNrKkCymbPWysGcWihESYfLg",
    "EURC": "HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr",
}
SIZES = [5, 25, 100]
out = {}
for sym, mint in TARGETS.items():
    out[sym] = {}
    for usd in SIZES:
        url = (f"https://lite-api.jup.ag/swap/v1/quote?inputMint={USDC}&outputMint={mint}"
               f"&amount={usd * 1_000_000}&slippageBps=100&restrictIntermediateTokens=true")
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"user-agent": "keepsake-spike/0.1"}), timeout=30) as r:
                q = json.load(r)
            out[sym][usd] = {
                "outAmount": q.get("outAmount"),
                "priceImpactPct": q.get("priceImpactPct"),
                "route": [s["swapInfo"].get("label") for s in q.get("routePlan", [])],
                "hops": len(q.get("routePlan", [])),
            }
        except urllib.error.HTTPError as e:
            out[sym][usd] = {"error": e.code, "body": e.read()[:200].decode("utf8", "replace")}
        except Exception as e:
            out[sym][usd] = {"error": str(e)}
        print(sym, usd, out[sym][usd], flush=True)
        time.sleep(1.1)
json.dump(out, open(sys.argv[1], "w"), indent=1)
