import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import type { PlayerState, WeaponId } from '../../shared/types';
import type { GameAssets } from '../core/assets';
import type { Environment } from '../world/Environment';
import { Yeti, type ClipName } from './Yeti';

/** Your side is blue and the other side red, whichever team you are on. */
export const ALLY = '#4FA8FF', ENEMY = '#FF4B3E';

interface Remote {
  yeti: Yeti;
  look: number;
  weapon: WeaponId;
  target: Vector3;
  yaw: number;
  state: PlayerState;
  velocity: Vector3;
  stepped: number;
  oneShotUntil: number;
}

/** metres per second the baked clips were walked at */
const CLIP_SPEED = { Run_Forward: 4.05, Backwards_Rifle_Run: 2.08, Strafe_Left: 1.17, Crouch_Walking: 1.03 };

export class RemotePlayers {
  private readonly all = new Map<string, Remote>();

  constructor(private readonly scene: Scene, private readonly assets: GameAssets, private readonly env: Environment, private readonly onStep: (at: Vector3) => void) {}

  sync(players: PlayerState[], localId: string | null) {
    const seen = new Set<string>(), myTeam = players.find((p) => p.id === localId)?.team ?? null;
    for (const p of players) {
      if (p.id === localId) continue;
      seen.add(p.id);
      let r = this.all.get(p.id);
      if (r && r.look !== p.look) {
        this.remove(p.id, r);
        r = undefined;
      }
      if (!r) {
        this.all.set(p.id, (r = this.create(p)));
        r.yeti.setSide(p.team === null || myTeam === null ? null : p.team === myTeam ? ALLY : ENEMY);
      }
      if (r.weapon !== p.weapon) {
        r.yeti.setWeapon(p.weapon);
        r.yeti.meshes.forEach((m) => this.env.castShadow(m));
        r.weapon = p.weapon;
      }
      const jumped = Math.hypot(p.position.x - r.target.x, p.position.z - r.target.z) > 4;
      r.target.set(p.position.x, p.position.y, p.position.z);
      const wasAlive = r.state.alive;
      if (wasAlive && !p.alive) this.die(r);
      if (jumped || (!wasAlive && p.alive)) {
        r.yeti.root.position.copyFrom(r.target);
        r.yaw = p.yaw;
        if (!wasAlive) r.yeti.play('Rifle_Aiming_Idle', { restart: true });
      }
      if (p.alive && p.hp < r.state.hp - 20 && performance.now() > r.oneShotUntil) this.oneShot(r, 'Hit_Reaction', 260);
      r.state = p;
    }
    for (const [id, r] of this.all) if (!seen.has(id)) this.remove(id, r);
  }

  update(dt: number, eye: Vector3) {
    const now = performance.now();
    for (const r of this.all.values()) {
      const root = r.yeti.root;
      const before = root.position.clone();
      Vector3.LerpToRef(root.position, r.target, 1 - Math.exp(-14 * dt), root.position);
      const turn = Math.atan2(Math.sin(r.state.yaw - r.yaw), Math.cos(r.state.yaw - r.yaw));
      r.yaw += turn * (1 - Math.exp(-14 * dt));
      root.rotation.y = r.yaw + Math.PI;
      r.yeti.setOutline(Vector3.Distance(eye, root.position));
      if (!r.state.alive) continue;

      const vx = (root.position.x - before.x) / Math.max(dt, 0.001), vz = (root.position.z - before.z) / Math.max(dt, 0.001);
      r.velocity.x += (vx - r.velocity.x) * Math.min(1, dt * 10);
      r.velocity.z += (vz - r.velocity.z) * Math.min(1, dt * 10);
      const speed = Math.hypot(r.velocity.x, r.velocity.z);
      r.stepped += speed * dt;
      if (r.stepped > 1.7) {
        r.stepped = 0;
        this.onStep(root.position);
      }
      if (now > r.oneShotUntil) this.animate(r, speed);
    }
  }

  private animate(r: Remote, speed: number) {
    const { yeti, state } = r;
    const airborne = state.position.y > 0.25 && Math.abs(r.target.y - yeti.root.position.y) > 0.12;
    if (airborne && !state.isBot) return yeti.play('Rifle_Jump');
    if (state.stance === 'reload' && speed < 1) return yeti.play('Reloading', { speed: 1.7 });
    if (state.stance === 'crouch') return speed > 0.5 ? yeti.play('Crouch_Walking', { speed: Math.min(3, speed / CLIP_SPEED.Crouch_Walking) }) : yeti.play('Idle_Crouching_Aiming');
    if (speed < 0.5) return yeti.play('Rifle_Aiming_Idle');
    const forward = -r.velocity.x * Math.sin(r.yaw) - r.velocity.z * Math.cos(r.yaw);
    const right = r.velocity.x * Math.cos(r.yaw) - r.velocity.z * Math.sin(r.yaw);
    if (Math.abs(right) > Math.abs(forward) * 1.2) return yeti.play(right > 0 ? 'Strafe_Right' : 'Strafe_Left', { speed: Math.min(2.6, speed / CLIP_SPEED.Strafe_Left) });
    if (forward < 0) return yeti.play('Backwards_Rifle_Run', { speed: Math.min(2.4, speed / CLIP_SPEED.Backwards_Rifle_Run) });
    yeti.play('Run_Forward', { speed: Math.max(0.6, Math.min(2, speed / CLIP_SPEED.Run_Forward)) });
  }

  private create(p: PlayerState): Remote {
    const yeti = new Yeti(this.assets, p.look, p.weapon, this.scene);
    yeti.meshes.forEach((m) => this.env.castShadow(m));
    yeti.root.position.set(p.position.x, p.position.y, p.position.z);
    yeti.play('Rifle_Aiming_Idle');
    return { yeti, look: p.look, weapon: p.weapon, target: yeti.root.position.clone(), yaw: p.yaw, state: p, velocity: new Vector3(), stepped: 0, oneShotUntil: 0 };
  }

  private oneShot(r: Remote, clip: ClipName, ms: number) {
    r.yeti.play(clip, { loop: false, speed: 1.6, restart: true });
    r.oneShotUntil = performance.now() + ms;
  }

  private die(r: Remote) {
    const clip: ClipName = r.state.stance === 'crouch' ? 'Crouch_Death' : Math.random() < 0.5 ? 'Death' : 'Death_From_Front_Headshot';
    r.yeti.play(clip, { loop: false, speed: 1.5, restart: true });
  }

  private remove(id: string, r: Remote) {
    r.yeti.dispose();
    this.all.delete(id);
  }

  /** Smoothed position of a yeti as it is drawn. */
  positionOf(id: string): Vector3 | null {
    return this.all.get(id)?.yeti.root.position ?? null;
  }

  clear() {
    for (const [id, r] of this.all) this.remove(id, r);
  }
}
