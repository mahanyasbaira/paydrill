#![no_std]
//! The contract behind a sample shop's `W...` deposit addresses.
//!
//! Tokens sent to it stay in its balance until the admin withdraws them. Who
//! each deposit belongs to is worked out off-chain from the muxed id.

use soroban_sdk::{
    contract, contractimpl, contracttype, token::TokenClient, Address, Env, MuxedAddress,
};

#[contracttype]
enum DataKey {
    Admin,
}

#[contract]
pub struct DepositVault;

#[contractimpl]
impl DepositVault {
    pub fn __constructor(env: Env, admin: Address) {
        env.storage().instance().set(&DataKey::Admin, &admin);
    }

    pub fn admin(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Admin).unwrap()
    }

    pub fn withdraw(env: Env, token: Address, to: MuxedAddress, amount: i128) {
        Self::admin(env.clone()).require_auth();
        TokenClient::new(&env, &token).transfer(&env.current_contract_address(), &to, &amount);
    }
}

mod test;
