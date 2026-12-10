import { PLAYER_CROUCH_EYE_HEIGHT, PLAYER_EYE_HEIGHT, bodyCollides, getFloorElevation } from '../../shared/map';

export interface MoveInput {
  /** -1..1, right and forward */
  x: number;
  y: number;
  sprint: boolean;
  aiming: boolean;
  heavy: boolean;
}

const GRAVITY = 19.5;
const JUMP = 7.4;
const SLIDE_MS = 520;

/** First-person body. Knows the map, knows nothing about rendering. */
export class Movement {
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vz = 0;
  vy = 0;
  grounded = true;
  crouched = false;
  sprinting = false;
  eye = PLAYER_EYE_HEIGHT;
  /** camera dip after a landing, decays to 0 */
  dip = 0;
  landed = false;
  private slideUntil = 0;
  private jumpQueuedUntil = 0;

  get speed() {
    return Math.hypot(this.vx, this.vz);
  }

  sliding(now: number) {
    return now < this.slideUntil;
  }

  place(x: number, y: number, z: number) {
    Object.assign(this, { x, y, z, vx: 0, vy: 0, vz: 0, grounded: true, crouched: false, dip: 0, eye: PLAYER_EYE_HEIGHT });
    this.slideUntil = 0;
  }

  jump(now: number) {
    this.jumpQueuedUntil = now + 130;
  }

  toggleCrouch(now: number) {
    if (this.grounded && this.sprinting && !this.crouched) this.slideUntil = now + SLIDE_MS;
    else this.crouched = !this.crouched;
  }

  update(dt: number, now: number, yaw: number, input: MoveInput) {
    this.landed = false;
    if (now < this.jumpQueuedUntil && this.grounded) {
      this.jumpQueuedUntil = 0;
      this.crouched = false;
      this.vy = JUMP;
      this.grounded = false;
    }
    const sliding = this.sliding(now);
    let dx = -Math.sin(yaw) * input.y + Math.cos(yaw) * input.x;
    let dz = -Math.cos(yaw) * input.y - Math.sin(yaw) * input.x;
    const amount = Math.min(1, Math.hypot(input.x, input.y));
    if (amount < 0.05 && sliding) {
      dx = -Math.sin(yaw);
      dz = -Math.cos(yaw);
    }
    const len = Math.hypot(dx, dz);
    this.sprinting = input.sprint && input.y > 0.4 && !input.aiming && !this.crouched && !sliding;
    if (len > 0.05) {
      const top = (sliding ? 11 : this.crouched ? 3.4 : this.sprinting ? 8.6 : input.aiming ? 4 : 6.2) * (input.heavy ? 0.88 : 1) * (sliding ? 1 : Math.max(0.35, amount));
      const k = 1 - Math.exp(-dt * (this.grounded ? 13 : 4));
      this.vx += ((dx / len) * top - this.vx) * k;
      this.vz += ((dz / len) * top - this.vz) * k;
    } else {
      const k = Math.exp(-dt * (this.grounded ? 12 : 1.5));
      this.vx *= k;
      this.vz *= k;
    }

    const stuck = bodyCollides(this.x, this.z, this.y);
    this.slideAxis('x', this.vx * dt, stuck);
    this.slideAxis('z', this.vz * dt, stuck);
    this.fall(dt);

    const targetEye = sliding ? 0.95 : this.crouched ? PLAYER_CROUCH_EYE_HEIGHT : PLAYER_EYE_HEIGHT;
    this.eye += (targetEye - this.eye) * (1 - Math.exp(-15 * dt));
    this.dip *= Math.exp(-11 * dt);
  }

  private slideAxis(axis: 'x' | 'z', delta: number, stuck: boolean) {
    const nx = axis === 'x' ? this.x + delta : this.x;
    const nz = axis === 'z' ? this.z + delta : this.z;
    if (stuck || !bodyCollides(nx, nz, this.y)) {
      this.x = nx;
      this.z = nz;
      return;
    }
    // jumping at a low ledge climbs it
    if (!this.grounded) {
      const lift = this.y + 0.75;
      if (!bodyCollides(nx, nz, lift)) {
        const top = getFloorElevation(nx, nz, this.y + 1.15);
        if (top > this.y + 0.15 && top <= this.y + 1.15) {
          this.x = nx;
          this.z = nz;
          this.y = top;
          this.vy = 0;
          this.grounded = true;
          this.dip = -0.12;
          return;
        }
      }
    }
    if (axis === 'x') this.vx = 0;
    else this.vz = 0;
  }

  private fall(dt: number) {
    const floor = getFloorElevation(this.x, this.z, this.y);
    if (this.grounded && this.vy <= 0 && floor - this.y > -0.5) {
      this.y = floor;
      this.vy = 0;
      return;
    }
    const impact = this.vy;
    this.vy -= GRAVITY * dt;
    this.y += this.vy * dt;
    this.grounded = false;
    if (this.y <= floor) {
      this.y = floor;
      this.vy = 0;
      this.grounded = true;
      if (impact < -2.2) {
        this.dip = -Math.min(0.3, -impact * 0.03);
        this.landed = true;
      }
    }
  }
}
