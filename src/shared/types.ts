import type { WeaponId } from './weapons';

export type { WeaponId } from './weapons';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** free: everyone for themselves. frontline: two teams of four, fixed bases, two rounds with a change of sides. */
export type Mode = 'free' | 'frontline';
export type Team = 0 | 1;

export type Stance = 'stand' | 'crouch' | 'reload';

export interface PlayerState {
  id: string;
  name: string;
  isBot: boolean;
  /** null in free for all */
  team: Team | null;
  /** index into LOOKS */
  look: number;
  position: Vec3;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  kills: number;
  deaths: number;
  points: number;
  weapon: WeaponId;
  alive: boolean;
  stance: Stance;
  /** just spawned: cannot be hurt yet */
  shielded: boolean;
}

export interface KillFeedEvent {
  id: string;
  killerId: string;
  killerName: string;
  victimId: string;
  victimName: string;
  weapon: WeaponId;
  headshot: boolean;
}

export interface TeamScore {
  round: 1 | 2;
  /** knockouts per team, carried over from round one */
  score: [number, number];
  /** which base each team starts from: index into BASES */
  side: [number, number];
}

export interface MatchSnapshot {
  matchId: string;
  mode: Mode;
  /** waiting: until everyone is in; countdown: frozen at the start; halftime: teams change sides */
  phase: 'waiting' | 'countdown' | 'live' | 'halftime' | 'intermission';
  /** seconds left in the current phase; a frontline round has no clock */
  timeRemainingSec: number;
  teams: TeamScore | null;
  boombox: { holderId: string | null; contested: boolean };
  players: PlayerState[];
}

export type ClientMessage =
  | { type: 'join'; mode: Mode; name: string; look: number; weapon: WeaponId; resume?: string }
  | { type: 'state'; position: Vec3; yaw: number; pitch: number; weapon: WeaponId; stance: Stance }
  | { type: 'shoot'; origin: Vec3; direction: Vec3 }
  | { type: 'leave' };

export type ServerMessage =
  | { type: 'welcome'; playerId: string; resume: string }
  | { type: 'snapshot'; snapshot: MatchSnapshot }
  | { type: 'hit'; targetId: string; killerId: string; damage: number; headshot: boolean; killed: boolean }
  | { type: 'kill_feed'; event: KillFeedEvent }
  | { type: 'shot_fx'; shooterId: string; origin: Vec3; end: Vec3; weapon: WeaponId }
  | {
      type: 'match_end';
      matchId?: string;
      mode?: Mode;
      leaderboard: PlayerState[];
      teams: TeamScore | null;
      receiptBlobId?: string | null;
      receiptUrl?: string | null;
    }
  | { type: 'match_receipt'; matchId: string; receiptBlobId: string; receiptUrl: string };

/** Frontline: knockouts that end each round. The score carries over, so round two ends at the second number. */
export const ROUND_LIMITS: [number, number] = [20, 40];
export const TEAM_SIZE = 4;
export const POINTS_PER_KILL = 3;
export const POINTS_PER_BOOMBOX_TICK = 1;
