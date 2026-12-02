use pinocchio::error::ProgramError;

/// Program errors. Codes start at 6000 so they never collide with the
/// SPL Token / Token-2022 error codes (0..~70) that a failed CPI returns.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum KeepsakeError {
    InvalidInstruction = 6000,
    InvalidAccountOwner = 6001,
    InvalidGift = 6002,
    InvalidMint = 6003,
    InvalidTokenProgram = 6004,
    InvalidVault = 6005,
    InvalidKind = 6006,
    InvalidFlags = 6007,
    UnlockTooFar = 6008,
    MissingSigner = 6009,
    NotSender = 6010,
    WrongClaimKey = 6011,
    NotOpen = 6012,
    AlreadyAccepted = 6013,
    Sealed = 6014,
    PotClosed = 6015,
    NegativeDelta = 6016,
    ZeroDeposit = 6017,
    WrongRecipient = 6018,
    InvalidDestination = 6019,
    WrongRentPayer = 6020,
    NotCancelled = 6021,
    InvalidContribution = 6022,
    NotAPot = 6023,
    VaultNotEmpty = 6024,
    NothingDeposited = 6025,
    MintPaused = 6026,
    VaultFrozen = 6027,
    GiftStillLive = 6028,
    MathOverflow = 6029,
    InvalidClaimKey = 6030,
    InvalidPda = 6031,
    AlreadyInitialized = 6032,
    NotSingle = 6033,
}

impl From<KeepsakeError> for ProgramError {
    #[inline(always)]
    fn from(e: KeepsakeError) -> Self {
        ProgramError::Custom(e as u32)
    }
}
