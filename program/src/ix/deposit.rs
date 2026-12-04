//! 1 `deposit` - put tokens into a gift's vault.
//!
//! Data: mode u8 (0 = Exact(amount), 1 = Delta(pre_balance)), value u64, chip_bump u8
//! Accounts: 0 contributor (signer), 1 gift (w), 2 mint, 3 source token account (w),
//!           4 vault (w), 5 token program, 6 contribution (w; pots only, any account for
//!           single gifts), 7 payer (signer, w; pots: must be the gift's rent payer when the
//!           Contribution is created), 8 system program, 9.. transfer-hook accounts
//!
//! Delta mode sends `source.amount - pre_balance`, so a swap earlier in the same
//! transaction feeds the deposit exactly. The gift records what the vault
//! actually received (net of any transfer fee).

use super::{check_mint_and_program, check_vault, err, load_gift, now};
use crate::{
    error::KeepsakeError,
    state::*,
    system::create_pda_account,
    token,
};
use pinocchio::{
    cpi::{Seed, Signer},
    error::ProgramError,
    AccountView, Address, ProgramResult,
};

pub fn process(program_id: &Address, accounts: &mut [AccountView], data: &[u8]) -> ProgramResult {
    if accounts.len() < 9 {
        return Err(ProgramError::NotEnoughAccountKeys);
    }
    let (fixed, extra) = accounts.split_at_mut(9);
    let [contributor, gift, mint, source, vault, token_program, contribution, payer, system] = fixed else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    if data.len() != 10 {
        return Err(err(KeepsakeError::InvalidInstruction));
    }
    let mode = data[0];
    let value = rd_u64(data, 1);
    let chip_bump = data[9];

    if !contributor.is_signer() {
        return Err(err(KeepsakeError::MissingSigner));
    }
    let g = load_gift(program_id, gift)?;
    if g.status != STATUS_OPEN && g.status != STATUS_ACCEPTED {
        return Err(err(KeepsakeError::NotOpen));
    }
    if g.flags & FLAG_POT_CLOSED != 0 {
        return Err(err(KeepsakeError::PotClosed));
    }
    if g.kind == KIND_SINGLE && contributor.address().as_array() != &g.sender {
        return Err(err(KeepsakeError::NotSender));
    }
    check_mint_and_program(&g, mint, token_program)?;
    let decimals = token::mint_decimals(mint, true)?;
    let pre_vault = check_vault(vault, gift, mint, token_program)?.amount;
    if source.address() == vault.address() {
        return Err(err(KeepsakeError::InvalidDestination));
    }

    let amount = match mode {
        0 => value,
        1 => {
            let src = token::read_token_account(source, token_program.address())?;
            if src.amount < value {
                return Err(err(KeepsakeError::NegativeDelta));
            }
            src.amount - value
        }
        _ => return Err(err(KeepsakeError::InvalidInstruction)),
    };
    if amount == 0 {
        return Err(err(KeepsakeError::ZeroDeposit));
    }

    token::transfer_checked(token_program, source, mint, vault, contributor, extra, amount, decimals, &[])?;

    let post_vault = token::read_token_account(vault, token_program.address())?.amount;
    let received = post_vault
        .checked_sub(pre_vault)
        .ok_or(err(KeepsakeError::MathOverflow))?;
    if received == 0 {
        return Err(err(KeepsakeError::ZeroDeposit));
    }

    let mut new_contributor = false;
    if g.kind == KIND_POT {
        let ts = now()?;
        let bump_arr = [chip_bump];
        // Canonical bump only: one guest, one Contribution account per gift.
        let (expected, canonical) = Address::find_program_address(
            &[CHIP_SEED, gift.address().as_array(), contributor.address().as_array()],
            program_id,
        );
        if contribution.address() != &expected || chip_bump != canonical {
            return Err(err(KeepsakeError::InvalidPda));
        }
        if contribution.data_len() == 0 {
            if !payer.is_signer() {
                return Err(err(KeepsakeError::MissingSigner));
            }
            if payer.address().as_array() != &g.rent_payer {
                return Err(err(KeepsakeError::WrongRentPayer));
            }
            let seeds = [
                Seed::from(CHIP_SEED),
                Seed::from(gift.address().as_array()),
                Seed::from(contributor.address().as_array()),
                Seed::from(&bump_arr),
            ];
            let signer = [Signer::from(&seeds)];
            create_pda_account(system, payer, contribution, chip::LEN, program_id, &signer)?;
            let mut c = contribution.try_borrow_mut()?;
            c[chip::DISC] = CHIP_DISC;
            c[chip::BUMP] = chip_bump;
            wr_key(&mut c, chip::GIFT, gift.address().as_array());
            wr_key(&mut c, chip::CONTRIBUTOR, contributor.address().as_array());
            wr_key(&mut c, chip::RENT_PAYER, &g.rent_payer);
            wr_u64(&mut c, chip::AMOUNT_IN, received);
            wr_u64(&mut c, chip::FIRST_TS, ts as u64);
            wr_u32(&mut c, chip::CHIPS, 1);
            new_contributor = true;
        } else {
            if !contribution.owned_by(program_id) {
                return Err(err(KeepsakeError::InvalidContribution));
            }
            let mut c = contribution.try_borrow_mut()?;
            if c.len() != chip::LEN || c[chip::DISC] != CHIP_DISC {
                return Err(err(KeepsakeError::InvalidContribution));
            }
            let a = rd_u64(&c, chip::AMOUNT_IN)
                .checked_add(received)
                .ok_or(err(KeepsakeError::MathOverflow))?;
            wr_u64(&mut c, chip::AMOUNT_IN, a);
            let n = rd_u32(&c, chip::CHIPS).saturating_add(1);
            wr_u32(&mut c, chip::CHIPS, n);
        }
    }

    let mut d = gift.try_borrow_mut()?;
    let total = g.total_in.checked_add(received).ok_or(err(KeepsakeError::MathOverflow))?;
    wr_u64(&mut d, gift::TOTAL_IN, total);
    if new_contributor {
        wr_u32(&mut d, gift::CONTRIBUTORS, g.contributors.saturating_add(1));
    }
    Ok(())
}
