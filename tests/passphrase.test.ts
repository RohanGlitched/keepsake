import { describe, expect, it } from "vitest";
import { generatePassphrase, passphraseProblem } from "@/lib/crypto/claim-key";

describe("passphrase rules", () => {
  it("rejects common and patterned passphrases", () => {
    for (const p of ["password", "password123", "Password123", "12345678", "iloveyou", "qwertyuiop", "abcabcabcabc", "happybirthday", "1234567890", "aaaaaaaaaa"]) expect(passphraseProblem(p), p).not.toBeNull();
  });
  it("accepts a real phrase and the suggested one", () => {
    expect(passphraseProblem("blue heron on the pier")).toBeNull();
    for (let i = 0; i < 20; i++) expect(passphraseProblem(generatePassphrase())).toBeNull();
  });
});
