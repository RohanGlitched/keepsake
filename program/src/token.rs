//! Token-program-agnostic helpers. SPL Token and Token-2022 share the base
//! account/mint layouts and the TransferChecked / CloseAccount layouts, so one
//! builder serves both; the program id always comes from the mint's owner.

use crate::error::KeepsakeError;
use pinocchio::{
    cpi::{invoke_signed, invoke_signed_with_bounds, Signer},
    error::ProgramError,
    instruction::{InstructionAccount, InstructionView},
    AccountView, Address, ProgramResult,
};

/// TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA
pub const TOKEN_PROGRAM_ID: Address = Address::new_from_array([
    6, 221, 246, 225, 215, 101, 161, 147, 217, 203, 225, 70, 206, 235, 121, 172, 28, 180, 133, 237, 95, 91, 55, 145,
    58, 140, 245, 133, 126, 255, 0, 169,
]);
/// TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb
pub const TOKEN_2022_PROGRAM_ID: Address = Address::new_from_array([
    6, 221, 246, 225, 238, 117, 143, 222, 24, 66, 93, 188, 228, 108, 205, 218, 182, 26, 252, 77, 131, 185, 13, 39,
    254, 189, 249, 40, 216, 161, 139, 252,
]);

pub const KIND_TOKEN: u8 = 0;
pub const KIND_TOKEN_2022: u8 = 1;

const MINT_BASE_LEN: usize = 82;
const ACCOUNT_BASE_LEN: usize = 165;
const ACCOUNT_TYPE_MINT: u8 = 1;
const ACCOUNT_TYPE_ACCOUNT: u8 = 2;

const EXT_TRANSFER_FEE_AMOUNT: u16 = 2;
const EXT_PAUSABLE: u16 = 26;

/// Most extra accounts a transfer hook may ask us to forward.
pub const MAX_HOOK_ACCOUNTS: usize = 12;
const MAX_TRANSFER_ACCOUNTS: usize = 4 + MAX_HOOK_ACCOUNTS;

/// Returns the token program kind for a mint/token account owner.
pub fn program_kind(owner: &Address) -> Result<u8, ProgramError> {
    if owner == &TOKEN_PROGRAM_ID {
        Ok(KIND_TOKEN)
    } else if owner == &TOKEN_2022_PROGRAM_ID {
        Ok(KIND_TOKEN_2022)
    } else {
        Err(KeepsakeError::InvalidTokenProgram.into())
    }
}

/// Reads decimals from an initialized mint; also rejects paused Token-2022 mints.
pub fn mint_decimals(mint: &AccountView, check_paused: bool) -> Result<u8, ProgramError> {
    let d = mint.try_borrow()?;
    if d.len() < MINT_BASE_LEN || d[45] != 1 {
        return Err(KeepsakeError::InvalidMint.into());
    }
    if d.len() > ACCOUNT_BASE_LEN && d[ACCOUNT_BASE_LEN] != ACCOUNT_TYPE_MINT {
        return Err(KeepsakeError::InvalidMint.into());
    }
    if check_paused {
        if let Some(v) = find_ext(&d, EXT_PAUSABLE) {
            // PausableConfig { authority: [u8; 32], paused: bool }
            if v.len() >= 33 && v[32] != 0 {
                return Err(KeepsakeError::MintPaused.into());
            }
        }
    }
    Ok(d[44])
}

/// Base fields of a token account.
pub struct TokenAccount {
    pub mint: [u8; 32],
    pub owner: [u8; 32],
    pub amount: u64,
    pub state: u8,
    pub withheld: u64,
}

pub fn read_token_account(acc: &AccountView, token_program: &Address) -> Result<TokenAccount, ProgramError> {
    if !acc.owned_by(token_program) {
        return Err(KeepsakeError::InvalidAccountOwner.into());
    }
    let d = acc.try_borrow()?;
    if d.len() < ACCOUNT_BASE_LEN {
        return Err(KeepsakeError::InvalidVault.into());
    }
    if d.len() > ACCOUNT_BASE_LEN && d[ACCOUNT_BASE_LEN] != ACCOUNT_TYPE_ACCOUNT {
        return Err(KeepsakeError::InvalidVault.into());
    }
    let mut mint = [0u8; 32];
    mint.copy_from_slice(&d[0..32]);
    let mut owner = [0u8; 32];
    owner.copy_from_slice(&d[32..64]);
    let mut a = [0u8; 8];
    a.copy_from_slice(&d[64..72]);
    let state = d[108];
    if state == 0 {
        return Err(KeepsakeError::InvalidVault.into());
    }
    let withheld = match find_ext(&d, EXT_TRANSFER_FEE_AMOUNT) {
        Some(v) if v.len() >= 8 => {
            let mut w = [0u8; 8];
            w.copy_from_slice(&v[0..8]);
            u64::from_le_bytes(w)
        }
        _ => 0,
    };
    Ok(TokenAccount { mint, owner, amount: u64::from_le_bytes(a), state, withheld })
}

/// Finds a Token-2022 TLV extension value in mint or account data.
fn find_ext(d: &[u8], ext: u16) -> Option<&[u8]> {
    if d.len() <= ACCOUNT_BASE_LEN + 1 {
        return None;
    }
    let mut i = ACCOUNT_BASE_LEN + 1;
    while i + 4 <= d.len() {
        let t = u16::from_le_bytes([d[i], d[i + 1]]);
        let l = u16::from_le_bytes([d[i + 2], d[i + 3]]) as usize;
        if t == 0 {
            return None;
        }
        let start = i + 4;
        let end = start.checked_add(l)?;
        if end > d.len() {
            return None;
        }
        if t == ext {
            return Some(&d[start..end]);
        }
        i = end;
    }
    None
}

/// `TransferChecked` on either token program. Any accounts in `extra` (a
/// transfer hook's program, its ExtraAccountMetaList and resolved accounts)
/// are forwarded in order, with their own writable flags.
#[allow(clippy::too_many_arguments)]
pub fn transfer_checked(
    token_program: &AccountView,
    source: &AccountView,
    mint: &AccountView,
    dest: &AccountView,
    authority: &AccountView,
    extra: &[AccountView],
    amount: u64,
    decimals: u8,
    signers: &[Signer],
) -> ProgramResult {
    if extra.len() > MAX_HOOK_ACCOUNTS {
        return Err(KeepsakeError::InvalidInstruction.into());
    }
    let mut data = [0u8; 10];
    data[0] = 12;
    data[1..9].copy_from_slice(&amount.to_le_bytes());
    data[9] = decimals;

    let n = 4 + extra.len();
    let filler = InstructionAccount::readonly(source.address());
    let mut metas: [InstructionAccount; MAX_TRANSFER_ACCOUNTS] =
        core::array::from_fn(|_| filler.clone());
    metas[0] = InstructionAccount::writable(source.address());
    metas[1] = InstructionAccount::readonly(mint.address());
    metas[2] = InstructionAccount::writable(dest.address());
    metas[3] = InstructionAccount::readonly_signer(authority.address());
    let mut views: [AccountView; MAX_TRANSFER_ACCOUNTS] = [*source; MAX_TRANSFER_ACCOUNTS];
    views[1] = *mint;
    views[2] = *dest;
    views[3] = *authority;
    for (k, a) in extra.iter().enumerate() {
        metas[4 + k] = InstructionAccount::new(a.address(), a.is_writable(), a.is_signer());
        views[4 + k] = *a;
    }
    let ix = InstructionView {
        program_id: token_program.address(),
        data: &data,
        accounts: &metas[..n],
    };
    invoke_signed_with_bounds::<MAX_TRANSFER_ACCOUNTS, AccountView>(&ix, &views[..n], signers)
}

/// `CloseAccount` (discriminator 9) on either token program.
pub fn close_account(
    token_program: &AccountView,
    account: &AccountView,
    dest: &AccountView,
    authority: &AccountView,
    signers: &[Signer],
) -> ProgramResult {
    let metas = [
        InstructionAccount::writable(account.address()),
        InstructionAccount::writable(dest.address()),
        InstructionAccount::readonly_signer(authority.address()),
    ];
    let ix = InstructionView { program_id: token_program.address(), data: &[9], accounts: &metas };
    invoke_signed(&ix, &[*account, *dest, *authority], signers)
}

/// Token-2022 `TransferFeeExtension::HarvestWithheldTokensToMint` (26, 4).
/// Permissionless; needed before a vault holding withheld fees can close.
pub fn harvest_to_mint(token_program: &AccountView, mint: &AccountView, vault: &AccountView) -> ProgramResult {
    let metas = [InstructionAccount::writable(mint.address()), InstructionAccount::writable(vault.address())];
    let ix = InstructionView { program_id: token_program.address(), data: &[26, 4], accounts: &metas };
    invoke_signed(&ix, &[*mint, *vault], &[])
}
