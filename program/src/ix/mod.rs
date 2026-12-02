pub mod accept;
pub mod cancel;
pub mod close_chip;
pub mod close_pot;
pub mod create;
pub mod deposit;
pub mod open;
pub mod refund;
pub mod sweep_empty;

use crate::{
    error::KeepsakeError,
    state::GiftView,
    token::{self, TokenAccount},
};
use pinocchio::{
    cpi::Signer,
    error::ProgramError,
    sysvars::{clock::Clock, Sysvar},
    AccountView, Address, ProgramResult,
};

#[inline(always)]
pub fn err(e: KeepsakeError) -> ProgramError {
    e.into()
}

pub fn now() -> Result<i64, ProgramError> {
    Ok(Clock::get()?.unix_timestamp)
}

/// Loads a live, writable Gift owned by this program.
pub fn load_gift(program_id: &Address, gift: &AccountView) -> Result<GiftView, ProgramError> {
    if !gift.owned_by(program_id) {
        return Err(err(KeepsakeError::InvalidGift));
    }
    if !gift.is_writable() {
        return Err(ProgramError::InvalidArgument);
    }
    let d = gift.try_borrow()?;
    GiftView::parse(&d)
}

/// Checks the token program matches the gift's mint and returns its kind.
pub fn check_mint_and_program(g: &GiftView, mint: &AccountView, token_program: &AccountView) -> Result<u8, ProgramError> {
    if mint.address().as_array() != &g.mint {
        return Err(err(KeepsakeError::InvalidMint));
    }
    let owner = mint.owner();
    if token_program.address() != &owner {
        return Err(err(KeepsakeError::InvalidTokenProgram));
    }
    token::program_kind(&owner)
}

/// The vault must be a token account of `mint` whose owner is the gift PDA.
pub fn check_vault(vault: &AccountView, gift: &AccountView, mint: &AccountView, token_program: &AccountView) -> Result<TokenAccount, ProgramError> {
    let v = token::read_token_account(vault, token_program.address())?;
    if &v.owner != gift.address().as_array() || &v.mint != mint.address().as_array() {
        return Err(err(KeepsakeError::InvalidVault));
    }
    if v.state == 2 {
        return Err(err(KeepsakeError::VaultFrozen));
    }
    Ok(v)
}

/// A destination token account of `mint` owned by `wallet`.
pub fn check_dest(dest: &AccountView, wallet: &[u8; 32], mint: &AccountView, token_program: &AccountView, vault: &AccountView) -> ProgramResult {
    if dest.address() == vault.address() {
        return Err(err(KeepsakeError::InvalidDestination));
    }
    let d = token::read_token_account(dest, token_program.address())?;
    if &d.owner != wallet || &d.mint != mint.address().as_array() {
        return Err(err(KeepsakeError::InvalidDestination));
    }
    Ok(())
}

/// Moves `amount` from the vault (if > 0), harvests any withheld transfer fees
/// to the mint, and closes the vault with its rent going to `rent_payer`.
#[allow(clippy::too_many_arguments)]
pub fn release_and_close_vault(
    token_program: &AccountView,
    mint: &AccountView,
    vault: &AccountView,
    dest: Option<&AccountView>,
    gift: &AccountView,
    rent_payer: &AccountView,
    extra: &[AccountView],
    amount: u64,
    withheld: u64,
    decimals: u8,
    signer: &[Signer],
) -> ProgramResult {
    if amount > 0 {
        let dest = dest.ok_or(err(KeepsakeError::InvalidDestination))?;
        token::transfer_checked(token_program, vault, mint, dest, gift, extra, amount, decimals, signer)?;
    }
    if withheld > 0 {
        token::harvest_to_mint(token_program, mint, vault)?;
    }
    token::close_account(token_program, vault, rent_payer, gift, signer)
}
