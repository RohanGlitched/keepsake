"""Spike: inspect Solana mainnet mints (program owner, authorities, Token-2022 extensions).

Usage: python -I mint_inspect.py <out.json>
Read-only RPC calls (getAccountInfo jsonParsed) against the public mainnet endpoint. Sends nothing.
"""
import json, sys, time, urllib.request

RPC = "https://api.mainnet-beta.solana.com"
MINTS = {
    "SPYx": "XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W",
    "SPYon": "k18WJUULWheRkSpSquYGdNNmtuE2Vbw1hpuUi92ondo",
    "NVDAx": "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh",
    "NVDAon": "gEGtLTPNQ7jcg25zTetkbmF7teoDLcrfTnQfmn2ondo",
    "AAPLx": "XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp",
    "AAPLon": "123mYEnRLM2LLYsJW3K6oyYh8uP1fngj732iG638ondo",
    "PAXG": "5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW",
    "XAUt0": "AymATz4TCL9sWNEEV9Kvyz45CHVhDZ6kUgjTJPzLpU9P",
    "XAUm": "5aLhp9VnUEKcsdtkfsf2DUgpJfomx7GmYVny24dHUZoB",
    "USDC": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    "EURC": "HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr",
    "cbBTC": "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij",
    "WBTC(portal)": "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh",
    "zBTC": "zBTCug3er3tLyffELcvDNrKkCymbPWysGcWihESYfLg",
}
for extra in sys.argv[2:]:
    k, v = extra.split("=")
    MINTS[k] = v


def rpc(method, params):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode()
    req = urllib.request.Request(RPC, data=body, headers={"content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


out = {}
for sym, mint in MINTS.items():
    res = rpc("getAccountInfo", [mint, {"encoding": "jsonParsed"}])["result"]["value"]
    if not res:
        out[sym] = {"mint": mint, "error": "not found"}
        continue
    info = res["data"]["parsed"]["info"] if isinstance(res["data"], dict) else {}
    exts = []
    for e in info.get("extensions", []):
        st = e.get("state", {})
        exts.append({"ext": e["extension"], **{k: v for k, v in st.items() if k in (
            "delegate", "programId", "authority", "paused", "multiplier", "newMultiplier",
            "newMultiplierEffectiveTimestamp", "transferFeeConfigAuthority", "rateAuthority",
            "currentRate", "accountState", "olderTransferFee", "newerTransferFee",
            "metadataAddress", "name", "symbol")}})
    out[sym] = {
        "mint": mint,
        "owner_program": res["owner"],
        "token_2022": res["owner"] == "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
        "decimals": info.get("decimals"),
        "supply": info.get("supply"),
        "mint_authority": info.get("mintAuthority"),
        "freeze_authority": info.get("freezeAuthority"),
        "account_bytes": res.get("space"),
        "extensions": exts,
    }
    print(sym, out[sym]["owner_program"][:6], out[sym]["decimals"], [x["ext"] for x in exts], flush=True)
    time.sleep(0.4)

json.dump(out, open(sys.argv[1], "w"), indent=1)
