export interface InputActions {
  jump(): void;
  reload(): void;
  crouch(): void;
  aim(on: boolean): void;
  toggleAim(): void;
  weapon(slot: 'ar' | 'sniper' | 'next'): void;
  lockChanged(locked: boolean): void;
}

/** Keyboard, mouse, touch and gamepad, reduced to a stick, a look delta and a trigger. */
export class Input {
  locked = false;
  trigger = false;
  lookX = 0;
  lookY = 0;
  private readonly keys = new Set<string>();
  private touchX = 0;
  private touchY = 0;
  private padX = 0;
  private padY = 0;
  private padSprint = false;
  private padFire = false;
  private padAim = false;
  private readonly padPrev = new Map<number, boolean>();
  private readonly abort = new AbortController();
  private touchMode = false;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly act: InputActions) {
    const { signal } = this.abort;
    window.addEventListener('keydown', this.onKeyDown, { signal });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code), { signal });
    window.addEventListener('blur', () => this.release(), { signal });
    document.addEventListener('pointerlockchange', () => {
      if (!this.touchMode) this.setLocked(document.pointerLockElement === canvas);
    }, { signal });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked || this.touchMode) return;
      this.lookX += e.movementX;
      this.lookY += e.movementY;
    }, { signal });
    window.addEventListener('mousedown', (e) => {
      if (!this.locked || this.touchMode) return;
      if (e.button === 0) this.trigger = true;
      if (e.button === 2) this.act.aim(true);
    }, { signal });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.trigger = false;
      if (e.button === 2 && this.locked) this.act.aim(false);
    }, { signal });
    window.addEventListener('wheel', () => this.locked && this.act.weapon('next'), { signal, passive: true });
    window.addEventListener('contextmenu', (e) => this.locked && e.preventDefault(), { signal });
  }

  /** right, forward */
  get stick(): [number, number] {
    const k = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    const x = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + this.touchX + this.padX;
    const y = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') + this.touchY + this.padY;
    return [Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y))];
  }

  get sprint() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.padSprint || (this.touchY > 0.75 && this.touchMode);
  }

  /** Polls the first connected standard gamepad each frame (Left stick move, Right stick look, R2 fire, L2 aim, A jump, B crouch, X reload, Y swap, L3 sprint). */
  pollGamepad(dt: number) {
    if (!this.locked || typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    let pad: Gamepad | null = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i]!.connected) { pad = pads[i]; break; }
    }
    if (!pad) {
      if (this.padFire) { this.padFire = false; this.trigger = false; }
      if (this.padAim) { this.padAim = false; this.act.aim(false); }
      this.padX = this.padY = 0;
      this.padSprint = false;
      return;
    }

    const dead = (v: number, dz = 0.16) => {
      const a = Math.abs(v);
      return a <= dz ? 0 : Math.sign(v) * Math.pow((a - dz) / (1 - dz), 1.35);
    };
    const btn = (idx: number) => {
      const b = pad!.buttons[idx];
      return !!b && (b.pressed || b.value > 0.35);
    };
    const edge = (idx: number) => {
      const down = btn(idx);
      const was = this.padPrev.get(idx) ?? false;
      this.padPrev.set(idx, down);
      return down && !was;
    };

    const lx = dead(pad.axes[0] ?? 0);
    const ly = dead(-(pad.axes[1] ?? 0));
    this.padX = lx;
    this.padY = ly;
    this.padSprint = btn(10) || ly > 0.85;

    const rx = dead(pad.axes[2] ?? 0, 0.14);
    const ry = dead(pad.axes[3] ?? 0, 0.14);
    if (rx || ry) {
      const speed = 1350 * dt;
      this.lookX += rx * speed;
      this.lookY += ry * speed;
    }

    const fireNow = btn(7);
    if (fireNow !== this.padFire) {
      this.padFire = fireNow;
      this.trigger = fireNow;
    }
    const aimNow = btn(6);
    if (aimNow !== this.padAim) {
      this.padAim = aimNow;
      this.act.aim(aimNow);
    }

    if (edge(0)) this.act.jump();
    if (edge(1)) this.act.crouch();
    if (edge(2)) this.act.reload();
    if (edge(3) || edge(5) || edge(4)) this.act.weapon('next');
    if (edge(9)) this.free();
  }

  capture() {
    if (this.touchMode || !this.canvas.requestPointerLock) return this.enableTouch();
    try {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      // browsers refuse a new lock for about a second after Escape; the pause sheet simply stays up
      p?.catch?.(() => {});
    } catch {
      this.enableTouch();
    }
  }

  enableTouch() {
    this.touchMode = true;
    (screen.orientation as { lock?: (o: string) => Promise<void> } | undefined)?.lock?.('landscape')?.catch?.(() => {});
    this.setLocked(true);
  }

  free() {
    if (document.pointerLockElement) document.exitPointerLock();
    this.setLocked(false);
  }

  setTouchStick(x: number, y: number) {
    this.touchX = x;
    this.touchY = y;
  }

  addTouchLook(dx: number, dy: number) {
    if (!this.locked) return;
    const boost = 3.6 * (1 + Math.min(1.1, Math.hypot(dx, dy) * 0.03));
    this.lookX += dx * boost;
    this.lookY += dy * boost;
  }

  private setLocked(locked: boolean) {
    if (locked === this.locked) return;
    this.locked = locked;
    if (!locked) this.release();
    this.act.lockChanged(locked);
  }

  private release() {
    this.keys.clear();
    this.trigger = false;
    this.touchX = this.touchY = 0;
    this.padX = this.padY = 0;
    this.padSprint = false;
    this.padFire = false;
    this.padAim = false;
    this.padPrev.clear();
    this.act.aim(false);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (!this.locked) return;
    if (e.code.startsWith('Arrow') || e.code === 'Space' || e.code === 'Tab') e.preventDefault();
    this.keys.add(e.code);
    if (e.repeat) return;
    if (e.code === 'Space') this.act.jump();
    else if (e.code === 'KeyR') this.act.reload();
    else if (e.code === 'KeyC') this.act.crouch();
    else if (e.code === 'KeyQ') this.act.toggleAim();
    else if (e.code === 'Digit1') this.act.weapon('ar');
    else if (e.code === 'Digit2') this.act.weapon('sniper');
  };

  dispose() {
    this.abort.abort();
  }
}
