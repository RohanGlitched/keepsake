//! Keepsake gift escrow.
//!
//! Each gift is a `Gift` PDA (`["gift", claim_key]`) that owns a token vault
//! (its associated token account for the gift's mint). Only a signature from
//! the one-time claim key (whose secret lives in the gift link's URL fragment)
//! can accept or open it, and never before `unlock_ts`. Pots let many people
//! chip in; each chip-in is recorded in a `Contribution` PDA so a cancelled pot
//! refunds everyone pro rata. Works with SPL Token and Token-2022 mints
//! (transfer fees, permanent delegates, pausable mints, scaled UI amounts,
//! transfer hooks via passed-through accounts).

#![no_std]
#![allow(clippy::result_large_err)]

pub mod error;
pub mod ix;
pub mod state;
pub mod system;
pub mod token;

use pinocchio::{
    error::ProgramError, no_allocator, nostd_panic_handler, program_entrypoint, AccountView, Address,
    ProgramResult,
};

program_entrypoint!(process_instruction);
no_allocator!();
nostd_panic_handler!();

pub mod instruction {
    pub const CREATE: u8 = 0;
    pub const DEPOSIT: u8 = 1;
    pub const ACCEPT: u8 = 2;
    pub const OPEN: u8 = 3;
    pub const CANCEL: u8 = 4;
    pub const REFUND: u8 = 5;
    pub const CLOSE_POT: u8 = 6;
    pub const SWEEP_EMPTY: u8 = 7;
    pub const CLOSE_CHIP: u8 = 8;
}

pub fn process_instruction(program_id: &Address, accounts: &mut [AccountView], data: &[u8]) -> ProgramResult {
    let (disc, rest) = data
        .split_first()
        .ok_or(ProgramError::from(error::KeepsakeError::InvalidInstruction))?;
    match *disc {
        instruction::CREATE => ix::create::process(program_id, accounts, rest),
        instruction::DEPOSIT => ix::deposit::process(program_id, accounts, rest),
        instruction::ACCEPT => ix::accept::process(program_id, accounts, rest),
        instruction::OPEN => ix::open::process(program_id, accounts, rest),
        instruction::CANCEL => ix::cancel::process(program_id, accounts, rest),
        instruction::REFUND => ix::refund::process(program_id, accounts, rest),
        instruction::CLOSE_POT => ix::close_pot::process(program_id, accounts, rest),
        instruction::SWEEP_EMPTY => ix::sweep_empty::process(program_id, accounts, rest),
        instruction::CLOSE_CHIP => ix::close_chip::process(program_id, accounts, rest),
        _ => Err(error::KeepsakeError::InvalidInstruction.into()),
    }
}
