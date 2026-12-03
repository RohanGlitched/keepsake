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

/// Associated Token Account program id.
pub const ATA_PROGRAM_ID: Address = Address::new_from_array([
    140, 151, 37, 143, 78, 36, 137, 241, 187, 61, 16, 41, 20, 142, 13, 131, 11, 90, 19, 153, 218, 255, 16, 132, 4, 142,
    123, 216, 219, 233, 248, 89,
]);

/// The vault must be exactly the canonical ATA(gift, mint, token_program).
/// Any other token account owned by the Gift PDA is a decoy and is refused.
pub fn check_canonical_vault(vault: &AccountView, gift: &AccountView, mint: &AccountView, token_program: &Address) -> ProgramResult {
    let (ata, _) = Address::find_program_address(
        &[gift.address().as_ref(), token_program.as_ref(), mint.address().as_ref()],
        &ATA_PROGRAM_ID,
    );
    if vault.address() != &ata {
        return Err(err(KeepsakeError::InvalidVault));
    }
    Ok(())
}

/// The vault must be the canonical ATA of `mint` owned by the gift PDA.
pub fn check_vault(vault: &AccountView, gift: &AccountView, mint: &AccountView, token_program: &AccountView) -> Result<TokenAccount, ProgramError> {
    check_canonical_vault(vault, gift, mint, token_program.address())?;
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
