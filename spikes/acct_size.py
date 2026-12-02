"""Spike: measure real Token-2022 token-account sizes for gift mints (read-only).
Finds a holder via Coingecko onchain top_holders (Analyst), then reads that holder's token account
with getTokenAccountsByOwner. Usage: python -I acct_size.py"""
import json, urllib.request, time, os
H = os.path.dirname(os.path.abspath(__file__))
KEY = [l.split('=',1)[1].strip().strip('"') for l in open(os.path.join(H,'..','..','.env.local')) if l.startswith('COINGECKO_API_KEY=')][0]
RPC = "https://api.mainnet-beta.solana.com"
def rpc(m, p):
    r = urllib.request.Request(RPC, data=json.dumps({"jsonrpc":"2.0","id":1,"method":m,"params":p}).encode(), headers={"content-type":"application/json"})
    return json.load(urllib.request.urlopen(r, timeout=30))
def cg(path):
    return json.load(urllib.request.urlopen(urllib.request.Request("https://pro-api.coingecko.com/api/v3"+path, headers={"x-cg-pro-api-key":KEY}), timeout=30))
out = {}
for sym, mint in {"SPYx":"XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W","SPYon":"k18WJUULWheRkSpSquYGdNNmtuE2Vbw1hpuUi92ondo","PAXG":"5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW"}.items():
    th = cg(f"/onchain/networks/solana/tokens/{mint}/top_holders?holders=10")
    holders = th["data"]["attributes"]["holders"]
    owner = holders[-1]["address"]
    res = rpc("getTokenAccountsByOwner", [owner, {"mint": mint}, {"encoding":"jsonParsed"}])["result"]["value"]
    acc = res[0]
    exts = [e["extension"] for e in acc["account"]["data"]["parsed"]["info"].get("extensions", [])]
    out[sym] = {"holder_rank": len(holders), "token_account": acc["pubkey"], "bytes": acc["account"]["space"], "extensions": exts}
    print(sym, out[sym], flush=True)
    time.sleep(3)
json.dump(out, open(os.path.join(H,'acct_size.json'),'w'), indent=1)
