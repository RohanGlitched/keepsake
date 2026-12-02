"""Spike: fetch the Coingecko Pro (Analyst) + onchain endpoints Keepsake needs.

Usage: python -I cg_fetch.py <outdir> [<path to .env.local>]
Reads COINGECKO_API_KEY from the env file (default ../../.env.local) and sends it only as the
x-cg-pro-api-key header. The key is never printed or written. Skips files already fetched,
so re-runs cost nothing. ~45 calls total.
"""
import json, os, sys, time, urllib.request, urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "raw")
ENV = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, "..", "..", ".env.local")
KEY = None
for line in open(ENV, encoding="utf8"):
    if line.startswith("COINGECKO_API_KEY="):
        KEY = line.split("=", 1)[1].strip().strip('"')
assert KEY, "COINGECKO_API_KEY missing"

CG = "https://pro-api.coingecko.com/api/v3"
COIN_Q = "localization=false&tickers=false&community_data=false&developer_data=false&sparkline=false"
FIATS = "usd,inr,ngn,php,eur,gbp,brl,idr,mxn,kes,try,vnd,aed,jpy,cad,aud,zar,pkr,bdt,thb"
IDS = ("sp500-xstock,spdr-s-p-500-etf-ondo-tokenized-etf,nvidia-xstock,nvidia-ondo-tokenized-stock,"
       "apple-xstock,apple-ondo-tokenized-stock,tesla-xstock,pax-gold,tether-gold-tokens,matrixdock-gold,"
       "usd-coin,euro-coin,bitcoin,coinbase-wrapped-btc,solana")

MINTS = {
    "SPYx": "XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W",
    "SPYon": "k18WJUULWheRkSpSquYGdNNmtuE2Vbw1hpuUi92ondo",
    "NVDAx": "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh",
    "NVDAon": "gEGtLTPNQ7jcg25zTetkbmF7teoDLcrfTnQfmn2ondo",
    "PAXG": "5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW",
    "XAUt0": "AymATz4TCL9sWNEEV9Kvyz45CHVhDZ6kUgjTJPzLpU9P",
    "XAUm": "5aLhp9VnUEKcsdtkfsf2DUgpJfomx7GmYVny24dHUZoB",
    "cbBTC": "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij",
    # a known look-alike guard test: same symbol, random pump-era token is fetched by search below
}

JOBS = [
    ("rwa_microsoft", f"{CG}/rwas/microsoft?tokens=true"),
    ("rwa_tesla", f"{CG}/rwas/tesla?tokens=true"),
    ("rwas_markets_p1", f"{CG}/rwas/markets?per_page=100&page=1"),
    ("supported_vs", f"{CG}/simple/supported_vs_currencies"),
    ("simple_price_fiat", f"{CG}/simple/price?ids={IDS}&vs_currencies={FIATS}&include_24hr_change=true&include_last_updated_at=true"),
    ("simple_price_all_fiat_spyx", f"{CG}/simple/price?ids=sp500-xstock&vs_currencies=" +
     "usd,aed,ars,aud,bdt,bhd,bmd,brl,cad,chf,clp,cny,czk,dkk,eur,gbp,gel,hkd,huf,idr,ils,inr,jpy,krw,kwd,lkr,mmk,mxn,myr,ngn,nok,nzd,php,pkr,pln,rub,sar,sek,sgd,thb,try,twd,uah,vef,vnd,zar,xdr,xag,xau,kes,egp,ghs,mad,cop,pen,uyu,crc,dop,kzt,bob")
]
for cid in ["sp500-xstock", "spdr-s-p-500-etf-ondo-tokenized-etf", "nvidia-xstock",
            "nvidia-ondo-tokenized-stock", "apple-xstock", "tesla-xstock", "pax-gold",
            "tether-gold-tokens", "matrixdock-gold", "coinbase-wrapped-btc", "usd-coin"]:
    JOBS.append((f"coin_{cid}", f"{CG}/coins/{cid}?{COIN_Q}"))
for cid in ["sp500-xstock", "pax-gold", "bitcoin", "nvidia-xstock", "usd-coin"]:
    JOBS.append((f"chart365_{cid}", f"{CG}/coins/{cid}/market_chart?vs_currency=usd&days=365&interval=daily"))
JOBS.append(("chart_max_spyx", f"{CG}/coins/sp500-xstock/market_chart?vs_currency=usd&days=max&interval=daily"))
JOBS.append(("tickers_sp500-xstock", f"{CG}/coins/sp500-xstock/tickers?depth=true"))
JOBS.append(("tickers_pax-gold", f"{CG}/coins/pax-gold/tickers?depth=true"))
JOBS.append(("history_spyx_2025-12-02", f"{CG}/coins/sp500-xstock/history?date=02-12-2025&localization=false"))
JOBS.append(("rwa_gold_pro", f"{CG}/rwas/gold?tokens=true"))
for sym, m in MINTS.items():
    JOBS.append((f"onchain_info_{sym}", f"{CG}/onchain/networks/solana/tokens/{m}/info"))
for sym in ["SPYx", "NVDAx", "PAXG", "NVDAon"]:
    JOBS.append((f"onchain_pools_{sym}", f"{CG}/onchain/networks/solana/tokens/{MINTS[sym]}/pools?page=1"))
JOBS.append(("onchain_multi_price", f"{CG}/onchain/simple/networks/solana/token_price/" + ",".join(MINTS.values()) + "?include_market_cap=true&include_24hr_vol=true&include_total_reserve_in_usd=true"))
JOBS.append(("search_tsla", f"{CG}/search?query=tsla"))
JOBS.append(("onchain_search_tsla", f"{CG}/onchain/search/pools?query=TSLA&network=solana"))
JOBS.append(("key_usage", f"{CG}/key"))


def get(url):
    req = urllib.request.Request(url, headers={"accept": "application/json", "x-cg-pro-api-key": KEY,
                                               "user-agent": "keepsake-spike/0.2"})
    with urllib.request.urlopen(req, timeout=40) as r:
        return r.read()


os.makedirs(OUT, exist_ok=True)
for name, url in JOBS:
    path = os.path.join(OUT, name + ".json")
    if os.path.exists(path) and os.path.getsize(path) > 300 and name != "key_usage":
        continue
    for attempt in range(3):
        try:
            body = get(url)
            open(path, "wb").write(body)
            print("ok", name, len(body), flush=True)
            break
        except urllib.error.HTTPError as e:
            msg = e.read()[:160].decode("utf8", "replace")
            print("http", e.code, name, msg, flush=True)
            if e.code != 429:
                open(path + ".err", "w").write(f"{e.code} {msg}")
                break
            time.sleep(10)
        except Exception as e:
            print("err", name, e, flush=True)
            time.sleep(3)
    time.sleep(0.25)
print("done")
