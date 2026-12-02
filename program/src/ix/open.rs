//! 3 `open` - release the whole live vault balance to the recipient and close
//! the vault and the Gift (rent back to the rent payer).
//!
//! Data: none
//! Accounts: 0 claim key (signer if the gift is not accepted; any account once accepted),
//!           1 gift (w), 2 mint (w), 3 vault (w), 4 recipient token account (w),
//!           5 recipient wallet, 6 rent payer (w), 7 token program, 8.. transfer-hook accounts
//!
//! Rules: now >= unlock_ts. Not accepted: the claim key must sign and picks the
//! recipient. Accepted: the recipient is fixed and anyone may trigger it.

use super::{check_dest, check_mint_and_program, check_vault, err, load_gift, now, release_and_close_vault};
use crate::{error::KeepsakeError, state::*, system::close_program_account, token};
use pinocchio::{
    cpi::{Seed, Signer},
    error::ProgramError,
    AccountView, Address, ProgramResult,
};

pub fn process(program_id: &Address, accounts: &mut [AccountView], _data: &[u8]) -> ProgramResult {
    if accounts.len() < 8 {
        return Err(ProgramError::NotEnoughAccountKeys);
    }
    let (fixed, extra) = accounts.split_at_mut(8);
    let [claim, gift, mint, vault, dest, recipient, rent_payer, token_program] = fixed else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let g = load_gift(program_id, gift)?;
    match g.status {
        STATUS_OPEN => {
            if !claim.is_signer() {
                return Err(err(KeepsakeError::MissingSigner));
            }
            if claim.address().as_array() != &g.claim_key {
                return Err(err(KeepsakeError::WrongClaimKey));
            }
        }
        STATUS_ACCEPTED => {
            if recipient.address().as_array() != &g.recipient {
                return Err(err(KeepsakeError::WrongRecipient));
            }
        }
        _ => return Err(err(KeepsakeError::NotOpen)),
    }
    if now()? < g.unlock_ts {
        return Err(err(KeepsakeError::Sealed));
    }
    if rent_payer.address().as_array() != &g.rent_payer {
        return Err(err(KeepsakeError::WrongRentPayer));
    }
    check_mint_and_program(&g, mint, token_program)?;
    let v = check_vault(vault, gift, mint, token_program)?;
    let decimals = token::mint_decimals(mint, v.amount > 0)?;
    check_dest(dest, recipient.address().as_array(), mint, token_program, vault)?;

    let bump = [g.bump];
    let seeds = [Seed::from(GIFT_SEED), Seed::from(&g.claim_key), Seed::from(&bump)];
    let signer = [Signer::from(&seeds)];
    release_and_close_vault(
        token_program, mint, vault, Some(&*dest), gift, rent_payer, extra, v.amount, v.withheld, decimals, &signer,
    )?;
    close_program_account(gift, rent_payer)
}
