import { describe, expect, it } from "vitest";
import { PublicKey } from "@solana/web3.js";
import { decodeGift } from "@/lib/solana/program";
import { decodeEscrow, decodeUpgradeAuthority, decodeProgramPointer, parseTarget, sha256Hex, SQUADS_VAULT } from "@/lib/verify-client";

const k = (n: number) => new PublicKey(new Uint8Array(32).fill(n));
function gift() {
  const b = new Uint8Array(232);
  const dv = new DataView(b.buffer);
  b[0] = 1; b[1] = 1; b[3] = 1; b[4] = 1; b[5] = 2; b[6] = 1;
  b.set(k(1).toBytes(), 8); b.set(k(2).toBytes(), 40); b.set(k(3).toBytes(), 72); b.set(k(4).toBytes(), 104);
  dv.setBigInt64(168, 1_800_000_000n, true); dv.setBigInt64(176, 1_790_000_000n, true);
  dv.setBigUint64(184, 123456789012n, true); dv.setUint32(192, 3, true);
  b.fill(0xab, 200, 232);
  return b;
}

describe("browser escrow decoder", () => {
  it("reads the fields from the layout in program/src/state.rs", () => {
    const e = decodeEscrow(gift())!;
    expect(e.kind).toBe("pot");
    expect(e.status).toBe("accepted");
    expect(e.tokenProgram).toBe("token-2022");
    expect(e.mint).toBe(k(3).toBase58());
    expect(e.recipient).toBe(k(4).toBase58());
    expect(e.unlockTs).toBe(1_800_000_000);
    expect(e.totalIn).toBe(123456789012n);
    expect(e.contributors).toBe(3);
    expect(e.receiptHash).toBe("ab".repeat(32));
  });
  it("agrees with the server decoder on every field", () => {
    const d = gift(), s = decodeGift(d), e = decodeEscrow(d)!;
    expect([e.kind, e.status, e.tokenProgram, e.claimKey, e.sender, e.mint, e.recipient, e.unlockTs, e.createdTs, e.totalIn.toString(), e.contributors, e.receiptHash])
      .toEqual([s.kind, s.status, s.tokenProgram, s.claimKey, s.sender, s.mint, s.recipient, s.unlockTs, s.createdTs, s.totalIn, s.contributors, s.receiptHash]);
  });
  it("treats a zero receipt hash as none and a null recipient as unbound", () => {
    const d = gift(); d.fill(0, 200, 232); d.fill(0, 104, 136);
    const e = decodeEscrow(d)!;
    expect(e.receiptHash).toBeNull();
    expect(e.recipient).toBeNull();
  });
  it("rejects the wrong length or discriminator", () => {
    expect(decodeEscrow(new Uint8Array(100))).toBeNull();
    const d = gift(); d[0] = 2;
    expect(decodeEscrow(d)).toBeNull();
  });
});

describe("upgrade authority decoding", () => {
  it("reads the pointer and the authority", () => {
    const prog = new Uint8Array(36); prog[0] = 2; prog.set(k(9).toBytes(), 4);
    expect(decodeProgramPointer(prog)).toBe(k(9).toBase58());
    const pd = new Uint8Array(45); pd[0] = 3; pd[12] = 1; pd.set(new PublicKey(SQUADS_VAULT).toBytes(), 13);
    expect(decodeUpgradeAuthority(pd)).toBe(SQUADS_VAULT);
    pd[12] = 0;
    expect(decodeUpgradeAuthority(pd)).toBeNull();
    expect(decodeUpgradeAuthority(new Uint8Array(45))).toBeUndefined();
  });
});

describe("inputs and hashing", () => {
  const addr = k(7).toBase58();
  const h = "a".repeat(64);
  it("parses addresses, links and hashes", () => {
    expect(parseTarget(addr)).toEqual({ address: addr });
    expect(parseTarget(`https://keepsake-seven-nu.vercel.app/g/${addr}?x=1`)).toEqual({ address: addr });
    expect(parseTarget(`https://x.app/pot/${addr}`)).toEqual({ address: addr });
    expect(parseTarget(h.toUpperCase())).toEqual({ receiptHash: h });
    expect(parseTarget(`https://x.app/r/${h}`)).toEqual({ receiptHash: h });
    expect(parseTarget("hello")).toBeNull();
  });
  it("hashes like the server (SHA-256 of the JSON text)", async () => {
    const { createHash } = await import("node:crypto");
    const r = { v: 2, basket: "gold", amountUsd: 25 };
    expect(await sha256Hex(JSON.stringify(r))).toBe(createHash("sha256").update(JSON.stringify(r)).digest("hex"));
  });
});
