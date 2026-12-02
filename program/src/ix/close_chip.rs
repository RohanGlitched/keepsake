//! 8 `close_chip` - crank: after a pot's Gift is gone (opened or swept),
//! closes a leftover Contribution and returns its rent to whoever paid it.
//!
//! Data: none
//! Accounts: 0 contribution (w), 1 gift address (must no longer be a live Gift), 2 rent payer (w)

use super::err;
use crate::{error::KeepsakeError, state::*, system::close_program_account};
use pinocchio::{error::ProgramError, AccountView, Address, ProgramResult};

pub fn process(program_id: &Address, accounts: &mut [AccountView], _data: &[u8]) -> ProgramResult {
    let [contribution, gift, rent_payer, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    if !contribution.owned_by(program_id) || !contribution.is_writable() {
        return Err(err(KeepsakeError::InvalidContribution));
    }
    {
        let c = contribution.try_borrow()?;
        if c.len() != chip::LEN || c[chip::DISC] != CHIP_DISC || &c[chip::GIFT..chip::GIFT + 32] != gift.address().as_array() {
            return Err(err(KeepsakeError::InvalidContribution));
        }
        if &c[chip::RENT_PAYER..chip::RENT_PAYER + 32] != rent_payer.address().as_array() {
            return Err(err(KeepsakeError::WrongRentPayer));
        }
    }
    if gift.owned_by(program_id) && gift.data_len() > 0 {
        return Err(err(KeepsakeError::GiftStillLive));
    }
    close_program_account(contribution, rent_payer)
}
