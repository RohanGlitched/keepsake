"""Spike analysis: turn raw/*.json + mints.json + jup_quotes.json into catalogue.json and a printed table.

Usage: python -I analyze.py
Computes, per candidate token: Coingecko price, Jupiter effective price for $5/$25/$100 (UI amount =
raw / 10^decimals * scaledUiAmount multiplier), premium vs the cross-issuer price (median of
issuers' Coingecko prices for the same underlying), top Solana pool reserve, GT score/verified,
1-year growth from market_chart, and "if given a year ago" values.
"""
import json, os, statistics, time

H = os.path.dirname(os.path.abspath(__file__))
R = os.path.join(H, "raw")
J = lambda p: json.load(open(os.path.join(R, p), encoding="utf8"))
mints = json.load(open(os.path.join(H, "mints.json")))
mints.update(json.load(open(os.path.join(H, "mints_tsla.json"))))
jup = json.load(open(os.path.join(H, "jup_quotes.json")))
sp = J("simple_price_fiat.json")

CAT = [  # basket, symbol, coingecko id, mint key
    ("A slice of America (S&P 500)", "SPYx", "sp500-xstock"),
    ("A slice of America (S&P 500)", "SPYon", "spdr-s-p-500-etf-ondo-tokenized-etf"),
    ("NVIDIA", "NVDAx", "nvidia-xstock"),
    ("NVIDIA", "NVDAon", "nvidia-ondo-tokenized-stock"),
    ("Apple", "AAPLx", "apple-xstock"),
    ("Apple", "AAPLon", "apple-ondo-tokenized-stock"),
    ("Tesla", "TSLAx", "tesla-xstock"),
    ("A gram of gold", "PAXG", "pax-gold"),
    ("A gram of gold", "XAUt0", "tether-gold-tokens"),
    ("A gram of gold", "XAUm", "matrixdock-gold"),
    ("Some Bitcoin", "cbBTC", "coinbase-wrapped-btc"),
    ("Dollars", "USDC", "usd-coin"),
    ("Euros", "EURC", "euro-coin"),
]


def mult(sym):
    for e in mints.get(sym, {}).get("extensions", []):
        if e["ext"] == "scaledUiAmountConfig":
            # Token-2022 rule: newMultiplier applies once its effective timestamp has passed
            if e.get("newMultiplierEffectiveTimestamp") and time.time() >= int(e["newMultiplierEffectiveTimestamp"]):
                return float(e["newMultiplier"])
            return float(e["multiplier"])
    return 1.0


rows = []
for basket, sym, cid in CAT:
    m = mints.get(sym, {})
    dec = m.get("decimals")
    price = sp.get(cid, {}).get("usd")
    r = {"basket": basket, "symbol": sym, "cg_id": cid, "mint": m.get("mint"), "program":
         "Token-2022" if m.get("token_2022") else "SPL Token", "decimals": dec, "ui_multiplier": mult(sym),
         "extensions": [e["ext"] for e in m.get("extensions", [])], "cg_usd": price,
         "mint_authority": m.get("mint_authority"), "freeze_authority": m.get("freeze_authority")}
    for usd in ("5", "25", "100"):
        q = jup.get(sym, {}).get(usd, {})
        if q.get("outAmount") and dec is not None:
            ui = int(q["outAmount"]) / 10 ** dec * mult(sym)
            r[f"jup_px_{usd}"] = round(int(usd) / ui, 4)
            r[f"jup_impact_{usd}"] = float(q["priceImpactPct"])
            r[f"jup_route_{usd}"] = "+".join(q["route"])
    try:
        info = J(f"onchain_info_{sym}.json")["data"]["attributes"]
        r["gt_score"] = round(info.get("gt_score") or 0, 1)
        r["gt_verified"] = info.get("gt_verified")
        r["holders"] = (info.get("holders") or {}).get("count")
        r["gt_mint_authority"] = info.get("mint_authority")
        r["gt_freeze_authority"] = info.get("freeze_authority")
    except FileNotFoundError:
        pass
    try:
        pools = J(f"onchain_pools_{sym}.json")["data"]
        top = max(pools, key=lambda p: float(p["attributes"].get("reserve_in_usd") or 0))
        r["top_pool"] = top["attributes"]["name"]
        r["top_pool_dex"] = top["relationships"]["dex"]["data"]["id"]
        r["top_pool_reserve_usd"] = round(float(top["attributes"]["reserve_in_usd"]))
        r["pools_count_page1"] = len(pools)
        r["pools_reserve_sum_page1"] = round(sum(float(p["attributes"].get("reserve_in_usd") or 0) for p in pools))
    except FileNotFoundError:
        pass
    rows.append(r)

# premium vs cross-issuer price (median of issuer prices for the same basket)
for basket in {r["basket"] for r in rows}:
    group = [r for r in rows if r["basket"] == basket and r["cg_usd"]]
    if len(group) > 1:
        med = statistics.median(r["cg_usd"] for r in group)
        for r in group:
            r["cross_issuer_usd"] = med
            r["premium_vs_cross_pct"] = round((r["cg_usd"] / med - 1) * 100, 3)
            if r.get("jup_px_100"):
                r["jup100_vs_cross_pct"] = round((r["jup_px_100"] / med - 1) * 100, 3)

# 1-year growth + hindsight
growth = {}
for cid in ["sp500-xstock", "pax-gold", "bitcoin", "nvidia-xstock", "usd-coin"]:
    p = J(f"chart365_{cid}.json")["prices"]
    first, last = p[0], p[-1]
    growth[cid] = {"from_ts": first[0], "from": first[1], "to": last[1], "pct": round((last[1] / first[1] - 1) * 100, 2),
                   "points": len(p), "100_a_year_ago_now": round(100 * last[1] / first[1], 2)}
mx = J("chart_max_spyx.json")["prices"]
growth["sp500-xstock_max"] = {"first_ts": mx[0][0], "first": mx[0][1], "points": len(mx)}

fx = {k: v for k, v in sp["usd-coin"].items() if not k.endswith("_24h_change") and k != "last_updated_at"}
allfiat = J("simple_price_all_fiat_spyx.json")["sp500-xstock"]
out = {"rows": rows, "growth": growth, "usdc_in_fiat": fx, "spyx_fiat_count": len(allfiat),
       "supported_vs_count": len(J("supported_vs.json")), "sol_usd": sp.get("solana", {}).get("usd")}
json.dump(out, open(os.path.join(H, "catalogue.json"), "w"), indent=1)

for r in rows:
    print(f"{r['symbol']:7}{r['program']:11} dec={r['decimals']} mult={r['ui_multiplier']:.4f} cg=${r['cg_usd']} "
          f"jup100=${r.get('jup_px_100')} imp100={r.get('jup_impact_100')} prem={r.get('premium_vs_cross_pct')} "
          f"j100vsX={r.get('jup100_vs_cross_pct')} gt={r.get('gt_score')}/{r.get('gt_verified')} holders={r.get('holders')} "
          f"pool={r.get('top_pool_dex')} ${r.get('top_pool_reserve_usd')} gtMA={r.get('gt_mint_authority')} gtFA={r.get('gt_freeze_authority')}")
print(json.dumps(growth, indent=0))
print("fiat count spyx", len(allfiat), "supported", out["supported_vs_count"], "sol", out["sol_usd"])
print({k: fx[k] for k in ("inr", "ngn", "php", "eur", "brl", "kes")})
