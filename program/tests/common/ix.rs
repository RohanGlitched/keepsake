//! Instruction builders for the Keepsake program (shared by the tests and the
//! devnet client). Account order here is the program's contract.
#![allow(dead_code, clippy::too_many_arguments)]

use solana_address::Address;
use solana_instruction::{AccountMeta, Instruction};

pub const TOKEN_PROGRAM: Address = Address::from_str_const("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
pub const TOKEN_2022_PROGRAM: Address = Address::from_str_const("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
pub const ATA_PROGRAM: Address = Address::from_str_const("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
pub const SYSTEM_PROGRAM: Address = Address::from_str_const("11111111111111111111111111111111");

pub const KIND_SINGLE: u8 = 0;
pub const KIND_POT: u8 = 1;

pub fn gift_pda(program: &Address, claim: &Address) -> (Address, u8) {
    Address::find_program_address(&[b"gift", claim.as_ref()], program)
}

pub fn chip_pda(program: &Address, gift: &Address, contributor: &Address) -> (Address, u8) {
    Address::find_program_address(&[b"chip", gift.as_ref(), contributor.as_ref()], program)
}

pub fn ata(owner: &Address, mint: &Address, token_program: &Address) -> Address {
    Address::find_program_address(&[owner.as_ref(), token_program.as_ref(), mint.as_ref()], &ATA_PROGRAM).0
}

/// Associated Token Account `CreateIdempotent`.
pub fn create_ata_idempotent(funder: &Address, owner: &Address, mint: &Address, token_program: &Address) -> Instruction {
    Instruction {
        program_id: ATA_PROGRAM,
        accounts: vec![
            AccountMeta::new(*funder, true),
            AccountMeta::new(ata(owner, mint, token_program), false),
            AccountMeta::new_readonly(*owner, false),
            AccountMeta::new_readonly(*mint, false),
            AccountMeta::new_readonly(SYSTEM_PROGRAM, false),
            AccountMeta::new_readonly(*token_program, false),
        ],
        data: vec![1],
    }
}

/// 0 create
pub fn create(
    program: &Address,
    payer: &Address,
    sender: &Address,
    mint: &Address,
    token_program: &Address,
    claim: &Address,
    kind: u8,
    flags: u8,
    unlock_ts: i64,
    receipt_hash: [u8; 32],
) -> Instruction {
    let (gift, bump) = gift_pda(program, claim);
    let mut data = vec![0u8, kind, flags, bump];
    data.extend_from_slice(claim.as_ref());
    data.extend_from_slice(&unlock_ts.to_le_bytes());
    data.extend_from_slice(&receipt_hash);
    Instruction {
        program_id: *program,
        accounts: vec![
            AccountMeta::new(*payer, true),
            AccountMeta::new_readonly(*sender, true),
            AccountMeta::new(gift, false),
            AccountMeta::new_readonly(*mint, false),
            AccountMeta::new_readonly(ata(&gift, mint, token_program), false),
            AccountMeta::new_readonly(SYSTEM_PROGRAM, false),
        ],
        data,
    }
}

pub enum DepositMode {
    Exact(u64),
    Delta(u64),
}

/// 1 deposit. `payer` is the gift's rent payer for pots (signs only when a
/// new Contribution is created); for single gifts pass the contributor.
pub fn deposit(
    program: &Address,
    contributor: &Address,
    gift: &Address,
    mint: &Address,
    token_program: &Address,
    source: &Address,
    is_pot: bool,
    payer: &Address,
    payer_signs: bool,
    mode: DepositMode,
    hook_accounts: &[AccountMeta],
) -> Instruction {
    let (chip, chip_bump) = chip_pda(program, gift, contributor);
    let (m, v) = match mode {
        DepositMode::Exact(a) => (0u8, a),
        DepositMode::Delta(p) => (1u8, p),
    };
    let mut data = vec![1u8, m];
    data.extend_from_slice(&v.to_le_bytes());
    data.push(if is_pot { chip_bump } else { 0 });
    let mut accounts = vec![
        AccountMeta::new_readonly(*contributor, true),
        AccountMeta::new(*gift, false),
        AccountMeta::new_readonly(*mint, false),
        AccountMeta::new(*source, false),
        AccountMeta::new(ata(gift, mint, token_program), false),
        AccountMeta::new_readonly(*token_program, false),
        if is_pot { AccountMeta::new(chip, false) } else { AccountMeta::new_readonly(*program, false) },
        if payer_signs { AccountMeta::new(*payer, true) } else { AccountMeta::new_readonly(*payer, false) },
        AccountMeta::new_readonly(SYSTEM_PROGRAM, false),
    ];
    accounts.extend_from_slice(hook_accounts);
    Instruction { program_id: *program, accounts, data }
}

/// 2 accept
pub fn accept(program: &Address, claim: &Address, recipient: &Address) -> Instruction {
    let (gift, _) = gift_pda(program, claim);
    let mut data = vec![2u8];
    data.extend_from_slice(recipient.as_ref());
    Instruction {
        program_id: *program,
        accounts: vec![AccountMeta::new_readonly(*claim, true), AccountMeta::new(gift, false)],
        data,
    }
}

/// 3 open. `claim_signs` = true while the gift is not accepted.
pub fn open(
    program: &Address,
    claim: &Address,
    claim_signs: bool,
    mint: &Address,
    token_program: &Address,
    recipient: &Address,
    rent_payer: &Address,
    hook_accounts: &[AccountMeta],
) -> Instruction {
    let (gift, _) = gift_pda(program, claim);
    let mut accounts = vec![
        AccountMeta::new_readonly(*claim, claim_signs),
        AccountMeta::new(gift, false),
        AccountMeta::new(*mint, false),
        AccountMeta::new(ata(&gift, mint, token_program), false),
        AccountMeta::new(ata(recipient, mint, token_program), false),
        AccountMeta::new_readonly(*recipient, false),
        AccountMeta::new(*rent_payer, false),
        AccountMeta::new_readonly(*token_program, false),
    ];
    accounts.extend_from_slice(hook_accounts);
    Instruction { program_id: *program, accounts, data: vec![3] }
}

/// 4 cancel
pub fn cancel(
    program: &Address,
    sender: &Address,
    gift: &Address,
    mint: &Address,
    token_program: &Address,
    rent_payer: &Address,
) -> Instruction {
    Instruction {
        program_id: *program,
        accounts: vec![
            AccountMeta::new_readonly(*sender, true),
            AccountMeta::new(*gift, false),
            AccountMeta::new(*mint, false),
            AccountMeta::new(ata(gift, mint, token_program), false),
            AccountMeta::new(ata(sender, mint, token_program), false),
            AccountMeta::new(*rent_payer, false),
            AccountMeta::new_readonly(*token_program, false),
        ],
        data: vec![4],
    }
}

/// 5 refund
pub fn refund(
    program: &Address,
    gift: &Address,
    contributor: &Address,
    mint: &Address,
    token_program: &Address,
    rent_payer: &Address,
) -> Instruction {
    let (chip, _) = chip_pda(program, gift, contributor);
    Instruction {
        program_id: *program,
        accounts: vec![
            AccountMeta::new(*gift, false),
            AccountMeta::new(chip, false),
            AccountMeta::new_readonly(*contributor, false),
            AccountMeta::new(ata(contributor, mint, token_program), false),
            AccountMeta::new(*mint, false),
            AccountMeta::new(ata(gift, mint, token_program), false),
            AccountMeta::new(*rent_payer, false),
            AccountMeta::new_readonly(*token_program, false),
        ],
        data: vec![5],
    }
}

/// 6 close_pot
pub fn close_pot(program: &Address, sender: &Address, gift: &Address) -> Instruction {
    Instruction {
        program_id: *program,
        accounts: vec![AccountMeta::new_readonly(*sender, true), AccountMeta::new(*gift, false)],
        data: vec![6],
    }
}

/// 7 sweep_empty
pub fn sweep_empty(program: &Address, gift: &Address, mint: &Address, token_program: &Address, rent_payer: &Address) -> Instruction {
    Instruction {
        program_id: *program,
        accounts: vec![
            AccountMeta::new(*gift, false),
            AccountMeta::new(*mint, false),
            AccountMeta::new(ata(gift, mint, token_program), false),
            AccountMeta::new(*rent_payer, false),
            AccountMeta::new_readonly(*token_program, false),
        ],
        data: vec![7],
    }
}

/// 8 close_chip
pub fn close_chip(program: &Address, gift: &Address, contributor: &Address, rent_payer: &Address) -> Instruction {
    let (chip, _) = chip_pda(program, gift, contributor);
    Instruction {
        program_id: *program,
        accounts: vec![
            AccountMeta::new(chip, false),
            AccountMeta::new_readonly(*gift, false),
            AccountMeta::new(*rent_payer, false),
        ],
        data: vec![8],
    }
}
