//! 0 `create` - initialise a Gift (single gift or pot).
//!
//! Data: kind u8, flags u8, gift_bump u8, claim_key [32], unlock_ts i64, receipt_hash [32]
//! Accounts: 0 payer (signer, writable), 1 sender (signer), 2 gift (writable),
//!           3 mint, 4 vault (ATA(gift, mint), created earlier in the tx), 5 system program

use super::{err, now};
use crate::{
    error::KeepsakeError,
    state::*,
    system::create_pda_account,
    token,
};
use pinocchio::{
    cpi::{Seed, Signer},
    error::ProgramError,
    AccountView, Address, ProgramResult,
};

pub fn process(program_id: &Address, accounts: &mut [AccountView], data: &[u8]) -> ProgramResult {
    let [payer, sender, gift, mint, vault, system, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    if data.len() != 75 {
        return Err(err(KeepsakeError::InvalidInstruction));
    }
    let kind = data[0];
    let flags = data[1];
    let bump = data[2];
    let mut claim = [0u8; 32];
    claim.copy_from_slice(&data[3..35]);
    let unlock_ts = rd_i64(data, 35);
    let mut receipt = [0u8; 32];
    receipt.copy_from_slice(&data[43..75]);

    if !payer.is_signer() || !sender.is_signer() {
        return Err(err(KeepsakeError::MissingSigner));
    }
    if kind != KIND_SINGLE && kind != KIND_POT {
        return Err(err(KeepsakeError::InvalidKind));
    }
    if flags & !CREATE_FLAGS_MASK != 0 {
        return Err(err(KeepsakeError::InvalidFlags));
    }
    if claim == [0u8; 32] {
        return Err(err(KeepsakeError::InvalidClaimKey));
    }
    let ts = now()?;
    if unlock_ts > ts.saturating_add(MAX_SEAL_SECS) {
        return Err(err(KeepsakeError::UnlockTooFar));
    }

    // PDA check: ["gift", claim_key, bump]
    // The bump must be the canonical one (the highest that gives an off-curve address): one claim key, one Gift account.
    let (expected, canonical) = Address::find_program_address(&[GIFT_SEED, &claim], program_id);
    if gift.address() != &expected || bump != canonical {
        return Err(err(KeepsakeError::InvalidPda));
    }

    // Mint and vault.
    let mint_owner = mint.owner();
    let tpk = token::program_kind(&mint_owner)?;
    token::mint_decimals(mint, false)?;
    super::check_canonical_vault(vault, gift, mint, &mint_owner)?;
    let v = token::read_token_account(vault, &mint_owner)?;
    if v.amount != 0 {
        // an orphan or pre-funded vault can never be adopted by a new Gift
        return Err(err(KeepsakeError::InvalidVault));
    }
    if &v.owner != gift.address().as_array() || &v.mint != mint.address().as_array() {
        return Err(err(KeepsakeError::InvalidVault));
    }

    let bump_arr = [bump];
    let seeds = [Seed::from(GIFT_SEED), Seed::from(&claim), Seed::from(&bump_arr)];
    let signer = [Signer::from(&seeds)];
    create_pda_account(system, payer, gift, gift::LEN, program_id, &signer)?;

    let mut d = gift.try_borrow_mut()?;
    d[gift::DISC] = GIFT_DISC;
    d[gift::VERSION] = VERSION;
    d[gift::BUMP] = bump;
    d[gift::KIND] = kind;
    d[gift::STATUS] = STATUS_OPEN;
    d[gift::FLAGS] = flags;
    d[gift::TOKEN_PROGRAM_KIND] = tpk;
    wr_key(&mut d, gift::CLAIM_KEY, &claim);
    wr_key(&mut d, gift::SENDER, sender.address().as_array());
    wr_key(&mut d, gift::MINT, mint.address().as_array());
    wr_key(&mut d, gift::RENT_PAYER, payer.address().as_array());
    wr_u64(&mut d, gift::UNLOCK_TS, unlock_ts as u64);
    wr_u64(&mut d, gift::CREATED_TS, ts as u64);
    wr_key(&mut d, gift::RECEIPT_HASH, &receipt);
    Ok(())
}
