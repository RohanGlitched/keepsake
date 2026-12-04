# Security

Keepsake is a hackathon build on Solana devnet. Mainnet is not deployed. If you find a problem, open an issue on
the repository or contact the maintainer listed on the GitHub profile.

### Upgrade authority

The program's upgrade authority on devnet is a Squads v4 multisig vault, 2 of 3 (`8LzguoJGTbNqY4dajvYucsDzUqvJkadByRzdgrK77pEH`; multisig `8nsh5BiJ2rkheYBRqVyUteQp81L7kH4NybKAgXbbkC8`), moved off the single deployer key on 4 Dec 2026 in tx `2S4CsgyES2HvXrNLq9JXBjuySFe4xKKkzoz2zjtMbzzAPgvAorWMLPrGS2Wq78XngFJcRkM572m89YHfoxRb3HGk`. The three members are still held by one developer and the time lock is 0, so this is not yet independent custody; details and the verify steps are in [docs/UPGRADE-AND-VERIFY.md](docs/UPGRADE-AND-VERIFY.md).

## Findings and fixes

### Decoy vault could close a Gift while the real vault kept its tokens (critical, devnet only)

Found by an adversarial review of the repository on Dec 4, fixed in `6ace1c3`, deployed to devnet the same day
(program sha256 `2903cd274f4823cfd0359926b1bcbb23c2803112787b7b9760a9686aefbefdc5`).

- Cause: `check_vault` checked that the vault was a token account of the right mint owned by the Gift PDA, but not
  that its address was the canonical associated token account of (gift, mint, token program). Anyone can create a
  second token account owned by the Gift PDA.
- Impact: a decoy (empty) account passed to `sweep_empty`, `open` or `refund` made the program close the Gift while
  the real vault, with the deposited tokens, stayed behind. The attacker could then create a new Gift at the same
  claim key (the PDA was free again) and, as its sender, `cancel` it to take the real vault's balance.
- Fix: every vault-touching instruction (`deposit`, `open`, `cancel`, `refund`, `sweep_empty`, `create`) now requires
  the vault address to equal the canonical ATA. `create` also refuses a vault that already holds tokens, so a
  surviving or pre-funded vault can never be adopted by a new Gift.
- Tests: `decoy_vault_refused_by_every_instruction`, `create_rejects_decoy_and_prefunded_vaults` and
  `recreate_at_closed_claim_key_cannot_take_a_surviving_vault` in `program/tests/escrow.rs`.
- Funds at risk: only devnet test tokens. No mainnet program existed.

### Build note

Devnet stopped accepting sbpf v0 deploys, so the program is now built with `cargo build-sbf --arch v3`.
