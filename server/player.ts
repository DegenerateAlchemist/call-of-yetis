import type { WebSocket } from 'ws';
import type { PlayerState } from '../src/shared/types';

export interface PoseSample {
  at: number;
  x: number;
  y: number;
  z: number;
  stance: PlayerState['stance'];
}

export interface ServerPlayer extends PlayerState {
  lastShotAt: number;
  respawnAt: number;
  lastDamageAt: number;
  lastRegenAt: number;
  shieldUntil: number;
  /** false until the client reports in from its new spawn; until then it cannot be seen or shot */
  ready: boolean;
  lastStateAt: number;
  history?: PoseSample[];
  ws?: WebSocket;
  resume?: string;
  disconnectedAt?: number;
  brain?: BotBrain;
}

export interface BotBrain {
  /** metres the bot likes to keep from its target */
  range: number;
  /** half-angle of aim error in radians */
  aimError: number;
  route: number[];
  /** stays in the boombox ring until then */
  holdUntil: number;
  strafe: 1 | -1;
  strafeUntil: number;
  targetId?: string;
  reactAt: number;
  pauseUntil: number;
  burst: number;
  ammo: number;
  reloadUntil: number;
  hurtAt: number;
  stuckFrom: { x: number; z: number };
  stuckCheckAt: number;
  /** walks through other players until then */
  squeezeUntil: number;
}

export const isTargetable = (p: ServerPlayer) => p.alive && p.ready && !p.disconnectedAt;

export const areEnemies = (a: ServerPlayer, b: ServerPlayer) => a !== b && (a.team === null || a.team !== b.team);
