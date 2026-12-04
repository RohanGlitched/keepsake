//! LiteSVM suite for the Keepsake escrow (SPL Token + Token-2022, bundled
//! programs; real mainnet mint fixtures for SPYx, SPYon, PAXG, XAUt0, USDC).

mod common;
use common::*;
use solana_address::Address;
use solana_keypair::Keypair;
use solana_signer::Signer;
use spl_token_2022_interface::extension::{pausable, transfer_fee};

// Error codes (src/error.rs)
const WRONG_CLAIM_KEY: u32 = 6011;
const MISSING_SIGNER: u32 = 6009;
const NOT_SENDER: u32 = 6010;
const NOT_OPEN: u32 = 6012;
const ALREADY_ACCEPTED: u32 = 6013;
const SEALED: u32 = 6014;
const POT_CLOSED: u32 = 6015;
const NEGATIVE_DELTA: u32 = 6016;
const ZERO_DEPOSIT: u32 = 6017;
const WRONG_RECIPIENT: u32 = 6018;
const INVALID_DESTINATION: u32 = 6019;
const WRONG_RENT_PAYER: u32 = 6020;
const NOT_CANCELLED: u32 = 6021;
const VAULT_NOT_EMPTY: u32 = 6024;
const NOTHING_DEPOSITED: u32 = 6025;
const MINT_PAUSED: u32 = 6026;
const GIFT_STILL_LIVE: u32 = 6028;
const UNLOCK_TOO_FAR: u32 = 6008;
const INVALID_VAULT: u32 = 6005;

const GIFT_STATUS: usize = 4;
const GIFT_FLAGS: usize = 5;
const GIFT_TOTAL_IN: usize = 184;
const GIFT_CONTRIBUTORS: usize = 192;

fn u64_at(d: &[u8], o: usize) -> u64 {
    u64::from_le_bytes(d[o..o + 8].try_into().unwrap())
}
fn u32_at(d: &[u8], o: usize) -> u32 {
    u32::from_le_bytes(d[o..o + 4].try_into().unwrap())
}

/// Token-2022 mint shaped like xStocks: permanent delegate + pausable + scaled UI.
fn xstock_like(c: &mut Ctx, issuer: &Keypair) -> Address {
    let i = issuer.pubkey();
    create_mint(
        c,
        &TOKEN_2022_PROGRAM,
        8,
        &i,
        &[Ext::PermanentDelegate(i), Ext::Pausable(i), Ext::ScaledUi(i, 1.00747)],
    )
}

/// Token-2022 mint shaped like PAXG: permanent delegate + transfer fee.
fn paxg_like(c: &mut Ctx, issuer: &Keypair, bps: u16) -> Address {
    let i = issuer.pubkey();
    create_mint(
        c,
        &TOKEN_2022_PROGRAM,
        6,
        &i,
        &[Ext::PermanentDelegate(i), Ext::TransferFee { authority: i, bps, max: u64::MAX }],
    )
}

fn single_gift_round_trip(c: &mut Ctx, mint: &Address, tp: &Address, issuer: &Keypair, decimals: u8, amount: u64) {
    let sender = c.wallet();
    let recipient = c.wallet();
    let src = c.mint_to(mint, tp, issuer, &sender.pubkey(), amount, decimals);
    let relayer_before = c.lamports(&c.relayer.pubkey());
    let (claim, gift) = create_gift(c, &sender, mint, tp, KIND_SINGLE, 0);
    let ix = deposit(&c.program, &sender.pubkey(), &gift, mint, tp, &src, false, &sender.pubkey(), false, DepositMode::Exact(amount), &[]);
    c.ok(&[ix], &[&sender]);
    let vault = ata(&gift, mint, tp);
    assert_eq!(c.balance(&vault), amount);
    assert_eq!(u64_at(&c.gift_data(&gift), GIFT_TOTAL_IN), amount);

    let dest = c.ensure_ata(&recipient.pubkey(), mint, tp);
    let ix = open(&c.program, &claim.pubkey(), true, mint, tp, &recipient.pubkey(), &c.relayer.pubkey(), &[]);
    c.ok(&[ix], &[&claim]);
    assert_eq!(c.balance(&dest), amount);
    assert!(!c.exists(&gift), "gift closed");
    assert!(!c.exists(&vault), "vault closed");
    // Rent for gift + vault came back; relayer only spent fees and the recipient ATA.
    let spent = relayer_before - c.lamports(&c.relayer.pubkey());
    let recipient_ata_rent = c.lamports(&dest);
    assert!(spent <= recipient_ata_rent + 50_000, "relayer spent {spent}, ata rent {recipient_ata_rent}");
}

#[test]
fn spl_token_single_gift_open_by_claim_key() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = create_mint(&mut c, &TOKEN_PROGRAM, 6, &issuer.pubkey(), &[]);
    single_gift_round_trip(&mut c, &mint, &TOKEN_PROGRAM, &issuer, 6, 25_000_000);
}

#[test]
fn token_2022_xstock_like_single_gift() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = xstock_like(&mut c, &issuer);
    single_gift_round_trip(&mut c, &mint, &TOKEN_2022_PROGRAM, &issuer, 8, 3_391_000);
}

#[test]
fn token_2022_paxg_like_zero_fee_single_gift() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = paxg_like(&mut c, &issuer, 0);
    single_gift_round_trip(&mut c, &mint, &TOKEN_2022_PROGRAM, &issuer, 6, 6_917);
}

#[test]
fn delta_deposit_and_negative_delta() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = xstock_like(&mut c, &issuer);
    let tp = TOKEN_2022_PROGRAM;
    let sender = c.wallet();
    let src = c.mint_to(&mint, &tp, &issuer, &sender.pubkey(), 1_000, 8);
    let (_claim, gift) = create_gift(&mut c, &sender, &mint, &tp, KIND_SINGLE, 0);
    // Pretend a swap earlier in the tx brought the balance from 400 to 1,000.
    let ix = deposit(&c.program, &sender.pubkey(), &gift, &mint, &tp, &src, false, &sender.pubkey(), false, DepositMode::Delta(400), &[]);
    c.ok(&[ix], &[&sender]);
    assert_eq!(c.balance(&ata(&gift, &mint, &tp)), 600);
    assert_eq!(c.balance(&src), 400);
    // pre_balance above the live balance = negative delta.
    let ix = deposit(&c.program, &sender.pubkey(), &gift, &mint, &tp, &src, false, &sender.pubkey(), false, DepositMode::Delta(401), &[]);
    c.fails_with(&[ix], &[&sender], NEGATIVE_DELTA);
    // Zero delta.
    let ix = deposit(&c.program, &sender.pubkey(), &gift, &mint, &tp, &src, false, &sender.pubkey(), false, DepositMode::Delta(400), &[]);
    c.fails_with(&[ix], &[&sender], ZERO_DEPOSIT);
    // Exact zero.
    let ix = deposit(&c.program, &sender.pubkey(), &gift, &mint, &tp, &src, false, &sender.pubkey(), false, DepositMode::Exact(0), &[]);
    c.fails_with(&[ix], &[&sender], ZERO_DEPOSIT);
}

#[test]
fn single_gift_only_sender_deposits() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = create_mint(&mut c, &TOKEN_PROGRAM, 6, &issuer.pubkey(), &[]);
    let tp = TOKEN_PROGRAM;
    let sender = c.wallet();
    let other = c.wallet();
    let src = c.mint_to(&mint, &tp, &issuer, &other.pubkey(), 1_000, 6);
    let (_claim, gift) = create_gift(&mut c, &sender, &mint, &tp, KIND_SINGLE, 0);
    let ix = deposit(&c.program, &other.pubkey(), &gift, &mint, &tp, &src, false, &other.pubkey(), false, DepositMode::Exact(10), &[]);
    c.fails_with(&[ix], &[&other], NOT_SENDER);
}

#[test]
fn wrong_claim_key_and_missing_signature_rejected() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = create_mint(&mut c, &TOKEN_PROGRAM, 6, &issuer.pubkey(), &[]);
    let tp = TOKEN_PROGRAM;
    let sender = c.wallet();
    let thief = c.wallet();
    let src = c.mint_to(&mint, &tp, &issuer, &sender.pubkey(), 1_000, 6);
    let (claim, gift) = create_gift(&mut c, &sender, &mint, &tp, KIND_SINGLE, 0);
    let ix = deposit(&c.program, &sender.pubkey(), &gift, &mint, &tp, &src, false, &sender.pubkey(), false, DepositMode::Exact(1_000), &[]);
    c.ok(&[ix], &[&sender]);
    c.ensure_ata(&thief.pubkey(), &mint, &tp);

    // A different key signing as "claim" for this gift.
    let mut ix = open(&c.program, &claim.pubkey(), true, &mint, &tp, &thief.pubkey(), &c.relayer.pubkey(), &[]);
    ix.accounts[0].pubkey = thief.pubkey();
    c.fails_with(&[ix], &[&thief], WRONG_CLAIM_KEY);

    // The right claim key, but not signing.
    let ix = open(&c.program, &claim.pubkey(), false, &mint, &tp, &thief.pubkey(), &c.relayer.pubkey(), &[]);
    c.fails_with(&[ix], &[], MISSING_SIGNER);

    // Accept with the wrong key.
    let mut ix = accept(&c.program, &claim.pubkey(), &thief.pubkey());
    ix.accounts[0].pubkey = thief.pubkey();
    c.fails_with(&[ix], &[&thief], WRONG_CLAIM_KEY);

    // Rent payer must be the gift's.
    let ix = open(&c.program, &claim.pubkey(), true, &mint, &tp, &thief.pubkey(), &thief.pubkey(), &[]);
    c.fails_with(&[ix], &[&claim], WRONG_RENT_PAYER);

    // Destination must belong to the named recipient.
    let mut ix = open(&c.program, &claim.pubkey(), true, &mint, &tp, &sender.pubkey(), &c.relayer.pubkey(), &[]);
    ix.accounts[4].pubkey = ata(&thief.pubkey(), &mint, &tp);
    c.fails_with(&[ix], &[&claim], INVALID_DESTINATION);
    assert!(c.exists(&gift));
}

#[test]
fn sealed_gift_accept_then_open_after_unlock() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = xstock_like(&mut c, &issuer);
    let tp = TOKEN_2022_PROGRAM;
    let sender = c.wallet();
    let maya = c.wallet();
    let other = c.wallet();
    let src = c.mint_to(&mint, &tp, &issuer, &sender.pubkey(), 5_000, 8);
    let unlock = c.now() + 18 * 86_400;
    let (claim, gift) = create_gift(&mut c, &sender, &mint, &tp, KIND_SINGLE, unlock);
    let ix = deposit(&c.program, &sender.pubkey(), &gift, &mint, &tp, &src, false, &sender.pubkey(), false, DepositMode::Exact(5_000), &[]);
    c.ok(&[ix], &[&sender]);
    let dest = c.ensure_ata(&maya.pubkey(), &mint, &tp);
    c.ensure_ata(&other.pubkey(), &mint, &tp);

    // Before the date, even the claim key can't open it.
    let ix = open(&c.program, &claim.pubkey(), true, &mint, &tp, &maya.pubkey(), &c.relayer.pubkey(), &[]);
    c.fails_with(&[ix], &[&claim], SEALED);

    // Accept binds Maya.
    c.ok(&[accept(&c.program, &claim.pubkey(), &maya.pubkey())], &[&claim]);
    let d = c.gift_data(&gift);
    assert_eq!(d[GIFT_STATUS], 1);
    assert_eq!(&d[104..136], maya.pubkey().as_ref());
    // Second accept is refused.
    c.fails_with(&[accept(&c.program, &claim.pubkey(), &other.pubkey())], &[&claim], ALREADY_ACCEPTED);
    // Sender can no longer cancel.
    let ix = cancel(&c.program, &sender.pubkey(), &gift, &mint, &tp, &c.relayer.pubkey());
    c.ensure_ata(&sender.pubkey(), &mint, &tp);
    c.fails_with(&[ix], &[&sender], ALREADY_ACCEPTED);

    // Still sealed, even unsigned.
    let ix = open(&c.program, &claim.pubkey(), false, &mint, &tp, &maya.pubkey(), &c.relayer.pubkey(), &[]);
    c.fails_with(&[ix], &[], SEALED);

    c.set_time(unlock);
    // After accept, a leaked link can't redirect it to someone else.
    let ix = open(&c.program, &claim.pubkey(), true, &mint, &tp, &other.pubkey(), &c.relayer.pubkey(), &[]);
    c.fails_with(&[ix], &[&claim], WRONG_RECIPIENT);
    // Anyone (the keeper) can release it to Maya, no claim signature needed.
    let ix = open(&c.program, &claim.pubkey(), false, &mint, &tp, &maya.pubkey(), &c.relayer.pubkey(), &[]);
    c.ok(&[ix], &[]);
    assert_eq!(c.balance(&dest), 5_000);
    // A second open reverts: the gift is closed.
    let ix = open(&c.program, &claim.pubkey(), false, &mint, &tp, &maya.pubkey(), &c.relayer.pubkey(), &[]);
    let e = c.fails(&[ix], &[]);
    assert!(!e.is_empty());
}

#[test]
fn unlock_more_than_20_years_rejected() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = create_mint(&mut c, &TOKEN_PROGRAM, 6, &issuer.pubkey(), &[]);
    let sender = c.wallet();
    let claim = Keypair::new();
    let (gift, _) = gift_pda(&c.program, &claim.pubkey());
    let relayer = c.relayer.pubkey();
    let far = c.now() + 21 * 366 * 86_400;
    let ixs = vec![
        create_ata_idempotent(&relayer, &gift, &mint, &TOKEN_PROGRAM),
        create(&c.program, &relayer, &sender.pubkey(), &mint, &TOKEN_PROGRAM, &claim.pubkey(), KIND_SINGLE, 0, far, [0; 32]),
    ];
    c.fails_with(&ixs, &[&sender], UNLOCK_TOO_FAR);
}

#[test]
fn create_rejects_vault_not_owned_by_gift() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = create_mint(&mut c, &TOKEN_PROGRAM, 6, &issuer.pubkey(), &[]);
    let sender = c.wallet();
    let claim = Keypair::new();
    let relayer = c.relayer.pubkey();
    let wrong = c.ensure_ata(&sender.pubkey(), &mint, &TOKEN_PROGRAM);
    let mut ix = create(&c.program, &relayer, &sender.pubkey(), &mint, &TOKEN_PROGRAM, &claim.pubkey(), KIND_SINGLE, 0, 0, [0; 32]);
    ix.accounts[4].pubkey = wrong;
    c.fails_with(&[ix], &[&sender], INVALID_VAULT);
}

#[test]
fn create_survives_prefunded_gift_address() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = create_mint(&mut c, &TOKEN_PROGRAM, 6, &issuer.pubkey(), &[]);
    let sender = c.wallet();
    let claim = Keypair::new();
    let (gift, _) = gift_pda(&c.program, &claim.pubkey());
    // Grief attempt: someone sends lamports to the gift address first.
    c.svm.airdrop(&gift, 1_000_000).unwrap();
    let relayer = c.relayer.pubkey();
    let ixs = vec![
        create_ata_idempotent(&relayer, &gift, &mint, &TOKEN_PROGRAM),
        create(&c.program, &relayer, &sender.pubkey(), &mint, &TOKEN_PROGRAM, &claim.pubkey(), KIND_SINGLE, 0, 0, [0; 32]),
    ];
    c.ok(&ixs, &[&sender]);
    assert_eq!(c.gift_data(&gift).len(), 232);
}

#[test]
fn cancel_before_accept_returns_to_sender() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = paxg_like(&mut c, &issuer, 0);
    let tp = TOKEN_2022_PROGRAM;
    let sender = c.wallet();
    let src = c.mint_to(&mint, &tp, &issuer, &sender.pubkey(), 9_000, 6);
    let (claim, gift) = create_gift(&mut c, &sender, &mint, &tp, KIND_SINGLE, 0);
    let ix = deposit(&c.program, &sender.pubkey(), &gift, &mint, &tp, &src, false, &sender.pubkey(), false, DepositMode::Exact(9_000), &[]);
    c.ok(&[ix], &[&sender]);
    assert_eq!(c.balance(&src), 0);
    // Someone else can't cancel.
    let stranger = c.wallet();
    let mut ix = cancel(&c.program, &sender.pubkey(), &gift, &mint, &tp, &c.relayer.pubkey());
    ix.accounts[0].pubkey = stranger.pubkey();
    c.fails_with(&[ix], &[&stranger], NOT_SENDER);
    let ix = cancel(&c.program, &sender.pubkey(), &gift, &mint, &tp, &c.relayer.pubkey());
    c.ok(&[ix], &[&sender]);
    assert_eq!(c.balance(&src), 9_000);
    assert!(!c.exists(&gift));
    // The claim link is now dead.
    let r = c.wallet();
    c.ensure_ata(&r.pubkey(), &mint, &tp);
    let ix = open(&c.program, &claim.pubkey(), true, &mint, &tp, &r.pubkey(), &c.relayer.pubkey(), &[]);
    c.fails(&[ix], &[&claim]);
}

#[test]
fn pot_many_contributors_then_couple_opens() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = create_mint(&mut c, &TOKEN_PROGRAM, 6, &issuer.pubkey(), &[]); // XAUt0-like (plain SPL)
    let tp = TOKEN_PROGRAM;
    let organiser = c.wallet();
    let couple = c.wallet();
    let guests: Vec<Keypair> = (0..3).map(|_| c.wallet()).collect();
    let (claim, gift) = create_gift(&mut c, &organiser, &mint, &tp, KIND_POT, 0);
    let relayer = c.relayer.insecure_clone();
    let amounts = [10_000u64, 25_000, 50_000];
    for (g, a) in guests.iter().zip(amounts) {
        let src = c.mint_to(&mint, &tp, &issuer, &g.pubkey(), a * 2, 6);
        let ix = deposit(&c.program, &g.pubkey(), &gift, &mint, &tp, &src, true, &relayer.pubkey(), true, DepositMode::Exact(a), &[]);
        c.ok(&[ix], &[g, &relayer]);
    }
    // Guest 0 chips in again (Contribution updated, no new contributor).
    let src0 = ata(&guests[0].pubkey(), &mint, &tp);
    let ix = deposit(&c.program, &guests[0].pubkey(), &gift, &mint, &tp, &src0, true, &relayer.pubkey(), false, DepositMode::Exact(5_000), &[]);
    c.ok(&[ix], &[&guests[0]]);
    let d = c.gift_data(&gift);
    assert_eq!(u64_at(&d, GIFT_TOTAL_IN), 90_000);
    assert_eq!(u32_at(&d, GIFT_CONTRIBUTORS), 3);
    let (chip0, _) = chip_pda(&c.program, &gift, &guests[0].pubkey());
    let cd = c.svm.get_account(&chip0).unwrap().data;
    assert_eq!(cd.len(), 128);
    assert_eq!(u64_at(&cd, 104), 15_000);
    assert_eq!(u32_at(&cd, 120), 2);

    // A new Contribution must be paid for by the gift's rent payer.
    let late = c.wallet();
    let src = c.mint_to(&mint, &tp, &issuer, &late.pubkey(), 1_000, 6);
    let ix = deposit(&c.program, &late.pubkey(), &gift, &mint, &tp, &src, true, &late.pubkey(), true, DepositMode::Exact(1_000), &[]);
    c.fails_with(&[ix], &[&late], WRONG_RENT_PAYER);

    // Organiser closes the pot: no more chip-ins.
    c.ok(&[close_pot(&c.program, &organiser.pubkey(), &gift)], &[&organiser]);
    assert_eq!(c.gift_data(&gift)[GIFT_FLAGS] & 1, 1);
    let ix = deposit(&c.program, &guests[1].pubkey(), &gift, &mint, &tp, &ata(&guests[1].pubkey(), &mint, &tp), true, &relayer.pubkey(), false, DepositMode::Exact(1), &[]);
    c.fails_with(&[ix], &[&guests[1]], POT_CLOSED);

    // Contributions can't be closed while the pot is live.
    c.fails_with(&[close_chip(&c.program, &gift, &guests[0].pubkey(), &relayer.pubkey())], &[], GIFT_STILL_LIVE);
    // Refund only after cancel.
    c.fails_with(&[refund(&c.program, &gift, &guests[0].pubkey(), &mint, &tp, &relayer.pubkey())], &[], NOT_CANCELLED);

    let dest = c.ensure_ata(&couple.pubkey(), &mint, &tp);
    let ix = open(&c.program, &claim.pubkey(), true, &mint, &tp, &couple.pubkey(), &relayer.pubkey(), &[]);
    c.ok(&[ix], &[&claim]);
    assert_eq!(c.balance(&dest), 90_000);
    // Now the leftover Contributions close, rent back to the relayer.
    let before = c.lamports(&relayer.pubkey());
    for g in &guests {
        c.ok(&[close_chip(&c.program, &gift, &g.pubkey(), &relayer.pubkey())], &[]);
    }
    assert!(c.lamports(&relayer.pubkey()) > before);
}

#[test]
fn pot_cancel_refunds_pro_rata_after_partial_seizure() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = xstock_like(&mut c, &issuer);
    let tp = TOKEN_2022_PROGRAM;
    let organiser = c.wallet();
    let guests: Vec<Keypair> = (0..3).map(|_| c.wallet()).collect();
    let (_claim, gift) = create_gift(&mut c, &organiser, &mint, &tp, KIND_POT, 0);
    let relayer = c.relayer.insecure_clone();
    let amounts = [100_000u64, 300_000, 600_000];
    for (g, a) in guests.iter().zip(amounts) {
        let src = c.mint_to(&mint, &tp, &issuer, &g.pubkey(), a, 8);
        let ix = deposit(&c.program, &g.pubkey(), &gift, &mint, &tp, &src, true, &relayer.pubkey(), true, DepositMode::Exact(a), &[]);
        c.ok(&[ix], &[g, &relayer]);
    }
    // The issuer's permanent delegate burns 10% of the vault mid-escrow.
    let vault = ata(&gift, &mint, &tp);
    let burn = spl_token_2022_interface::instruction::burn_checked(&tp, &vault, &mint, &issuer.pubkey(), &[], 100_000, 8).unwrap();
    c.ok(&[burn], &[&issuer]);
    assert_eq!(c.balance(&vault), 900_000);

    // Cancel turns the pot into refund mode.
    c.ensure_ata(&organiser.pubkey(), &mint, &tp);
    c.ok(&[cancel(&c.program, &organiser.pubkey(), &gift, &mint, &tp, &relayer.pubkey())], &[&organiser]);
    assert_eq!(c.gift_data(&gift)[GIFT_STATUS], 3);
    // No more deposits once cancelled.
    let ix = deposit(&c.program, &guests[0].pubkey(), &gift, &mint, &tp, &ata(&guests[0].pubkey(), &mint, &tp), true, &relayer.pubkey(), false, DepositMode::Exact(1), &[]);
    c.fails_with(&[ix], &[&guests[0]], NOT_OPEN);

    // Refund the middle guest first: 300k/1M of 900k = 270k.
    c.ok(&[refund(&c.program, &gift, &guests[1].pubkey(), &mint, &tp, &relayer.pubkey())], &[]);
    assert_eq!(c.balance(&ata(&guests[1].pubkey(), &mint, &tp)), 270_000);
    // Double refund is impossible (Contribution closed).
    c.fails(&[refund(&c.program, &gift, &guests[1].pubkey(), &mint, &tp, &relayer.pubkey())], &[]);
    // 100k/700k of 630k = 90k.
    c.ok(&[refund(&c.program, &gift, &guests[0].pubkey(), &mint, &tp, &relayer.pubkey())], &[]);
    assert_eq!(c.balance(&ata(&guests[0].pubkey(), &mint, &tp)), 90_000);
    // Last one takes the rest (540k) and closes everything.
    c.ok(&[refund(&c.program, &gift, &guests[2].pubkey(), &mint, &tp, &relayer.pubkey())], &[]);
    assert_eq!(c.balance(&ata(&guests[2].pubkey(), &mint, &tp)), 540_000);
    assert!(!c.exists(&gift));
    assert!(!c.exists(&vault));
}

#[test]
fn delegate_drain_then_open_delivers_rest_and_sweep_closes_empty() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = xstock_like(&mut c, &issuer);
    let tp = TOKEN_2022_PROGRAM;
    let sender = c.wallet();
    let r = c.wallet();
    let src = c.mint_to(&mint, &tp, &issuer, &sender.pubkey(), 2_000, 8);

    // Partial seizure: open delivers what's left.
    let (claim, gift) = create_gift(&mut c, &sender, &mint, &tp, KIND_SINGLE, 0);
    let ix = deposit(&c.program, &sender.pubkey(), &gift, &mint, &tp, &src, false, &sender.pubkey(), false, DepositMode::Exact(1_000), &[]);
    c.ok(&[ix], &[&sender]);
    let vault = ata(&gift, &mint, &tp);
    let issuer_ata = c.ensure_ata(&issuer.pubkey(), &mint, &tp);
    let seize = spl_token_2022_interface::instruction::transfer_checked(&tp, &vault, &mint, &issuer_ata, &issuer.pubkey(), &[], 400, 8).unwrap();
    c.ok(&[seize], &[&issuer]);
    // Vault not empty, so sweep is refused.
    c.fails_with(&[sweep_empty(&c.program, &gift, &mint, &tp, &c.relayer.pubkey())], &[], VAULT_NOT_EMPTY);
    let dest = c.ensure_ata(&r.pubkey(), &mint, &tp);
    c.ok(&[open(&c.program, &claim.pubkey(), true, &mint, &tp, &r.pubkey(), &c.relayer.pubkey(), &[])], &[&claim]);
    assert_eq!(c.balance(&dest), 600);

    // Full seizure: sweep_empty closes the gift cleanly.
    let (_claim2, gift2) = create_gift(&mut c, &sender, &mint, &tp, KIND_SINGLE, 0);
    let ix = deposit(&c.program, &sender.pubkey(), &gift2, &mint, &tp, &src, false, &sender.pubkey(), false, DepositMode::Exact(1_000), &[]);
    c.ok(&[ix], &[&sender]);
    let vault2 = ata(&gift2, &mint, &tp);
    let burn = spl_token_2022_interface::instruction::burn_checked(&tp, &vault2, &mint, &issuer.pubkey(), &[], 1_000, 8).unwrap();
    c.ok(&[burn], &[&issuer]);
    c.ok(&[sweep_empty(&c.program, &gift2, &mint, &tp, &c.relayer.pubkey())], &[]);
    assert!(!c.exists(&gift2));
    assert!(!c.exists(&vault2));

    // A fresh, still-empty pot can't be swept by a stranger.
    let (_c3, pot) = create_gift(&mut c, &sender, &mint, &tp, KIND_POT, 0);
    c.fails_with(&[sweep_empty(&c.program, &pot, &mint, &tp, &c.relayer.pubkey())], &[], NOTHING_DEPOSITED);
    // ...but its organiser can cancel it (no contributors -> closes).
    c.ensure_ata(&sender.pubkey(), &mint, &tp);
    c.ok(&[cancel(&c.program, &sender.pubkey(), &pot, &mint, &tp, &c.relayer.pubkey())], &[&sender]);
    assert!(!c.exists(&pot));
}

#[test]
fn paused_mint_blocks_moves_then_resumes() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = xstock_like(&mut c, &issuer);
    let tp = TOKEN_2022_PROGRAM;
    let sender = c.wallet();
    let r = c.wallet();
    let src = c.mint_to(&mint, &tp, &issuer, &sender.pubkey(), 2_000, 8);
    let (claim, gift) = create_gift(&mut c, &sender, &mint, &tp, KIND_SINGLE, 0);
    let ix = deposit(&c.program, &sender.pubkey(), &gift, &mint, &tp, &src, false, &sender.pubkey(), false, DepositMode::Exact(1_000), &[]);
    c.ok(&[ix], &[&sender]);

    c.ok(&[pausable::instruction::pause(&tp, &mint, &issuer.pubkey(), &[]).unwrap()], &[&issuer]);
    let ix = deposit(&c.program, &sender.pubkey(), &gift, &mint, &tp, &src, false, &sender.pubkey(), false, DepositMode::Exact(500), &[]);
    c.fails_with(&[ix], &[&sender], MINT_PAUSED);
    let dest = c.ensure_ata(&r.pubkey(), &mint, &tp);
    let ix = open(&c.program, &claim.pubkey(), true, &mint, &tp, &r.pubkey(), &c.relayer.pubkey(), &[]);
    c.fails_with(&[ix.clone()], &[&claim], MINT_PAUSED);
    assert!(c.exists(&gift), "gift is safe while paused");

    c.ok(&[pausable::instruction::resume(&tp, &mint, &issuer.pubkey(), &[]).unwrap()], &[&issuer]);
    c.ok(&[ix], &[&claim]);
    assert_eq!(c.balance(&dest), 1_000);
}

#[test]
fn transfer_fee_raised_net_accounting_and_harvest_before_close() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = paxg_like(&mut c, &issuer, 0);
    let tp = TOKEN_2022_PROGRAM;
    // Issuer raises the fee to 100 bps (takes effect after 2 epochs).
    c.ok(&[transfer_fee::instruction::set_transfer_fee(&tp, &mint, &issuer.pubkey(), &[], 100, u64::MAX).unwrap()], &[&issuer]);
    let mut clock = c.svm.get_sysvar::<solana_clock::Clock>();
    clock.epoch += 2;
    c.svm.set_sysvar(&clock);

    let sender = c.wallet();
    let r = c.wallet();
    let src = c.mint_to(&mint, &tp, &issuer, &sender.pubkey(), 100_000, 6);
    let (claim, gift) = create_gift(&mut c, &sender, &mint, &tp, KIND_SINGLE, 0);
    let ix = deposit(&c.program, &sender.pubkey(), &gift, &mint, &tp, &src, false, &sender.pubkey(), false, DepositMode::Exact(100_000), &[]);
    c.ok(&[ix], &[&sender]);
    let vault = ata(&gift, &mint, &tp);
    // The vault holds 100k raw, 1k of it withheld as fee; the gift records the net 99k.
    let d = c.gift_data(&gift);
    assert_eq!(u64_at(&d, GIFT_TOTAL_IN), 99_000, "net of the 1% fee");
    assert_eq!(c.balance(&vault), 99_000);

    let dest = c.ensure_ata(&r.pubkey(), &mint, &tp);
    c.ok(&[open(&c.program, &claim.pubkey(), true, &mint, &tp, &r.pubkey(), &c.relayer.pubkey(), &[])], &[&claim]);
    assert_eq!(c.balance(&dest), 98_010, "recipient gets the vault less the outgoing fee");
    assert!(!c.exists(&vault), "vault closed after harvesting withheld fees");
    assert!(!c.exists(&gift));
}

#[test]
fn transfer_hook_accounts_are_passed_through() {
    let mut c = setup();
    let issuer = c.wallet();
    let tp = TOKEN_2022_PROGRAM;
    let i = issuer.pubkey();
    let mint = create_mint(&mut c, &tp, 6, &i, &[Ext::PermanentDelegate(i), Ext::TransferHook(i, HOOK_PROGRAM)]);
    let hooks = install_hook(&mut c, &mint);
    let sender = c.wallet();
    let r = c.wallet();
    let src = c.mint_to(&mint, &tp, &issuer, &sender.pubkey(), 10_000, 6);
    let (claim, gift) = create_gift(&mut c, &sender, &mint, &tp, KIND_SINGLE, 0);

    // Without the hook accounts Token-2022 refuses the transfer.
    let ix = deposit(&c.program, &sender.pubkey(), &gift, &mint, &tp, &src, false, &sender.pubkey(), false, DepositMode::Exact(1_000), &[]);
    c.fails(&[ix], &[&sender]);
    // The hook really runs: it rejects exactly 13 units.
    let ix = deposit(&c.program, &sender.pubkey(), &gift, &mint, &tp, &src, false, &sender.pubkey(), false, DepositMode::Exact(13), &hooks);
    c.fails_with(&[ix], &[&sender], 1313);
    // With the accounts passed through, deposit and open work.
    let ix = deposit(&c.program, &sender.pubkey(), &gift, &mint, &tp, &src, false, &sender.pubkey(), false, DepositMode::Exact(1_000), &hooks);
    c.ok(&[ix], &[&sender]);
    let dest = c.ensure_ata(&r.pubkey(), &mint, &tp);
    c.ok(&[open(&c.program, &claim.pubkey(), true, &mint, &tp, &r.pubkey(), &c.relayer.pubkey(), &hooks)], &[&claim]);
    assert_eq!(c.balance(&dest), 1_000);
}

// ---- Real mainnet mint fixtures (balances injected; mints untouched) ----

fn fixture_round_trip(name: &str, raw_amount: u64) {
    let mut c = setup();
    let (mint, acc) = load_fixture(&mut c, name);
    let tp = acc.owner;
    let sender = c.wallet();
    let r = c.wallet();
    let src = c.ensure_ata(&sender.pubkey(), &mint, &tp);
    set_token_amount(&mut c, &src, raw_amount);
    let (claim, gift) = create_gift(&mut c, &sender, &mint, &tp, KIND_SINGLE, 0);
    let ix = deposit(&c.program, &sender.pubkey(), &gift, &mint, &tp, &src, false, &sender.pubkey(), false, DepositMode::Delta(0), &[]);
    c.ok(&[ix], &[&sender]);
    let dest = c.ensure_ata(&r.pubkey(), &mint, &tp);
    let m = c.ok(&[open(&c.program, &claim.pubkey(), true, &mint, &tp, &r.pubkey(), &c.relayer.pubkey(), &[])], &[&claim]);
    assert_eq!(c.balance(&dest), raw_amount, "{name}");
    println!("{name}: open used {} CU, vault ATA {} bytes", m.compute_units_consumed, c.svm.get_account(&dest).unwrap().data.len());
}

#[test]
fn mainnet_fixture_spyx() {
    fixture_round_trip("spyx", 678_000); // ~ $5 of SPYx (8 decimals)
}

#[test]
fn mainnet_fixture_spyon() {
    fixture_round_trip("spyon", 6_750_000);
}

#[test]
fn mainnet_fixture_paxg() {
    fixture_round_trip("paxg", 1_383);
}

#[test]
fn mainnet_fixture_xaut0() {
    fixture_round_trip("xaut0", 1_385);
}

#[test]
fn mainnet_fixture_usdc() {
    fixture_round_trip("usdc", 5_000_000);
}

// ---- R2 regression: the vault must be the canonical ATA ----

/// A non-canonical token account owned by the gift PDA (the decoy).
fn decoy_vault(c: &mut Ctx, gift: &Address, mint: &Address) -> Address {
    let kp = Keypair::new();
    let relayer = c.relayer.pubkey();
    let lamports = c.svm.minimum_balance_for_rent_exemption(165);
    let ixs = vec![
        create_account_ix(&relayer, &kp.pubkey(), lamports, 165, &TOKEN_PROGRAM),
        spl_token_2022_interface::instruction::initialize_account3(&TOKEN_PROGRAM, &kp.pubkey(), mint, gift).unwrap(),
    ];
    c.ok(&ixs, &[&kp]);
    kp.pubkey()
}

fn swap_vault(ix: &mut solana_instruction::Instruction, real: &Address, decoy: &Address) {
    let mut n = 0;
    for a in ix.accounts.iter_mut() {
        if &a.pubkey == real {
            a.pubkey = *decoy;
            n += 1;
        }
    }
    assert_eq!(n, 1, "vault account not found exactly once");
}

#[test]
fn decoy_vault_refused_by_every_instruction() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = create_mint(&mut c, &TOKEN_PROGRAM, 6, &issuer.pubkey(), &[]);
    let tp = TOKEN_PROGRAM;
    let sender = c.wallet();
    let r = c.wallet();
    let src = c.mint_to(&mint, &tp, &issuer, &sender.pubkey(), 5_000, 6);
    let (claim, gift) = create_gift(&mut c, &sender, &mint, &tp, KIND_SINGLE, 0);
    let ix = deposit(&c.program, &sender.pubkey(), &gift, &mint, &tp, &src, false, &sender.pubkey(), false, DepositMode::Exact(5_000), &[]);
    c.ok(&[ix], &[&sender]);
    let real = ata(&gift, &mint, &tp);
    let decoy = decoy_vault(&mut c, &gift, &mint);
    let relayer = c.relayer.pubkey();

    // deposit into a decoy
    let mut ix = deposit(&c.program, &sender.pubkey(), &gift, &mint, &tp, &src, false, &sender.pubkey(), false, DepositMode::Exact(1), &[]);
    swap_vault(&mut ix, &real, &decoy);
    c.fails_with(&[ix], &[&sender], INVALID_VAULT);
    // sweep_empty with an empty decoy must not close the gift while the real vault is full
    let mut ix = sweep_empty(&c.program, &gift, &mint, &tp, &relayer);
    swap_vault(&mut ix, &real, &decoy);
    c.fails_with(&[ix], &[], INVALID_VAULT);
    // cancel with a decoy
    c.ensure_ata(&sender.pubkey(), &mint, &tp);
    let mut ix = cancel(&c.program, &sender.pubkey(), &gift, &mint, &tp, &relayer);
    swap_vault(&mut ix, &real, &decoy);
    c.fails_with(&[ix], &[&sender], INVALID_VAULT);
    // open with a decoy
    c.ensure_ata(&r.pubkey(), &mint, &tp);
    let mut ix = open(&c.program, &claim.pubkey(), true, &mint, &tp, &r.pubkey(), &relayer, &[]);
    swap_vault(&mut ix, &real, &decoy);
    c.fails_with(&[ix], &[&claim], INVALID_VAULT);

    // Nothing moved: the gift and its vault are intact, and the real open still works.
    assert!(c.exists(&gift));
    assert_eq!(c.balance(&real), 5_000);
    let dest = c.ensure_ata(&r.pubkey(), &mint, &tp);
    c.ok(&[open(&c.program, &claim.pubkey(), true, &mint, &tp, &r.pubkey(), &relayer, &[])], &[&claim]);
    assert_eq!(c.balance(&dest), 5_000);
}

#[test]
fn create_rejects_decoy_and_prefunded_vaults() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = create_mint(&mut c, &TOKEN_PROGRAM, 6, &issuer.pubkey(), &[]);
    let tp = TOKEN_PROGRAM;
    let sender = c.wallet();
    let relayer = c.relayer.pubkey();

    // decoy: gift-owned token account that is not the ATA
    let claim = Keypair::new();
    let (gift, _) = gift_pda(&c.program, &claim.pubkey());
    let decoy = decoy_vault(&mut c, &gift, &mint);
    let mut ix = create(&c.program, &relayer, &sender.pubkey(), &mint, &tp, &claim.pubkey(), KIND_SINGLE, 0, 0, [0; 32]);
    ix.accounts[4].pubkey = decoy;
    c.fails_with(&[ix], &[&sender], INVALID_VAULT);

    // pre-funded canonical vault: a new Gift must not adopt an existing balance
    let claim2 = Keypair::new();
    let (gift2, _) = gift_pda(&c.program, &claim2.pubkey());
    let vault2 = c.ensure_ata(&gift2, &mint, &tp);
    set_token_amount(&mut c, &vault2, 1_000);
    let ix = create(&c.program, &relayer, &sender.pubkey(), &mint, &tp, &claim2.pubkey(), KIND_SINGLE, 0, 0, [0; 32]);
    c.fails_with(&[ix], &[&sender], INVALID_VAULT);
}

#[test]
fn recreate_at_closed_claim_key_cannot_take_a_surviving_vault() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = create_mint(&mut c, &TOKEN_PROGRAM, 6, &issuer.pubkey(), &[]);
    let tp = TOKEN_PROGRAM;
    let sender = c.wallet();
    let attacker = c.wallet();
    let relayer = c.relayer.pubkey();
    let src = c.mint_to(&mint, &tp, &issuer, &sender.pubkey(), 7_000, 6);
    let (claim, gift) = create_gift(&mut c, &sender, &mint, &tp, KIND_SINGLE, 0);
    let ix = deposit(&c.program, &sender.pubkey(), &gift, &mint, &tp, &src, false, &sender.pubkey(), false, DepositMode::Exact(7_000), &[]);
    c.ok(&[ix], &[&sender]);
    let real = ata(&gift, &mint, &tp);
    let decoy = decoy_vault(&mut c, &gift, &mint);

    // Step 1 of the reported exploit: close the Gift using the decoy. Must fail now.
    let mut ix = sweep_empty(&c.program, &gift, &mint, &tp, &relayer);
    swap_vault(&mut ix, &real, &decoy);
    c.fails_with(&[ix], &[], INVALID_VAULT);
    assert!(c.exists(&gift));

    // Even if a Gift were closed with the vault left behind, create refuses to adopt it:
    // simulate by cancelling honestly, then funding the (closed) vault address and re-creating.
    c.ensure_ata(&sender.pubkey(), &mint, &tp);
    c.ok(&[cancel(&c.program, &sender.pubkey(), &gift, &mint, &tp, &relayer)], &[&sender]);
    assert!(!c.exists(&gift));
    let vault = c.ensure_ata(&gift, &mint, &tp);
    set_token_amount(&mut c, &vault, 7_000);
    let ix = create(&c.program, &relayer, &attacker.pubkey(), &mint, &tp, &claim.pubkey(), KIND_SINGLE, 0, 0, [0; 32]);
    c.fails_with(&[ix], &[&attacker], INVALID_VAULT);
}

const INVALID_PDA: u32 = 6031;

#[test]
fn create_rejects_non_canonical_gift_bump() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = create_mint(&mut c, &TOKEN_PROGRAM, 6, &issuer.pubkey(), &[]);
    let sender = c.wallet();
    // try claim keys until one has a lower valid bump (about half do)
    let (claim, nc_gift, nc_bump) = loop {
        let claim = Keypair::new();
        let (_, canonical) = gift_pda(&c.program, &claim.pubkey());
        if canonical == 0 { continue; }
        let mut found = None;
        for b in (0..canonical).rev() {
            if let Ok(a) = Address::create_program_address(&[b"gift", claim.pubkey().as_ref(), &[b]], &c.program) { found = Some((a, b)); break; }
        }
        if let Some((a, b)) = found { break (claim, a, b); }
    };
    let relayer = c.relayer.pubkey();
    let mut ix = create(&c.program, &relayer, &sender.pubkey(), &mint, &TOKEN_PROGRAM, &claim.pubkey(), KIND_SINGLE, 0, 0, [0; 32]);
    ix.accounts[2].pubkey = nc_gift;
    ix.accounts[4].pubkey = ata(&nc_gift, &mint, &TOKEN_PROGRAM);
    ix.data[3] = nc_bump;
    let ixs = vec![create_ata_idempotent(&relayer, &nc_gift, &mint, &TOKEN_PROGRAM), ix];
    c.fails_with(&ixs, &[&sender], INVALID_PDA);
    // and the canonical create for the same claim key still works
    let (gift, _) = gift_pda(&c.program, &claim.pubkey());
    let ok = vec![
        create_ata_idempotent(&relayer, &gift, &mint, &TOKEN_PROGRAM),
        create(&c.program, &relayer, &sender.pubkey(), &mint, &TOKEN_PROGRAM, &claim.pubkey(), KIND_SINGLE, 0, 0, [0; 32]),
    ];
    c.ok(&ok, &[&sender]);
}

#[test]
fn deposit_rejects_non_canonical_contribution_bump() {
    let mut c = setup();
    let issuer = c.wallet();
    let mint = create_mint(&mut c, &TOKEN_PROGRAM, 6, &issuer.pubkey(), &[]);
    let tp = TOKEN_PROGRAM;
    let organiser = c.wallet();
    let (_claim, gift) = create_gift(&mut c, &organiser, &mint, &tp, KIND_POT, 0);
    let relayer = c.relayer.insecure_clone();
    // a guest whose Contribution seeds have a lower valid bump
    let (guest, nc_chip, nc_bump) = loop {
        let g = c.wallet();
        let (_, canonical) = chip_pda(&c.program, &gift, &g.pubkey());
        let mut found = None;
        for b in (0..canonical).rev() {
            if let Ok(a) = Address::create_program_address(&[b"chip", gift.as_ref(), g.pubkey().as_ref(), &[b]], &c.program) { found = Some((a, b)); break; }
        }
        if let Some((a, b)) = found { break (g, a, b); }
    };
    let src = c.mint_to(&mint, &tp, &issuer, &guest.pubkey(), 5_000_000, 6);
    let mut ix = deposit(&c.program, &guest.pubkey(), &gift, &mint, &tp, &src, true, &relayer.pubkey(), true, DepositMode::Exact(1_000_000), &[]);
    ix.accounts[6].pubkey = nc_chip;
    ix.data[10] = nc_bump;
    c.fails_with(&[ix], &[&guest, &relayer], INVALID_PDA);
}
