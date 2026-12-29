#![cfg(test)]
extern crate std;

use super::*;
use soroban_sdk::{
    symbol_short,
    testutils::{
        Address as _, AuthorizedFunction, AuthorizedInvocation, Events as _, MuxedAddress as _,
    },
    token::StellarAssetClient,
    vec,
    xdr::{ContractEventBody, ScVal},
    IntoVal, Symbol,
};

struct Setup {
    env: Env,
    payer: Address,
    token: Address,
    batch: BatchPayerClient<'static>,
}

fn setup(balance: i128) -> Setup {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let token = env.register_stellar_asset_contract_v2(admin).address();
    let payer = Address::generate(&env);
    StellarAssetClient::new(&env, &token).mint(&payer, &balance);
    let batch = BatchPayerClient::new(&env, &env.register(BatchPayer, ()));
    Setup { env, payer, token, batch }
}

fn payment(to: &Address, id: u64, amount: i128) -> Payment {
    Payment { to: MuxedAddress::new(to.clone(), id), amount }
}

#[test]
fn pays_two_customers_behind_one_contract_and_keeps_their_ids() {
    let s = setup(100);
    let vault = Address::generate(&s.env);
    let big_id = u64::MAX;

    s.batch.pay(
        &s.payer,
        &s.token,
        &vec![&s.env, payment(&vault, big_id, 30), payment(&vault, 7, 12)],
    );

    let ids: std::vec::Vec<u64> = s
        .env
        .events()
        .all()
        .filter_by_contract(&s.token)
        .events()
        .iter()
        .map(|event| {
            let ContractEventBody::V0(body) = &event.body;
            let ScVal::Map(Some(data)) = &body.data else {
                panic!("a muxed transfer must carry a map")
            };
            data.iter()
                .find_map(|entry| match (&entry.key, &entry.val) {
                    (ScVal::Symbol(key), ScVal::U64(id)) if key.to_utf8_string_lossy() == "to_muxed_id" => {
                        Some(*id)
                    }
                    _ => None,
                })
                .expect("to_muxed_id")
        })
        .collect();
    assert_eq!(ids, [big_id, 7]);

    let token = TokenClient::new(&s.env, &s.token);
    assert_eq!(token.balance(&vault), 42);
    assert_eq!(token.balance(&s.payer), 58);
}

#[test]
fn requires_the_payer_to_authorise_the_whole_batch() {
    let s = setup(10);
    let vault = Address::generate(&s.env);
    let payments = vec![&s.env, payment(&vault, 1, 10)];
    s.batch.pay(&s.payer, &s.token, &payments);

    let auths = s.env.auths();
    assert_eq!(auths.len(), 1);
    let (who, invocation) = &auths[0];
    assert_eq!(who, &s.payer);
    assert_eq!(
        invocation.function,
        AuthorizedFunction::Contract((
            s.batch.address.clone(),
            symbol_short!("pay"),
            (s.payer.clone(), s.token.clone(), payments.clone()).into_val(&s.env),
        ))
    );
    assert_eq!(
        invocation.sub_invocations,
        [AuthorizedInvocation {
            function: AuthorizedFunction::Contract((
                s.token.clone(),
                Symbol::new(&s.env, "transfer"),
                (s.payer.clone(), payments.get_unchecked(0).to, 10i128).into_val(&s.env),
            )),
            sub_invocations: std::vec![],
        }]
    );
}

#[test]
fn fails_without_authorisation() {
    let s = setup(10);
    let vault = Address::generate(&s.env);
    s.env.set_auths(&[]);
    let result = s.batch.try_pay(&s.payer, &s.token, &vec![&s.env, payment(&vault, 1, 10)]);
    assert!(result.is_err());
    assert_eq!(TokenClient::new(&s.env, &s.token).balance(&vault), 0);
}

#[test]
fn moves_nothing_when_one_transfer_fails() {
    let s = setup(10);
    let vault = Address::generate(&s.env);
    let result = s.batch.try_pay(
        &s.payer,
        &s.token,
        &vec![&s.env, payment(&vault, 1, 6), payment(&vault, 2, 6)],
    );
    assert!(result.is_err());
    let token = TokenClient::new(&s.env, &s.token);
    assert_eq!(token.balance(&vault), 0);
    assert_eq!(token.balance(&s.payer), 10);
}

#[test]
fn rejects_empty_oversized_and_non_positive_batches() {
    let s = setup(100);
    let vault = Address::generate(&s.env);

    let empty = vec![&s.env];
    assert_eq!(s.batch.try_pay(&s.payer, &s.token, &empty), Err(Ok(Error::EmptyBatch)));

    let mut oversized = vec![&s.env];
    for id in 0..=MAX_PAYMENTS {
        oversized.push_back(payment(&vault, id.into(), 1));
    }
    assert_eq!(s.batch.try_pay(&s.payer, &s.token, &oversized), Err(Ok(Error::TooManyPayments)));

    for amount in [0, -1] {
        let batch = vec![&s.env, payment(&vault, 1, amount)];
        assert_eq!(s.batch.try_pay(&s.payer, &s.token, &batch), Err(Ok(Error::InvalidAmount)));
    }
}
