//! 2 `accept` - bind the gift to a recipient wallet (time capsule: "accept now,
//! opens on the date"). After this a leaked link can no longer redirect it.
//!
//! Data: recipient [32]
//! Accounts: 0 claim key (signer), 1 gift (w)

use super::{err, load_gift};
use crate::{error::KeepsakeError, state::*};
use pinocchio::{error::ProgramError, AccountView, Address, ProgramResult};

pub fn process(program_id: &Address, accounts: &mut [AccountView], data: &[u8]) -> ProgramResult {
    let [claim, gift, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    if data.len() != 32 {
        return Err(err(KeepsakeError::InvalidInstruction));
    }
    let mut recipient = [0u8; 32];
    recipient.copy_from_slice(data);
    if recipient == [0u8; 32] {
        return Err(err(KeepsakeError::WrongRecipient));
    }
    let g = load_gift(program_id, gift)?;
    if !claim.is_signer() {
        return Err(err(KeepsakeError::MissingSigner));
    }
    if claim.address().as_array() != &g.claim_key {
        return Err(err(KeepsakeError::WrongClaimKey));
    }
    if g.status == STATUS_ACCEPTED {
        return Err(err(KeepsakeError::AlreadyAccepted));
    }
    if g.status != STATUS_OPEN {
        return Err(err(KeepsakeError::NotOpen));
    }
    let mut d = gift.try_borrow_mut()?;
    wr_key(&mut d, gift::RECIPIENT, &recipient);
    d[gift::STATUS] = STATUS_ACCEPTED;
    Ok(())
}
