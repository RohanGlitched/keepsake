//! Account layouts. Plain byte offsets (little endian), no padding surprises.

use crate::error::KeepsakeError;
use pinocchio::error::ProgramError;

pub const VERSION: u8 = 1;

pub const GIFT_DISC: u8 = 1;
pub const CHIP_DISC: u8 = 2;

pub const GIFT_SEED: &[u8] = b"gift";
pub const CHIP_SEED: &[u8] = b"chip";

pub const KIND_SINGLE: u8 = 0;
pub const KIND_POT: u8 = 1;

pub const STATUS_OPEN: u8 = 0;
pub const STATUS_ACCEPTED: u8 = 1;
pub const STATUS_OPENED: u8 = 2;
pub const STATUS_CANCELLED: u8 = 3;
pub const STATUS_EMPTIED: u8 = 4;

pub const FLAG_POT_CLOSED: u8 = 1 << 0;
pub const FLAG_PASSPHRASE: u8 = 1 << 1;
/// Flags a creator may set at `create`.
pub const CREATE_FLAGS_MASK: u8 = FLAG_PASSPHRASE;

/// Max seal length: 20 years.
pub const MAX_SEAL_SECS: i64 = 20 * 366 * 24 * 60 * 60;

/// Gift account (232 bytes), PDA `["gift", claim_key]`.
pub mod gift {
    pub const LEN: usize = 232;
    pub const DISC: usize = 0;
    pub const VERSION: usize = 1;
    pub const BUMP: usize = 2;
    pub const KIND: usize = 3;
    pub const STATUS: usize = 4;
    pub const FLAGS: usize = 5;
    pub const TOKEN_PROGRAM_KIND: usize = 6;
    // 7: padding
    pub const CLAIM_KEY: usize = 8;
    pub const SENDER: usize = 40;
    pub const MINT: usize = 72;
    pub const RECIPIENT: usize = 104;
    pub const RENT_PAYER: usize = 136;
    pub const UNLOCK_TS: usize = 168;
    pub const CREATED_TS: usize = 176;
    /// Sum of vault balance deltas from deposits. After a pot is cancelled it
    /// counts down as refunds are paid (it is the "remaining_in" of the spec).
    pub const TOTAL_IN: usize = 184;
    /// Number of Contribution accounts (pots). Counts down during refunds.
    pub const CONTRIBUTORS: usize = 192;
    // 196..200: padding
    pub const RECEIPT_HASH: usize = 200;
}

/// Contribution account (128 bytes), PDA `["chip", gift, contributor]`.
pub mod chip {
    pub const LEN: usize = 128;
    pub const DISC: usize = 0;
    pub const BUMP: usize = 1;
    pub const REFUNDED: usize = 2;
    // 3..8: padding
    pub const GIFT: usize = 8;
    pub const CONTRIBUTOR: usize = 40;
    pub const RENT_PAYER: usize = 72;
    pub const AMOUNT_IN: usize = 104;
    pub const FIRST_TS: usize = 112;
    pub const CHIPS: usize = 120;
    // 124..128: padding
}

#[inline(always)]
pub fn rd_u64(d: &[u8], o: usize) -> u64 {
    let mut b = [0u8; 8];
    b.copy_from_slice(&d[o..o + 8]);
    u64::from_le_bytes(b)
}

#[inline(always)]
pub fn rd_i64(d: &[u8], o: usize) -> i64 {
    rd_u64(d, o) as i64
}

#[inline(always)]
pub fn rd_u32(d: &[u8], o: usize) -> u32 {
    let mut b = [0u8; 4];
    b.copy_from_slice(&d[o..o + 4]);
    u32::from_le_bytes(b)
}

#[inline(always)]
pub fn wr_u64(d: &mut [u8], o: usize, v: u64) {
    d[o..o + 8].copy_from_slice(&v.to_le_bytes());
}

#[inline(always)]
pub fn wr_u32(d: &mut [u8], o: usize, v: u32) {
    d[o..o + 4].copy_from_slice(&v.to_le_bytes());
}

#[inline(always)]
pub fn rd_key(d: &[u8], o: usize) -> [u8; 32] {
    let mut k = [0u8; 32];
    k.copy_from_slice(&d[o..o + 32]);
    k
}

#[inline(always)]
pub fn wr_key(d: &mut [u8], o: usize, k: &[u8; 32]) {
    d[o..o + 32].copy_from_slice(k);
}

/// A snapshot of the Gift fields every instruction needs.
#[derive(Clone, Copy)]
pub struct GiftView {
    pub bump: u8,
    pub kind: u8,
    pub status: u8,
    pub flags: u8,
    pub claim_key: [u8; 32],
    pub sender: [u8; 32],
    pub mint: [u8; 32],
    pub recipient: [u8; 32],
    pub rent_payer: [u8; 32],
    pub unlock_ts: i64,
    pub total_in: u64,
    pub contributors: u32,
}

impl GiftView {
    pub fn parse(d: &[u8]) -> Result<Self, ProgramError> {
        if d.len() != gift::LEN || d[gift::DISC] != GIFT_DISC {
            return Err(KeepsakeError::InvalidGift.into());
        }
        Ok(Self {
            bump: d[gift::BUMP],
            kind: d[gift::KIND],
            status: d[gift::STATUS],
            flags: d[gift::FLAGS],
            claim_key: rd_key(d, gift::CLAIM_KEY),
            sender: rd_key(d, gift::SENDER),
            mint: rd_key(d, gift::MINT),
            recipient: rd_key(d, gift::RECIPIENT),
            rent_payer: rd_key(d, gift::RENT_PAYER),
            unlock_ts: rd_i64(d, gift::UNLOCK_TS),
            total_in: rd_u64(d, gift::TOTAL_IN),
            contributors: rd_u32(d, gift::CONTRIBUTORS),
        })
    }
}
