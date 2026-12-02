//! 4 `cancel` - the sender takes a gift back before it is accepted.
//!
//! Data: none
//! Accounts: 0 sender (signer), 1 gift (w), 2 mint (w), 3 vault (w),
//!           4 sender token account (w), 5 rent payer (w), 6 token program,
//!           7.. transfer-hook accounts
//!
//! Single gift (or a pot nobody has chipped into): vault -> sender, close all.
//! Pot with contributors: status becomes cancelled and `refund` pays everyone
//! back pro rata (accounts 2..6 are checked but nothing moves).

use super::{check_dest, check_mint_and_program, check_vault, err, load_gift, release_and_close_vault};
use crate::{error::KeepsakeError, state::*, system::close_program_account, token};
use pinocchio::{
    cpi::{Seed, Signer},
    error::ProgramError,
    AccountView, Address, ProgramResult,
};

pub fn process(program_id: &Address, accounts: &mut [AccountView], _data: &[u8]) -> ProgramResult {
    if accounts.len() < 7 {
        return Err(ProgramError::NotEnoughAccountKeys);
    }
    let (fixed, extra) = accounts.split_at_mut(7);
    let [sender, gift, mint, vault, dest, rent_payer, token_program] = fixed else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let g = load_gift(program_id, gift)?;
    if !sender.is_signer() {
        return Err(err(KeepsakeError::MissingSigner));
    }
    if sender.address().as_array() != &g.sender {
        return Err(err(KeepsakeError::NotSender));
    }
    if g.status == STATUS_ACCEPTED {
        return Err(err(KeepsakeError::AlreadyAccepted));
    }
    if g.status != STATUS_OPEN {
        return Err(err(KeepsakeError::NotOpen));
    }
    if rent_payer.address().as_array() != &g.rent_payer {
        return Err(err(KeepsakeError::WrongRentPayer));
    }
    check_mint_and_program(&g, mint, token_program)?;
    let v = check_vault(vault, gift, mint, token_program)?;

    if g.kind == KIND_POT && g.contributors > 0 {
        let mut d = gift.try_borrow_mut()?;
        d[gift::STATUS] = STATUS_CANCELLED;
        return Ok(());
    }

    let decimals = token::mint_decimals(mint, v.amount > 0)?;
    check_dest(dest, &g.sender, mint, token_program, vault)?;
    let bump = [g.bump];
    let seeds = [Seed::from(GIFT_SEED), Seed::from(&g.claim_key), Seed::from(&bump)];
    let signer = [Signer::from(&seeds)];
    release_and_close_vault(
        token_program, mint, vault, Some(&*dest), gift, rent_payer, extra, v.amount, v.withheld, decimals, &signer,
    )?;
    close_program_account(gift, rent_payer)
}
