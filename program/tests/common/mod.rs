#![allow(dead_code)]
pub mod ix;

use base64::Engine;
use litesvm::{
    types::{FailedTransactionMetadata, TransactionMetadata},
    LiteSVM,
};
use solana_account::Account;
use solana_address::Address;
use solana_clock::Clock;
use solana_instruction::{AccountMeta, Instruction};
use solana_keypair::Keypair;
use solana_signer::Signer;
use solana_transaction::Transaction;
use spl_token_2022_interface::{
    extension::{pausable, scaled_ui_amount, transfer_fee, transfer_hook, ExtensionType},
    instruction as tix,
    state::Mint,
};

pub use ix::*;

pub type TxResult = Result<TransactionMetadata, FailedTransactionMetadata>;

pub struct Ctx {
    pub svm: LiteSVM,
    pub program: Address,
    /// Relayer: fee payer and rent payer.
    pub relayer: Keypair,
}

pub fn setup() -> Ctx {
    let mut svm = LiteSVM::new();
    let program = Address::from_str_const("75wErpdomHByXV8fG659YZT9V1q55eJiqH1DtR4oVmTV");
    let so = concat!(env!("CARGO_MANIFEST_DIR"), "/target/deploy/keepsake.so");
    svm.add_program_from_file(program, so).expect("build the program first: cargo build-sbf");
    let relayer = Keypair::new();
    svm.airdrop(&relayer.pubkey(), 100_000_000_000).unwrap();
    let mut c = Ctx { svm, program, relayer };
    c.set_time(1_765_000_000);
    c
}

impl Ctx {
    pub fn wallet(&mut self) -> Keypair {
        let k = Keypair::new();
        self.svm.airdrop(&k.pubkey(), 10_000_000_000).unwrap();
        k
    }

    pub fn now(&self) -> i64 {
        self.svm.get_sysvar::<Clock>().unix_timestamp
    }

    pub fn set_time(&mut self, ts: i64) {
        let mut c = self.svm.get_sysvar::<Clock>();
        c.unix_timestamp = ts;
        self.svm.set_sysvar(&c);
    }

    /// Sends with the relayer as fee payer.
    pub fn send(&mut self, ixs: &[Instruction], signers: &[&Keypair]) -> TxResult {
        self.svm.expire_blockhash();
        let mut all: Vec<&Keypair> = vec![&self.relayer];
        for s in signers {
            if s.pubkey() != self.relayer.pubkey() {
                all.push(s);
            }
        }
        let tx = Transaction::new_signed_with_payer(ixs, Some(&self.relayer.pubkey()), &all, self.svm.latest_blockhash());
        self.svm.send_transaction(tx)
    }

    pub fn ok(&mut self, ixs: &[Instruction], signers: &[&Keypair]) -> TransactionMetadata {
        match self.send(ixs, signers) {
            Ok(m) => m,
            Err(e) => panic!("tx failed: {:?}\n{}", e.err, e.meta.logs.join("\n")),
        }
    }

    pub fn fails_with(&mut self, ixs: &[Instruction], signers: &[&Keypair], code: u32) {
        match self.send(ixs, signers) {
            Ok(m) => panic!("expected Custom({code}), tx succeeded\n{}", m.logs.join("\n")),
            Err(e) => {
                let s = format!("{:?}", e.err);
                assert!(s.contains(&format!("Custom({code})")), "expected Custom({code}), got {s}\n{}", e.meta.logs.join("\n"));
            }
        }
    }

    pub fn fails(&mut self, ixs: &[Instruction], signers: &[&Keypair]) -> String {
        match self.send(ixs, signers) {
            Ok(m) => panic!("expected failure, tx succeeded\n{}", m.logs.join("\n")),
            Err(e) => format!("{:?}", e.err),
        }
    }

    pub fn exists(&self, a: &Address) -> bool {
        self.svm.get_account(a).map(|x| x.lamports > 0).unwrap_or(false)
    }

    pub fn lamports(&self, a: &Address) -> u64 {
        self.svm.get_account(a).map(|x| x.lamports).unwrap_or(0)
    }

    pub fn balance(&self, token_account: &Address) -> u64 {
        let a = self.svm.get_account(token_account).expect("token account");
        u64::from_le_bytes(a.data[64..72].try_into().unwrap())
    }

    pub fn gift_data(&self, gift: &Address) -> Vec<u8> {
        self.svm.get_account(gift).expect("gift").data
    }

    pub fn ensure_ata(&mut self, owner: &Address, mint: &Address, tp: &Address) -> Address {
        let ix = create_ata_idempotent(&self.relayer.pubkey(), owner, mint, tp);
        self.ok(&[ix], &[]);
        ata(owner, mint, tp)
    }

    pub fn mint_to(&mut self, mint: &Address, tp: &Address, authority: &Keypair, owner: &Address, amount: u64, decimals: u8) -> Address {
        let dest = self.ensure_ata(owner, mint, tp);
        let ix = tix::mint_to_checked(tp, mint, &dest, &authority.pubkey(), &[], amount, decimals).unwrap();
        self.ok(&[ix], &[authority]);
        dest
    }
}

#[derive(Clone)]
pub enum Ext {
    PermanentDelegate(Address),
    Pausable(Address),
    TransferFee { authority: Address, bps: u16, max: u64 },
    ScaledUi(Address, f64),
    TransferHook(Address, Address),
}

pub const HOOK_PROGRAM: Address = Address::new_from_array([0x4b; 32]);

/// Loads the test-only hook program and its (empty) ExtraAccountMetaList for `mint`.
/// Returns the accounts a client appends to deposit/open/cancel/refund.
pub fn install_hook(c: &mut Ctx, mint: &Address) -> Vec<AccountMeta> {
    let so = concat!(env!("CARGO_MANIFEST_DIR"), "/target/deploy/keepsake_test_hook.so");
    c.svm.add_program_from_file(HOOK_PROGRAM, so).expect("build hook-test first");
    let (validation, _) = Address::find_program_address(&[b"extra-account-metas", mint.as_ref()], &HOOK_PROGRAM);
    // TLV: Execute discriminator, u32 length = 4, PodSlice { count: u32 = 0 }
    let mut data = vec![105, 37, 101, 197, 75, 251, 102, 26];
    data.extend_from_slice(&4u32.to_le_bytes());
    data.extend_from_slice(&0u32.to_le_bytes());
    let lamports = c.svm.minimum_balance_for_rent_exemption(data.len());
    c.svm
        .set_account(validation, Account { lamports, data, owner: HOOK_PROGRAM, executable: false, rent_epoch: 0 })
        .unwrap();
    vec![AccountMeta::new_readonly(HOOK_PROGRAM, false), AccountMeta::new_readonly(validation, false)]
}

/// Creates a mint (SPL Token or Token-2022 with the given extensions).
pub fn create_mint(c: &mut Ctx, tp: &Address, decimals: u8, authority: &Address, exts: &[Ext]) -> Address {
    let mint = Keypair::new();
    let types: Vec<ExtensionType> = exts
        .iter()
        .map(|e| match e {
            Ext::PermanentDelegate(_) => ExtensionType::PermanentDelegate,
            Ext::Pausable(_) => ExtensionType::Pausable,
            Ext::TransferFee { .. } => ExtensionType::TransferFeeConfig,
            Ext::ScaledUi(..) => ExtensionType::ScaledUiAmount,
            Ext::TransferHook(..) => ExtensionType::TransferHook,
        })
        .collect();
    let len = if *tp == TOKEN_PROGRAM { 82 } else { ExtensionType::try_calculate_account_len::<Mint>(&types).unwrap() };
    let rent = c.svm.minimum_balance_for_rent_exemption(len);
    let mut ixs = vec![create_account_ix(&c.relayer.pubkey(), &mint.pubkey(), rent, len as u64, tp)];
    for e in exts {
        ixs.push(match e {
            Ext::PermanentDelegate(d) => tix::initialize_permanent_delegate(tp, &mint.pubkey(), d).unwrap(),
            Ext::Pausable(a) => pausable::instruction::initialize(tp, &mint.pubkey(), a).unwrap(),
            Ext::TransferFee { authority, bps, max } => transfer_fee::instruction::initialize_transfer_fee_config(
                tp,
                &mint.pubkey(),
                Some(authority),
                Some(authority),
                *bps,
                *max,
            )
            .unwrap(),
            Ext::ScaledUi(a, m) => scaled_ui_amount::instruction::initialize(tp, &mint.pubkey(), Some(*a), *m).unwrap(),
            Ext::TransferHook(a, p) => transfer_hook::instruction::initialize(tp, &mint.pubkey(), Some(*a), Some(*p)).unwrap(),
        });
    }
    ixs.push(tix::initialize_mint2(tp, &mint.pubkey(), authority, Some(authority), decimals).unwrap());
    c.ok(&ixs, &[&mint]);
    mint.pubkey()
}

pub fn create_account_ix(from: &Address, to: &Address, lamports: u64, space: u64, owner: &Address) -> Instruction {
    let mut data = vec![0u8; 4];
    data.extend_from_slice(&lamports.to_le_bytes());
    data.extend_from_slice(&space.to_le_bytes());
    data.extend_from_slice(owner.as_ref());
    Instruction {
        program_id: SYSTEM_PROGRAM,
        accounts: vec![AccountMeta::new(*from, true), AccountMeta::new(*to, true)],
        data,
    }
}

/// Loads a mainnet account dump (`solana account -um <addr> --output json`).
pub fn load_fixture(c: &mut Ctx, name: &str) -> (Address, Account) {
    let path = format!("{}/tests/fixtures/{name}.json", env!("CARGO_MANIFEST_DIR"));
    let v: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    let pubkey = Address::from_str_const(v["pubkey"].as_str().unwrap());
    let a = &v["account"];
    let data = base64::engine::general_purpose::STANDARD.decode(a["data"][0].as_str().unwrap()).unwrap();
    let acc = Account {
        lamports: a["lamports"].as_u64().unwrap(),
        data,
        owner: Address::from_str_const(a["owner"].as_str().unwrap()),
        executable: false,
        rent_epoch: 0,
    };
    c.svm.set_account(pubkey, acc.clone()).unwrap();
    (pubkey, acc)
}

/// Overwrites the raw amount of a token account (fixture mints have no
/// authority we control).
pub fn set_token_amount(c: &mut Ctx, ta: &Address, amount: u64) {
    let mut a = c.svm.get_account(ta).unwrap();
    a.data[64..72].copy_from_slice(&amount.to_le_bytes());
    c.svm.set_account(*ta, a).unwrap();
}

/// A gift scaffold: creates the vault ATA + Gift in one tx.
pub fn create_gift(
    c: &mut Ctx,
    sender: &Keypair,
    mint: &Address,
    tp: &Address,
    kind: u8,
    unlock_ts: i64,
) -> (Keypair, Address) {
    let claim = Keypair::new();
    let (gift, _) = gift_pda(&c.program, &claim.pubkey());
    let relayer = c.relayer.pubkey();
    let ixs = vec![
        create_ata_idempotent(&relayer, &gift, mint, tp),
        create(&c.program, &relayer, &sender.pubkey(), mint, tp, &claim.pubkey(), kind, 0, unlock_ts, [7u8; 32]),
    ];
    c.ok(&ixs, &[sender]);
    (claim, gift)
}

pub fn no_hooks() -> Vec<AccountMeta> {
    vec![]
}
