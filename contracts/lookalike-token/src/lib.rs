#![no_std]
//! A hostile token for testing deposit systems.
//!
//! It emits exactly the transfer event a Stellar Asset Contract (SAC) would,
//! but moves no money. The only honest difference is the contract ID that
//! emitted the event, so a deposit system that does not check it can be made to
//! credit money that never arrived.

use soroban_sdk::{contract, contractevent, contractimpl, Address, Env, MuxedAddress, String};

/// SAC transfer to an address that carries an id.
#[contractevent(topics = ["transfer"], data_format = "map")]
pub struct MuxedTransfer {
    #[topic]
    pub from: Address,
    #[topic]
    pub to: Address,
    #[topic]
    pub asset: String,
    pub amount: i128,
    pub to_muxed_id: u64,
}

/// SAC transfer to a plain address.
#[contractevent(topics = ["transfer"], data_format = "single-value")]
pub struct PlainTransfer {
    #[topic]
    pub from: Address,
    #[topic]
    pub to: Address,
    #[topic]
    pub asset: String,
    pub amount: i128,
}

#[contract]
pub struct LookalikeToken;

#[contractimpl]
impl LookalikeToken {
    /// Emits a transfer event that claims to be for `asset` ("CODE:ISSUER").
    ///
    /// There is deliberately no `require_auth` and no balance: a real attacker's
    /// contract would not have them either.
    pub fn fake_transfer(env: Env, from: Address, to: MuxedAddress, amount: i128, asset: String) {
        match to.id() {
            Some(to_muxed_id) => {
                MuxedTransfer { from, to: to.address(), asset, amount, to_muxed_id }.publish(&env)
            }
            None => PlainTransfer { from, to: to.address(), asset, amount }.publish(&env),
        }
    }
}

mod test;
