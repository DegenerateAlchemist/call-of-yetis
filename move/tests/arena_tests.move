#[test_only]
module call_of_yetis::arena_tests;

use std::string;
use sui::coin::{Self, Coin};
use sui::sui::SUI;
use sui::test_scenario;
use call_of_yetis::arena::{Self, LiftPassNFT, MatchStake};

const PLAYER_A: address = @0xA;
const PLAYER_B: address = @0xB;
const REFEREE: address = @0xC;

#[test]
fun test_mint_evolve_and_glacier_unlock() {
    let mut scenario = test_scenario::begin(PLAYER_A);

    // Mint evolving Lift Pass NFT
    {
        arena::mint_pass(string::utf8(b"Frostbite"), scenario.ctx());
    };

    // Initial state: Rookie, no glacier skin
    scenario.next_tx(PLAYER_A);
    {
        let mut pass = scenario.take_from_sender<LiftPassNFT>();
        assert!(*pass.callsign() == string::utf8(b"Frostbite"));
        assert!(pass.kills() == 0);
        assert!(pass.wins() == 0);
        assert!(pass.boombox_secs() == 0);
        assert!(*pass.rank_tier() == string::utf8(b"Rookie"));
        assert!(!pass.glacier_skin());

        // Match 1: 4 kills, loss -> still Rookie, glacier still locked
        arena::record_match(&mut pass, 4, false, 12);
        assert!(pass.kills() == 4);
        assert!(pass.wins() == 0);
        assert!(pass.boombox_secs() == 12);
        assert!(*pass.rank_tier() == string::utf8(b"Rookie"));
        assert!(!pass.glacier_skin());

        // Match 2: 2 more kills (total 6) -> glacier skin unlocks!
        arena::record_match(&mut pass, 2, false, 8);
        assert!(pass.kills() == 6);
        assert!(pass.boombox_secs() == 20);
        assert!(pass.glacier_skin());
        assert!(*pass.rank_tier() == string::utf8(b"Rookie"));

        // Match 3: win -> Powder tier
        arena::record_match(&mut pass, 4, true, 10);
        assert!(pass.kills() == 10);
        assert!(pass.wins() == 1);
        assert!(*pass.rank_tier() == string::utf8(b"Powder"));
        assert!(pass.glacier_skin());

        // Match 4: jump to Alpine (40+ kills)
        arena::record_match(&mut pass, 30, false, 30);
        assert!(*pass.rank_tier() == string::utf8(b"Alpine"));

        // Match 5: jump to Apex (100+ kills)
        arena::record_match(&mut pass, 60, true, 40);
        assert!(*pass.rank_tier() == string::utf8(b"Apex"));
        assert!(pass.wins() == 2);
        assert!(pass.boombox_secs() == 100);

        scenario.return_to_sender(pass);
    };

    scenario.end();
}

#[test]
fun test_glacier_unlocks_on_first_win() {
    let mut scenario = test_scenario::begin(PLAYER_A);
    {
        let mut pass = arena::new_pass(string::utf8(b"PowderKing"), scenario.ctx());
        arena::record_match(&mut pass, 1, true, 4);
        assert!(pass.wins() == 1);
        assert!(pass.glacier_skin());
        assert!(*pass.rank_tier() == string::utf8(b"Powder"));
        transfer::public_transfer(pass, PLAYER_A);
    };
    scenario.end();
}

#[test]
fun test_stake_create_join_and_settle() {
    let mut scenario = test_scenario::begin(PLAYER_A);

    // Player A creates a 1 SUI stake
    {
        let deposit = coin::mint_for_testing<SUI>(1_000_000_000, scenario.ctx());
        arena::create_stake(string::utf8(b"match-001"), deposit, REFEREE, scenario.ctx());
    };

    // Player B joins matching 1 SUI
    scenario.next_tx(PLAYER_B);
    {
        let mut stake = scenario.take_shared<MatchStake>();
        assert!(stake.stake_amount() == 1_000_000_000);
        assert!(stake.stake_pot_value() == 1_000_000_000);
        assert!(!stake.stake_settled());

        let deposit = coin::mint_for_testing<SUI>(1_000_000_000, scenario.ctx());
        arena::join_stake(&mut stake, deposit, scenario.ctx());
        assert!(stake.stake_pot_value() == 2_000_000_000);
        assert!(stake.stake_challenger() == option::some(PLAYER_B));

        test_scenario::return_shared(stake);
    };

    // Referee settles in favor of Player B
    scenario.next_tx(REFEREE);
    {
        let mut stake = scenario.take_shared<MatchStake>();
        arena::settle_stake(&mut stake, PLAYER_B, scenario.ctx());
        assert!(stake.stake_settled());
        assert!(stake.stake_pot_value() == 0);
        test_scenario::return_shared(stake);
    };

    // Player B received full 2 SUI pot
    scenario.next_tx(PLAYER_B);
    {
        let payout = scenario.take_from_sender<Coin<SUI>>();
        assert!(payout.value() == 2_000_000_000);
        scenario.return_to_sender(payout);
    };

    scenario.end();
}

#[test]
fun test_stake_cancel_refund() {
    let mut scenario = test_scenario::begin(PLAYER_A);

    {
        let deposit = coin::mint_for_testing<SUI>(500_000_000, scenario.ctx());
        arena::create_stake(string::utf8(b"match-cancel"), deposit, REFEREE, scenario.ctx());
    };

    scenario.next_tx(PLAYER_A);
    {
        let mut stake = scenario.take_shared<MatchStake>();
        arena::cancel_stake(&mut stake, scenario.ctx());
        assert!(stake.stake_settled());
        assert!(stake.stake_pot_value() == 0);
        test_scenario::return_shared(stake);
    };

    scenario.next_tx(PLAYER_A);
    {
        let refund = scenario.take_from_sender<Coin<SUI>>();
        assert!(refund.value() == 500_000_000);
        scenario.return_to_sender(refund);
    };

    scenario.end();
}

#[test]
#[expected_failure(abort_code = arena::ENotReferee)]
fun test_settle_by_non_referee_fails() {
    let mut scenario = test_scenario::begin(PLAYER_A);
    {
        let deposit = coin::mint_for_testing<SUI>(100_000_000, scenario.ctx());
        arena::create_stake(string::utf8(b"match-fail"), deposit, REFEREE, scenario.ctx());
    };
    scenario.next_tx(PLAYER_A);
    {
        let mut stake = scenario.take_shared<MatchStake>();
        arena::settle_stake(&mut stake, PLAYER_A, scenario.ctx());
        test_scenario::return_shared(stake);
    };
    scenario.end();
}
