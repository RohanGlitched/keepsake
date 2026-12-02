//! Test-only transfer hook for the Keepsake suite. Token-2022 calls it with
//! `Execute { amount }` (8-byte discriminator + u64). It counts nothing and
//! stores nothing; it rejects exactly 13 raw units so a test can prove the
//! hook really ran through Keepsake's passed-through accounts.
#![no_std]

use pinocchio::{error::ProgramError, no_allocator, nostd_panic_handler, program_entrypoint, AccountView, Address, ProgramResult};

program_entrypoint!(process);
no_allocator!();
nostd_panic_handler!();

const EXECUTE: [u8; 8] = [105, 37, 101, 197, 75, 251, 102, 26];

fn process(_program_id: &Address, accounts: &mut [AccountView], data: &[u8]) -> ProgramResult {
    if data.len() < 16 || data[..8] != EXECUTE {
        return Err(ProgramError::InvalidInstructionData);
    }
    // source, mint, destination, authority, validation account
    if accounts.len() < 5 {
        return Err(ProgramError::NotEnoughAccountKeys);
    }
    let mut a = [0u8; 8];
    a.copy_from_slice(&data[8..16]);
    if u64::from_le_bytes(a) == 13 {
        return Err(ProgramError::Custom(1313));
    }
    Ok(())
}
