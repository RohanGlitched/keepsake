//! 7 `sweep_empty` - crank: closes a gift whose vault was emptied from outside
//! (an issuer's permanent delegate seized or burned the tokens). Only allowed
//! once something had been deposited, so a fresh, still-empty pot can't be swept.
//!
//! Data: none
//! Accounts: 0 gift (w), 1 mint (w), 2 vault (w), 3 rent payer (w), 4 token program

use super::{check_mint_and_program, check_vault, err, load_gift, release_and_close_vault};
use crate::{error::KeepsakeError, state::*, system::close_program_account};
use pinocchio::{
    cpi::{Seed, Signer},
    error::ProgramError,
    AccountView, Address, ProgramResult,
};

pub fn process(program_id: &Address, accounts: &mut [AccountView], _data: &[u8]) -> ProgramResult {
    let [gift, mint, vault, rent_payer, token_program, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let g = load_gift(program_id, gift)?;
    if rent_payer.address().as_array() != &g.rent_payer {
        return Err(err(KeepsakeError::WrongRentPayer));
    }
    check_mint_and_program(&g, mint, token_program)?;
    let v = check_vault(vault, gift, mint, token_program)?;
    if v.amount != 0 {
        return Err(err(KeepsakeError::VaultNotEmpty));
    }
    if g.total_in == 0 {
        return Err(err(KeepsakeError::NothingDeposited));
    }
    let bump = [g.bump];
    let seeds = [Seed::from(GIFT_SEED), Seed::from(&g.claim_key), Seed::from(&bump)];
    let signer = [Signer::from(&seeds)];
    release_and_close_vault(token_program, mint, vault, None, gift, rent_payer, &[], 0, v.withheld, 0, &signer)?;
    {
        let mut d = gift.try_borrow_mut()?;
        d[gift::STATUS] = STATUS_EMPTIED;
    }
    close_program_account(gift, rent_payer)
}
