import { PointLight } from '@babylonjs/core/Lights/pointLight';
import type { Observer } from '@babylonjs/core/Misc/observable';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { CAST } from '../../shared/looks';
import { Yeti } from '../actors/Yeti';
import type { GameAssets } from '../core/assets';
import { fresh } from '../core/fresh';
import { soundFX } from '../sound';
import type { Environment } from '../world/Environment';
import { Actor } from './Actor';
import type { SceneScript, Shot } from './script';
import { createTape } from './tape';

type Who = keyof typeof CAST;
const voiceFile = (name: string) => fresh(`/assets/audio/film/${name}.mp3`);
export interface Caption {
  who: number | null;
  text: string;
  title: boolean;
}

/** Acts out one scene in the live world: cast, camera, captions and sound, all from a script. */
export class ScenePlayer {
  private readonly cast = new Map<Who, Actor>();
  private readonly tape: TransformNode;
  /** soft light from beside the camera, so faces read under the deck */
  private readonly fill: PointLight;
  private readonly observer: Observer<Scene> | null;
  private last = 0;
  private readonly cues: SceneScript['cues'];
  private t = 0;
  private dt = 0;
  private captionUntil = 0;
  private captioned = false;
  private speaker: Who | null = null;
  private done = false;
  private readonly upright = window.matchMedia('(orientation: portrait) and (pointer: coarse)');

  constructor(
    private readonly script: SceneScript,
    private readonly scene: Scene,
    assets: GameAssets,
    env: Environment,
    private readonly world: { shake(power: number): void; avalanche(on: boolean): void; aim(from: Vector3, at: Vector3, fov: number): void },
    /** goes on the last title card */
    private readonly mode: string,
    private readonly onCaption: (c: Caption | null) => void,
    private readonly onEnd: () => void,
  ) {
    this.cues = [...this.script.cues].sort((a, b) => a.t - b.t);
    for (const [who, c] of Object.entries(this.script.cast) as Array<[Who, NonNullable<SceneScript['cast'][Who]>]>) {
      const to = typeof c.face === 'string' ? this.script.cast[c.face]!.at : c.face;
      const yeti = new Yeti(assets, CAST[who], who === 'slush' ? 'sniper' : 'ar', scene);
      yeti.setOutline(4);
      yeti.meshes.forEach((m) => env.castShadow(m));
      this.cast.set(who, new Actor(yeti, c.at, Math.atan2(to[0] - c.at[0], to[1] - c.at[1]), !!c.gun));
    }
    soundFX.load(this.cues.flatMap((c) => ('voice' in c && c.voice ? [voiceFile(c.voice)] : [])));
    this.fill = new PointLight('sceneFill', Vector3.Zero(), scene);
    this.fill.intensity = 14;
    this.fill.range = 11;
    this.fill.specular = Color3.Black();
    this.fill.diffuse = new Color3(1, 0.93, 0.84);
    this.tape = createTape(scene);
    this.tape.setEnabled(false);
    world.avalanche(false);
    this.observer = scene.onAfterAnimationsObservable.add(() => {
      for (const a of this.cast.values()) a.pose(this.t, this.dt);
    });
  }

  private spot(at: Who | [number, number] | [number, number, number]): Vector3 {
    if (typeof at === 'string') return this.cast.get(at)!.head;
    return at.length === 3 ? new Vector3(...at) : new Vector3(at[0], 1.6, at[1]);
  }

  private hold(at: Who | 'boombox' | null) {
    this.tape.setEnabled(at !== null);
    if (at === null) return;
    if (at === 'boombox') {
      this.tape.parent = null;
      this.tape.position.set(0, 1.2, 0.86);
      this.tape.rotationQuaternion = Quaternion.RotationYawPitchRoll(0, -0.35, 0);
    } else {
      this.tape.parent = this.cast.get(at)!.hand;
      this.tape.position.set(0.02, -0.17, 0.07);
      this.tape.rotationQuaternion = Quaternion.RotationYawPitchRoll(0, 0, 0.1);
    }
  }

  /** Seconds since the tape left a hand, while it is falling. */
  private fall: { at: number; from: Vector3; to: Vector3 } | null = null;

  private run(c: SceneScript['cues'][number]) {
    if ('tape' in c) {
      this.fall = null;
      this.hold(c.tape);
    } else if ('drop' in c) {
      const from = this.tape.getAbsolutePosition().clone();
      this.tape.parent = null;
      this.fall = { at: c.t, from, to: new Vector3(c.drop[0], 0.05, c.drop[1]) };
    }
    else if ('music' in c) c.music ? soundFX.setBoombox(5) : soundFX.stopTape();
    else if ('shake' in c) this.world.shake(c.shake);
    else if ('avalanche' in c) this.world.avalanche(c.avalanche);
    else if ('title' in c) this.caption({ who: null, text: c.title.replace('{mode}', this.mode), title: true }, c.for);
    else {
      const a = this.cast.get(c.who)!;
      if ('put' in c) a.put(c.put, this.spot(c.face));
      else if ('walk' in c) a.walk(c.walk.map(([x, z]) => new Vector3(x, 0, z)), c.speed ?? 1.8);
      else if ('face' in c) a.face(this.spot(c.face));
      else if ('look' in c) a.look(c.look === null ? null : this.spot(c.look));
      else if ('clip' in c) a.setClip(c.clip, !!c.gun, c.loop !== false);
      else if ('hand' in c) a.act(c.hand);
      else {
        this.speaker = c.who;
        this.caption({ who: CAST[c.who], text: c.say, title: false }, c.for);
        const recorded = !!c.voice && soundFX.voice(voiceFile(c.voice));
        if (!recorded) soundFX.speak(CAST[c.who], c.say, c.for);
        a.say(c.t + c.for, recorded);
        // everyone turns to whoever is talking
        for (const [who, other] of this.cast) if (who !== c.who) other.look(a.head);
      }
    }
  }

  private caption(c: Caption, seconds: number) {
    this.captioned = true;
    this.captionUntil = this.t + seconds;
    this.onCaption(c);
  }

  /** Call once per frame, before rendering. */
  update(now: number) {
    if (this.done) return;
    // a phone held upright shows "turn your phone", so the film waits
    if (this.upright.matches) return void (this.last = now);
    // the clock starts with the first frame drawn and waits out hiccups, so nobody misses a line
    const t = this.t + (this.last ? Math.min(0.25, (now - this.last) / 1000) : 0);
    this.last = now;
    // slow machines take short steps through the action and still hit every cue
    this.dt = Math.min(0.1, t - this.t);
    const steps = Math.max(1, Math.min(40, Math.ceil((t - this.t) / 0.1)));
    for (let i = 1; i <= steps; i++) {
      const at = this.t + (t - this.t) * (i / steps);
      while (this.cues.length && this.cues[0].t <= at) this.run(this.cues.shift()!);
      for (const a of this.cast.values()) a.move((t - this.t) / steps);
    }
    this.t = t;
    if (this.fall) {
      const { at, from, to } = this.fall, u = Math.min(1, (t - at) / 0.75);
      this.tape.position.copyFrom(Vector3.Lerp(from, to, u));
      this.tape.position.y = from.y + (to.y - from.y) * u * u + Math.sin(u * Math.PI) * 0.35;
      this.tape.rotationQuaternion = Quaternion.RotationYawPitchRoll(u * 5, -Math.PI / 2 * u, (1 - u) * 6);
    }
    if (this.captioned && t > this.captionUntil) {
      this.captioned = false;
      this.speaker = null;
      this.onCaption(null);
    }
    if (this.speaker) for (const [who, a] of this.cast) if (who !== this.speaker && this.cast.get(this.speaker)) a.look(this.cast.get(this.speaker)!.head);
    this.camera(t);
    if (t >= this.script.length) {
      this.done = true;
      this.onEnd();
    }
  }

  private camera(t: number) {
    const { shots } = this.script;
    let i = shots.length - 1;
    while (i > 0 && shots[i].t > t) i--;
    const s: Shot = shots[i], end = shots[i + 1]?.t ?? this.script.length, u = Math.min(1, (t - s.t) / (end - s.t)), e = u * u * (3 - 2 * u) * 0.6 + u * 0.4;
    const v = (a: [number, number, number], b = a) => Vector3.Lerp(new Vector3(...a), new Vector3(...b), e);
    this.fill.position.copyFrom(v(s.from, s.to)).addInPlaceFromFloats(0, 0.7, 0);
    this.world.aim(v(s.from, s.to), v(s.at, s.atTo), s.fov + ((s.fovTo ?? s.fov) - s.fov) * e);
  }

  dispose() {
    this.done = true;
    this.scene.onAfterAnimationsObservable.remove(this.observer);
    this.tape.dispose();
    this.fill.dispose();
    for (const a of this.cast.values()) a.dispose();
    this.cast.clear();
    this.world.avalanche(false);
    this.onCaption(null);
    soundFX.hush();
    soundFX.setBoombox(null);
  }
}
