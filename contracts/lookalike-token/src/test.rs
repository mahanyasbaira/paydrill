#![cfg(test)]
extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{Address as _, Events as _, MuxedAddress as _},
    token::{StellarAssetClient, TokenClient},
    xdr::ContractEventBody,
};

/// Sends the same transfer through a real SAC and the lookalike, and returns
/// both event bodies (everything except the emitting contract ID).
fn both_bodies(id: Option<u64>) -> (ContractEventBody, ContractEventBody) {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(admin).address();
    let fake = env.register(LookalikeToken, ());
    let from = Address::generate(&env);
    let vault = Address::generate(&env);
    let to = match id {
        Some(id) => MuxedAddress::new(vault.clone(), id),
        None => MuxedAddress::from(vault.clone()),
    };
    StellarAssetClient::new(&env, &sac).mint(&from, &500);
    let token = TokenClient::new(&env, &sac);
    let asset = token.name();

    token.transfer(&from, &to, &123);
    let real = env.events().all().events()[0].clone();

    LookalikeTokenClient::new(&env, &fake).fake_transfer(&from, &to, &123, &asset);
    let events = env.events().all();
    assert_eq!(events.events().len(), 1);
    let forged = events.events()[0].clone();

    assert_ne!(real.contract_id, forged.contract_id);
    assert_eq!(token.balance(&vault), 123, "the lookalike must not move real money");
    (real.body, forged.body)
}

#[test]
fn muxed_event_is_identical_to_the_sac_event() {
    let (real, forged) = both_bodies(Some(u64::MAX - 1));
    assert_eq!(real, forged);
}

#[test]
fn plain_event_is_identical_to_the_sac_event() {
    let (real, forged) = both_bodies(None);
    assert_eq!(real, forged);
}
