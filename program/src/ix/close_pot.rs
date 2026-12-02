//! 6 `close_pot` - the organiser stops further chip-ins.
//!
//! Data: none
//! Accounts: 0 sender (signer), 1 gift (w)

use super::{err, load_gift};
use crate::{error::KeepsakeError, state::*};
use pinocchio::{error::ProgramError, AccountView, Address, ProgramResult};

pub fn process(program_id: &Address, accounts: &mut [AccountView], _data: &[u8]) -> ProgramResult {
    let [sender, gift, ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let g = load_gift(program_id, gift)?;
    if !sender.is_signer() {
        return Err(err(KeepsakeError::MissingSigner));
    }
    if sender.address().as_array() != &g.sender {
        return Err(err(KeepsakeError::NotSender));
    }
    if g.kind != KIND_POT {
        return Err(err(KeepsakeError::NotAPot));
    }
    if g.status != STATUS_OPEN && g.status != STATUS_ACCEPTED {
        return Err(err(KeepsakeError::NotOpen));
    }
    let mut d = gift.try_borrow_mut()?;
    d[gift::FLAGS] |= FLAG_POT_CLOSED;
    Ok(())
}
