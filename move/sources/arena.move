module call_of_yetis::arena;

use std::string::{Self, String};
use sui::balance::Balance;
use sui::coin::{Self, Coin};
use sui::event;
use sui::package;
use sui::sui::SUI;

// Error codes

const EZeroStake: u64 = 1;
const EAlreadyJoined: u64 = 2;
const ECannotJoinOwnStake: u64 = 3;
const EWrongStakeAmount: u64 = 4;
const ENotReferee: u64 = 5;
const ENotCreator: u64 = 6;
const EAlreadySettled: u64 = 7;
const EInvalidWinner: u64 = 8;
const EChallengerAlreadyJoined: u64 = 9;

// One-time witness

public struct ARENA has drop {}

// Evolving lift pass nft

public struct LiftPassNFT has key, store {
    id: UID,
    callsign: String,
    kills: u64,
    wins: u64,
    boombox_secs: u64,
    rank_tier: String,
    glacier_skin: bool,
}

// Match stakes escrow

public struct MatchStake has key {
    id: UID,
    match_id: String,
    creator: address,
    challenger: Option<address>,
    referee: address,
    stake_amount: u64,
    pot: Balance<SUI>,
    settled: bool,
}

// Events

public struct PassMinted has copy, drop {
    pass_id: ID,
    owner: address,
    callsign: String,
}

public struct MatchRecorded has copy, drop {
    pass_id: ID,
    kills: u64,
    wins: u64,
    boombox_secs: u64,
    rank_tier: String,
    glacier_skin: bool,
}

public struct StakeCreated has copy, drop {
    stake_id: ID,
    match_id: String,
    creator: address,
    referee: address,
    stake_amount: u64,
}

public struct StakeJoined has copy, drop {
    stake_id: ID,
    challenger: address,
    total_pot: u64,
}

public struct StakeSettled has copy, drop {
    stake_id: ID,
    winner: address,
    payout: u64,
}

public struct StakeCancelled has copy, drop {
    stake_id: ID,
    creator: address,
    refund: u64,
}

// Init

fun init(otw: ARENA, ctx: &mut TxContext) {
    package::claim_and_keep(otw, ctx);
}

// Lift pass functions

public fun new_pass(callsign: String, ctx: &mut TxContext): LiftPassNFT {
    let pass = LiftPassNFT {
        id: object::new(ctx),
        callsign,
        kills: 0,
        wins: 0,
        boombox_secs: 0,
        rank_tier: string::utf8(b"Rookie"),
        glacier_skin: false,
    };
    event::emit(PassMinted {
        pass_id: object::id(&pass),
        owner: ctx.sender(),
        callsign: pass.callsign,
    });
    pass
}

#[allow(lint(public_entry))]
public entry fun mint_pass(callsign: String, ctx: &mut TxContext) {
    let pass = new_pass(callsign, ctx);
    transfer::public_transfer(pass, ctx.sender());
}

public fun compute_rank_tier(kills: u64, wins: u64): String {
    if (wins >= 10 || kills >= 100) {
        string::utf8(b"Apex")
    } else if (wins >= 5 || kills >= 40) {
        string::utf8(b"Alpine")
    } else if (wins >= 1 || kills >= 10) {
        string::utf8(b"Powder")
    } else {
        string::utf8(b"Rookie")
    }
}

public fun record_match(
    pass: &mut LiftPassNFT,
    kills_added: u64,
    won: bool,
    boombox_added: u64,
) {
    pass.kills = pass.kills + kills_added;
    if (won) {
        pass.wins = pass.wins + 1;
    };
    pass.boombox_secs = pass.boombox_secs + boombox_added;
    pass.rank_tier = compute_rank_tier(pass.kills, pass.wins);
    if (pass.wins >= 1 || pass.kills >= 5) {
        pass.glacier_skin = true;
    };

    event::emit(MatchRecorded {
        pass_id: object::id(pass),
        kills: pass.kills,
        wins: pass.wins,
        boombox_secs: pass.boombox_secs,
        rank_tier: pass.rank_tier,
        glacier_skin: pass.glacier_skin,
    });
}

// Lift pass accessors

public fun callsign(pass: &LiftPassNFT): &String { &pass.callsign }
public fun kills(pass: &LiftPassNFT): u64 { pass.kills }
public fun wins(pass: &LiftPassNFT): u64 { pass.wins }
public fun boombox_secs(pass: &LiftPassNFT): u64 { pass.boombox_secs }
public fun rank_tier(pass: &LiftPassNFT): &String { &pass.rank_tier }
public fun glacier_skin(pass: &LiftPassNFT): bool { pass.glacier_skin }

// Match stakes escrow functions

#[allow(lint(public_entry))]
public entry fun create_stake(
    match_id: String,
    deposit: Coin<SUI>,
    referee: address,
    ctx: &mut TxContext,
) {
    let stake_amount = deposit.value();
    assert!(stake_amount > 0, EZeroStake);

    let stake = MatchStake {
        id: object::new(ctx),
        match_id,
        creator: ctx.sender(),
        challenger: option::none(),
        referee,
        stake_amount,
        pot: deposit.into_balance(),
        settled: false,
    };

    event::emit(StakeCreated {
        stake_id: object::id(&stake),
        match_id: stake.match_id,
        creator: stake.creator,
        referee,
        stake_amount,
    });

    transfer::share_object(stake);
}

#[allow(lint(public_entry))]
public entry fun join_stake(
    stake: &mut MatchStake,
    deposit: Coin<SUI>,
    ctx: &mut TxContext,
) {
    assert!(!stake.settled, EAlreadySettled);
    assert!(stake.challenger.is_none(), EAlreadyJoined);
    assert!(ctx.sender() != stake.creator, ECannotJoinOwnStake);
    assert!(deposit.value() == stake.stake_amount, EWrongStakeAmount);

    stake.challenger = option::some(ctx.sender());
    stake.pot.join(deposit.into_balance());

    event::emit(StakeJoined {
        stake_id: object::id(stake),
        challenger: ctx.sender(),
        total_pot: stake.pot.value(),
    });
}

#[allow(lint(public_entry))]
public entry fun settle_stake(
    stake: &mut MatchStake,
    winner: address,
    ctx: &mut TxContext,
) {
    assert!(!stake.settled, EAlreadySettled);
    assert!(ctx.sender() == stake.referee, ENotReferee);
    let valid_winner = winner == stake.creator
        || (stake.challenger.is_some() && winner == *stake.challenger.borrow());
    assert!(valid_winner, EInvalidWinner);

    stake.settled = true;
    let payout = stake.pot.value();
    let reward = coin::from_balance(stake.pot.split(payout), ctx);
    transfer::public_transfer(reward, winner);

    event::emit(StakeSettled {
        stake_id: object::id(stake),
        winner,
        payout,
    });
}

#[allow(lint(public_entry))]
public entry fun cancel_stake(
    stake: &mut MatchStake,
    ctx: &mut TxContext,
) {
    assert!(!stake.settled, EAlreadySettled);
    assert!(ctx.sender() == stake.creator, ENotCreator);
    assert!(stake.challenger.is_none(), EChallengerAlreadyJoined);

    stake.settled = true;
    let refund = stake.pot.value();
    let coin_back = coin::from_balance(stake.pot.split(refund), ctx);
    transfer::public_transfer(coin_back, stake.creator);

    event::emit(StakeCancelled {
        stake_id: object::id(stake),
        creator: stake.creator,
        refund,
    });
}

// Matchstake accessors

public fun stake_match_id(stake: &MatchStake): &String { &stake.match_id }
public fun stake_creator(stake: &MatchStake): address { stake.creator }
public fun stake_challenger(stake: &MatchStake): Option<address> { stake.challenger }
public fun stake_referee(stake: &MatchStake): address { stake.referee }
public fun stake_amount(stake: &MatchStake): u64 { stake.stake_amount }
public fun stake_pot_value(stake: &MatchStake): u64 { stake.pot.value() }
public fun stake_settled(stake: &MatchStake): bool { stake.settled }
