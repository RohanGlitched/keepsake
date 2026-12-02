//! 5 `refund` - crank for a cancelled pot: pays one contributor back their
//! share of the live vault and closes their Contribution. The last refund
//! closes the vault and the Gift.
//!
//! Data: none
//! Accounts: 0 gift (w), 1 contribution (w), 2 contributor wallet,
//!           3 contributor token account (w), 4 mint (w), 5 vault (w),
//!           6 rent payer (w), 7 token program, 8.. transfer-hook accounts
//!
//! payout = amount_in * live_vault / remaining_in (the last one takes all that is left).

use super::{check_dest, check_mint_and_program, check_vault, err, load_gift, release_and_close_vault};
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
    let [gift, contribution, contributor, dest, mint, vault, rent_payer, token_program] = fixed else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    let g = load_gift(program_id, gift)?;
    if g.status != STATUS_CANCELLED {
        return Err(err(KeepsakeError::NotCancelled));
    }
    if rent_payer.address().as_array() != &g.rent_payer {
        return Err(err(KeepsakeError::WrongRentPayer));
    }
    if !contribution.owned_by(program_id) || !contribution.is_writable() {
        return Err(err(KeepsakeError::InvalidContribution));
    }
    let amount_in = {
        let c = contribution.try_borrow()?;
        if c.len() != chip::LEN
            || c[chip::DISC] != CHIP_DISC
            || &c[chip::GIFT..chip::GIFT + 32] != gift.address().as_array()
            || &c[chip::CONTRIBUTOR..chip::CONTRIBUTOR + 32] != contributor.address().as_array()
            || c[chip::REFUNDED] != 0
        {
            return Err(err(KeepsakeError::InvalidContribution));
        }
        if &c[chip::RENT_PAYER..chip::RENT_PAYER + 32] != rent_payer.address().as_array() {
            return Err(err(KeepsakeError::WrongRentPayer));
        }
        rd_u64(&c, chip::AMOUNT_IN)
    };
    check_mint_and_program(&g, mint, token_program)?;
    let v = check_vault(vault, gift, mint, token_program)?;
    check_dest(dest, contributor.address().as_array(), mint, token_program, vault)?;

    let last = g.contributors <= 1;
    let payout = if last || g.total_in == 0 {
        v.amount
    } else {
        let p = (amount_in as u128)
            .checked_mul(v.amount as u128)
            .ok_or(err(KeepsakeError::MathOverflow))?
            / (g.total_in as u128);
        core::cmp::min(p, v.amount as u128) as u64
    };
    let decimals = token::mint_decimals(mint, payout > 0)?;

    let bump = [g.bump];
    let seeds = [Seed::from(GIFT_SEED), Seed::from(&g.claim_key), Seed::from(&bump)];
    let signer = [Signer::from(&seeds)];

    if last {
        release_and_close_vault(
            token_program, mint, vault, Some(&*dest), gift, rent_payer, extra, payout, v.withheld, decimals, &signer,
        )?;
        close_program_account(contribution, rent_payer)?;
        return close_program_account(gift, rent_payer);
    }

    if payout > 0 {
        token::transfer_checked(token_program, vault, mint, dest, gift, extra, payout, decimals, &signer)?;
    }
    {
        let mut d = gift.try_borrow_mut()?;
        wr_u64(&mut d, gift::TOTAL_IN, g.total_in.saturating_sub(amount_in));
        wr_u32(&mut d, gift::CONTRIBUTORS, g.contributors - 1);
    }
    close_program_account(contribution, rent_payer)
}
