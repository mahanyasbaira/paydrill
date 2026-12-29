#![cfg(test)]
use super::*;
use soroban_sdk::{
    testutils::{Address as _, MuxedAddress as _},
    token::StellarAssetClient,
};

#[test]
fn holds_muxed_deposits_and_only_the_admin_can_withdraw() {
    let env = Env::default();
    env.mock_all_auths();
    let sac = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    let admin = Address::generate(&env);
    let vault = env.register(DepositVault, (admin.clone(),));
    let payer = Address::generate(&env);
    let token = TokenClient::new(&env, &sac);
    StellarAssetClient::new(&env, &sac).mint(&payer, &10);

    token.transfer(&payer, MuxedAddress::new(vault.clone(), 9), &10);
    assert_eq!(token.balance(&vault), 10);

    let client = DepositVaultClient::new(&env, &vault);
    client.withdraw(&sac, &admin, &4);
    assert_eq!(env.auths()[0].0, admin);
    assert_eq!(token.balance(&admin), 4);

    env.set_auths(&[]);
    assert!(client.try_withdraw(&sac, &admin, &1).is_err());
    assert_eq!(token.balance(&vault), 6);
}
