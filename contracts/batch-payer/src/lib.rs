#![no_std]
//! Pays several deposit addresses in one transaction.
//!
//! A deposit system that assumes "one transaction, one deposit" will miss or
//! misattribute some of these transfers.

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, token::TokenClient, Address, Env,
    MuxedAddress, Vec,
};

/// Keeps one batch well inside the network's per-transaction limits.
pub const MAX_PAYMENTS: u32 = 20;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    EmptyBatch = 1,
    TooManyPayments = 2,
    InvalidAmount = 3,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Payment {
    pub to: MuxedAddress,
    pub amount: i128,
}

#[contract]
pub struct BatchPayer;

#[contractimpl]
impl BatchPayer {
    /// Transfers `token` from `from` to every payment's destination, in order.
    /// Either every transfer happens or none does.
    pub fn pay(
        env: Env,
        from: Address,
        token: Address,
        payments: Vec<Payment>,
    ) -> Result<(), Error> {
        from.require_auth();

        if payments.is_empty() {
            return Err(Error::EmptyBatch);
        }
        if payments.len() > MAX_PAYMENTS {
            return Err(Error::TooManyPayments);
        }

        let token = TokenClient::new(&env, &token);
        for payment in payments.iter() {
            if payment.amount <= 0 {
                return Err(Error::InvalidAmount);
            }
            token.transfer(&from, &payment.to, &payment.amount);
        }
        Ok(())
    }
}

mod test;
