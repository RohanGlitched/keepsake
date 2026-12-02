//! System program CPIs used to create program accounts at PDAs.

use crate::error::KeepsakeError;
use pinocchio::{
    cpi::{invoke_signed, Signer},
    error::ProgramError,
    instruction::{InstructionAccount, InstructionView},
    sysvars::{rent::Rent, Sysvar},
    AccountView, Address, ProgramResult,
};

pub const SYSTEM_PROGRAM_ID: Address = Address::new_from_array([0u8; 32]);

/// Creates `target` (a PDA signed by `signer`) owned by `owner` with `space`
/// bytes, funded rent-exempt by `payer`. Works even if someone pre-funded the
/// address with lamports (transfer + allocate + assign instead of create).
pub fn create_pda_account(
    system: &AccountView,
    payer: &AccountView,
    target: &AccountView,
    space: usize,
    owner: &Address,
    signer: &[Signer],
) -> ProgramResult {
    if system.address() != &SYSTEM_PROGRAM_ID {
        return Err(ProgramError::IncorrectProgramId);
    }
    if !target.owned_by(&SYSTEM_PROGRAM_ID) || target.data_len() != 0 {
        return Err(KeepsakeError::AlreadyInitialized.into());
    }
    let needed = Rent::get()?.try_minimum_balance(space)?;
    let current = target.lamports();
    if current == 0 {
        let mut data = [0u8; 52];
        // CreateAccount = 0
        data[4..12].copy_from_slice(&needed.to_le_bytes());
        data[12..20].copy_from_slice(&(space as u64).to_le_bytes());
        data[20..52].copy_from_slice(owner.as_array());
        let metas = [
            InstructionAccount::writable_signer(payer.address()),
            InstructionAccount::writable_signer(target.address()),
        ];
        let ix = InstructionView { program_id: &SYSTEM_PROGRAM_ID, data: &data, accounts: &metas };
        return invoke_signed(&ix, &[*payer, *target], signer);
    }
    if current < needed {
        let mut data = [0u8; 12];
        data[0] = 2; // Transfer
        data[4..12].copy_from_slice(&(needed - current).to_le_bytes());
        let metas = [
            InstructionAccount::writable_signer(payer.address()),
            InstructionAccount::writable(target.address()),
        ];
        let ix = InstructionView { program_id: &SYSTEM_PROGRAM_ID, data: &data, accounts: &metas };
        invoke_signed(&ix, &[*payer, *target], &[])?;
    }
    {
        let mut data = [0u8; 12];
        data[0] = 8; // Allocate
        data[4..12].copy_from_slice(&(space as u64).to_le_bytes());
        let metas = [InstructionAccount::writable_signer(target.address())];
        let ix = InstructionView { program_id: &SYSTEM_PROGRAM_ID, data: &data, accounts: &metas };
        invoke_signed(&ix, &[*target], signer)?;
    }
    let mut data = [0u8; 36];
    data[0] = 1; // Assign
    data[4..36].copy_from_slice(owner.as_array());
    let metas = [InstructionAccount::writable_signer(target.address())];
    let ix = InstructionView { program_id: &SYSTEM_PROGRAM_ID, data: &data, accounts: &metas };
    invoke_signed(&ix, &[*target], signer)
}

/// Closes a program-owned account, sending its lamports to `dest`.
pub fn close_program_account(acc: &mut AccountView, dest: &mut AccountView) -> ProgramResult {
    let total = dest
        .lamports()
        .checked_add(acc.lamports())
        .ok_or(ProgramError::from(KeepsakeError::MathOverflow))?;
    dest.set_lamports(total);
    acc.set_lamports(0);
    acc.close()
}
