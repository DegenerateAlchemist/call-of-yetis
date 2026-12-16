import { CAST } from '../../shared/looks';
import type { Gesture, Stance } from './Actor';

type P3 = [number, number, number];
type Who = keyof typeof CAST;

export interface Shot {
  t: number;
  from: P3;
  at: P3;
  /** where the camera has drifted to by the next cut */
  to?: P3;
  atTo?: P3;
  fov: number;
  fovTo?: number;
}

export type Cue =
  /** moved while the camera is elsewhere */
  | { t: number; who: Who; put: [number, number]; face: Who | [number, number] }
  | { t: number; who: Who; walk: Array<[number, number]>; speed?: number }
  | { t: number; who: Who; face: Who | [number, number] }
  | { t: number; who: Who; look: Who | P3 | null }
  | { t: number; who: Who; clip: Stance; gun?: boolean; loop?: boolean }
  | { t: number; who: Who; hand: Gesture | null }
  /** `voice` is the recording in public/assets/audio/film; see tools/voice */
  | { t: number; who: Who; say: string; for: number; voice?: string }
  | { t: number; tape: Who | 'boombox' | null }
  /** the tape falls out of someone's hand and lands here */
  | { t: number; drop: [number, number] }
  | { t: number; music: boolean }
  | { t: number; shake: number }
  | { t: number; avalanche: boolean }
  | { t: number; title: string; for: number };

export interface SceneScript {
  length: number;
  /** start position and heading target */
  cast: Partial<Record<Who, { at: [number, number]; face: Who | [number, number]; gun?: boolean }>>;
  shots: Shot[];
  cues: Cue[];
}

/** How Mogul stole the tape, what the mountain did about it, and why there are two teams. */
export const FILM: SceneScript = {
  length: 79.5,
  cast: {
    lofi: { at: [-0.5, 2.1], face: [1.4, 5] },
    flurry: { at: [-2.0, 2.0], face: 'puck' },
    biscuit: { at: [-1.5, 4.5], face: 'lofi' },
    puck: { at: [0.6, 5.0], face: 'lofi' },
    mogul: { at: [11.5, 8.2], face: [4, 5], gun: true },
    slush: { at: [12.9, 9.4], face: [4, 5], gun: true },
    drift: { at: [13.2, 7.4], face: [4, 5], gun: true },
    gondola: { at: [14.2, 8.7], face: [4, 5], gun: true },
  },
  shots: [
    { t: 0, from: [15, 10, 27], to: [9, 6.5, 19], at: [0, 4, 0], atTo: [0, 2.6, 1], fov: 48 },
    { t: 4.4, from: [4.4, 1.75, 9.2], to: [3.8, 1.7, 8.6], at: [-0.3, 1.2, 3.1], fov: 36 },
    { t: 7.2, from: [0.35, 1.6, 4.9], to: [0.2, 1.6, 4.5], at: [-0.45, 1.42, 2.1], fov: 32 },
    { t: 13.2, from: [-1.0, 1.7, 2.2], to: [-0.8, 1.68, 2.5], at: [0.5, 1.4, 4.9], fov: 36 },
    { t: 15.8, from: [3.9, 0.7, 9.0], to: [3.5, 0.85, 8.7], at: [9.2, 1.3, 7.6], atTo: [5.6, 1.35, 6.4], fov: 46 },
    { t: 19.2, from: [0.1, 1.6, 4.05], to: [0.25, 1.6, 3.8], at: [1.5, 1.4, 2.1], fov: 42 },
    { t: 24.6, from: [0.5, 1.6, 4.3], to: [0.2, 1.6, 4.1], at: [-1.95, 1.42, 2.0], fov: 34 },
    { t: 27.1, from: [-0.1, 1.65, 4.3], to: [0.1, 1.65, 4.0], at: [1.9, 1.4, 2.4], atTo: [3.2, 1.35, 5.0], fov: 38 },
    { t: 30.1, from: [-13, 7, 12], to: [-13.6, 6.6, 11], at: [-62, 38, -120], fov: 42 },
    // the drop
    { t: 34.4, from: [2.6, 1.6, 5.4], to: [2.8, 1.6, 5.5], at: [5.6, 1.35, 7.0], fov: 42 },
    { t: 36.4, from: [0.7, 1.55, 4.9], to: [0.5, 1.55, 4.3], at: [-0.5, 1.45, 2.1], fov: 34 },
    { t: 39.2, from: [2.9, 1.0, 5.6], to: [3.0, 0.9, 5.7], at: [5.5, 1.1, 6.95], fov: 50 },
    { t: 41, from: [5.3, 0.35, 4.3], to: [5.2, 0.5, 4.2], at: [4.1, 0.45, 5.9], atTo: [3.9, 1.05, 5.7], fov: 54 },
    { t: 43, from: [2.8, 1.7, 3.9], to: [2.4, 1.65, 3.6], at: [0.7, 1.3, 1.9], fov: 42 },
    { t: 45.3, from: [0.5, 1.6, 4.3], to: [0.3, 1.6, 4.1], at: [-1.95, 1.42, 2.0], fov: 34 },
    { t: 47.1, from: [2.4, 1.6, 3.4], to: [2.2, 1.55, 3.2], at: [0.6, 1.25, 1.4], fov: 38 },
    { t: 48.8, from: [-13, 7, 12], to: [-13.5, 7.5, 11.5], at: [-62, 38, -120], fov: 42 },
    // the challenge
    { t: 52, from: [0.2, 1.6, 2.7], to: [0.4, 1.58, 2.9], at: [2.0, 1.3, 4.7], fov: 40 },
    { t: 55, from: [0.6, 1.6, 4.9], to: [0.7, 1.6, 4.5], at: [0.65, 1.4, 1.75], fov: 34 },
    { t: 58.9, from: [0.1, 1.6, 3.0], to: [0.35, 1.6, 3.2], at: [2.05, 1.42, 4.75], fov: 38 },
    { t: 65.5, from: [0.4, 1.7, 1.2], to: [0.2, 1.68, 1.6], at: [-1.7, 1.4, 3.3], fov: 40 },
    { t: 70, from: [1.0, 1.6, 3.8], to: [0.95, 1.58, 3.5], at: [0.7, 1.5, 1.75], fov: 32 },
    { t: 73, from: [0.4, 3.4, 12.8], to: [0.4, 6.0, 17.5], at: [0.6, 1.5, 3], atTo: [0.2, 2.6, 1], fov: 46 },
  ],
  cues: [
    { t: 0, tape: 'boombox' }, { t: 0, music: true },
    { t: 0.6, title: 'The Last Tape', for: 3.3 },
    { t: 4.6, who: 'biscuit', say: 'Same song again, Lofi?', for: 2.5, voice: '01-biscuit' }, { t: 4.7, who: 'biscuit', hand: 'shrug' }, { t: 6.6, who: 'biscuit', hand: null },
    { t: 7.4, who: 'lofi', say: 'Same song every night. It keeps the snow asleep.', for: 5.8, voice: '02-lofi' },
    { t: 8.9, who: 'lofi', hand: 'point' }, { t: 8.9, who: 'lofi', look: [-50, 40, -120] }, { t: 10.7, who: 'lofi', hand: null }, { t: 10.7, who: 'lofi', look: 'puck' },
    { t: 13.4, who: 'puck', say: 'Asleep? Snow doesn’t sleep.', for: 2.6, voice: '03-puck' }, { t: 13.5, who: 'puck', hand: 'shrug' }, { t: 15.4, who: 'puck', hand: null },
    { t: 15.4, who: 'mogul', walk: [[9.5, 7.6], [2.4, 5.3], [1.75, 2.2]], speed: 2.9 },
    { t: 15.5, who: 'slush', walk: [[10.5, 8.4], [7.6, 8.0]], speed: 2.2 },
    { t: 15.4, who: 'drift', walk: [[10.6, 6.9], [7.4, 5.6]], speed: 2.3 },
    { t: 15.7, who: 'gondola', walk: [[11.4, 8], [8.2, 6.8]], speed: 2.2 },
    { t: 16.8, who: 'mogul', say: 'Party’s over.', for: 1.6, voice: '04-mogul' },
    { t: 17.4, who: 'lofi', face: 'mogul' }, { t: 17.4, who: 'puck', face: 'mogul' }, { t: 17.5, who: 'flurry', face: 'mogul' }, { t: 17.6, who: 'biscuit', face: 'mogul' },
    { t: 19.7, who: 'mogul', face: [0.6, 0.9] }, { t: 19.6, who: 'mogul', clip: 'Stand' }, { t: 19.8, who: 'mogul', hand: 'press' },
    { t: 20.4, tape: 'mogul' }, { t: 20.4, music: false }, { t: 20.6, who: 'mogul', hand: 'hold' }, { t: 20.7, who: 'mogul', face: 'lofi' }, { t: 20.6, who: 'lofi', face: 'mogul' },
    { t: 20.9, who: 'mogul', say: 'I run this mountain. I like it quiet.', for: 3.8, voice: '05-mogul' },
    { t: 24.7, who: 'flurry', say: 'Put it back, Mogul.', for: 2.4, voice: '06-flurry' }, { t: 24.8, who: 'flurry', hand: 'point' }, { t: 26.4, who: 'flurry', hand: null },
    { t: 27.3, who: 'mogul', say: 'Come and take it.', for: 1.5, voice: '07-mogul' }, { t: 28.5, who: 'mogul', hand: null }, { t: 28.6, who: 'mogul', walk: [[2.3, 5.2], [5.6, 7.0]], speed: 2.4 },
    { t: 28.1, avalanche: true }, { t: 30.1, shake: 0.6 }, { t: 31.9, shake: 0.9 },
    { t: 31.1, who: 'puck', say: 'Um. Lofi? The mountain is moving.', for: 3.5, voice: '08-puck' },

    { t: 33.7, who: 'mogul', face: [1, 4] }, { t: 33.7, who: 'drift', face: [-20, -20] }, { t: 33.7, who: 'gondola', face: [-20, -20] }, { t: 33.7, who: 'slush', face: [-20, -20] },
    { t: 34, who: 'mogul', hand: 'hold' }, { t: 34.4, shake: 0.5 },
    { t: 34.6, who: 'mogul', say: 'What is that?', for: 1.5, voice: '09-mogul' },
    { t: 36, who: 'lofi', face: [1.4, 6] },
    { t: 36.7, who: 'lofi', say: 'That’s what quiet sounds like.', for: 2, voice: '10-lofi' },
    { t: 39.3, shake: 1.7 }, { t: 39.4, who: 'mogul', hand: 'cheer' }, { t: 39.4, who: 'drift', hand: 'shrug' }, { t: 39.55, drop: [4.35, 5.95] }, { t: 40, who: 'mogul', look: [4.35, 0, 5.95] },
    { t: 40.9, who: 'puck', walk: [[3.95, 5.7]], speed: 4.6 }, { t: 40.8, who: 'mogul', hand: null }, { t: 40.8, who: 'drift', hand: null },
    { t: 41.7, who: 'puck', clip: 'Idle_Crouching_Aiming' }, { t: 41.8, who: 'puck', hand: 'reach' }, { t: 42.3, tape: 'puck' }, { t: 42.5, who: 'puck', clip: 'Stand' }, { t: 42.4, who: 'puck', hand: 'hold' }, { t: 42.55, who: 'puck', walk: [[1.9, 4.9], [0.85, 1.95]], speed: 5 },
    { t: 43, shake: 0.9 }, { t: 43.9, who: 'puck', face: [0.6, 0.6] },
    { t: 43.6, who: 'puck', say: 'Which way up?!', for: 1.9, voice: '11-puck' },
    { t: 45.2, who: 'flurry', face: 'puck' }, { t: 45.4, who: 'flurry', say: 'Just press play!', for: 2.1, voice: '12-flurry' }, { t: 45.4, who: 'flurry', hand: 'point' }, { t: 47.1, who: 'flurry', hand: null },
    { t: 47.1, who: 'puck', hand: 'press' }, { t: 47.6, tape: 'boombox' }, { t: 47.7, music: true }, { t: 48.1, avalanche: false },

    { t: 48.9, who: 'puck', hand: null }, { t: 48.9, who: 'puck', put: [-1.2, 5.1], face: [0.7, 1.75] }, { t: 48.9, who: 'lofi', put: [0.7, 1.75], face: [2.0, 4.7] },
    { t: 48.9, who: 'flurry', put: [-1.6, 2.9], face: [2.0, 4.7] }, { t: 48.9, who: 'biscuit', put: [-2.8, 4.3], face: [2.0, 4.7] },
    { t: 48.9, who: 'mogul', put: [2.0, 4.7], face: [0.7, 1.75] }, { t: 48.9, who: 'slush', put: [3.3, 6.1], face: [0.7, 1.75] },
    { t: 48.9, who: 'drift', put: [4.6, 5.2], face: [0.7, 1.75] }, { t: 48.9, who: 'gondola', put: [2.2, 6.9], face: [0.7, 1.75] },
    { t: 49, who: 'drift', clip: 'Stand' }, { t: 49, who: 'gondola', clip: 'Stand' }, { t: 49, who: 'mogul', clip: 'Stand' },
    { t: 49.2, who: 'puck', say: 'It stopped. It really stopped.', for: 2.2, voice: '13-puck' },
    { t: 52, who: 'mogul', look: [1.5, 0.5, 3.7] }, { t: 54.2, who: 'mogul', look: 'lofi' },
    { t: 52.3, who: 'mogul', say: 'All that for one song.', for: 3, voice: '14-mogul' },
    { t: 55.2, who: 'lofi', say: 'It’s a good song. Stay and listen.', for: 3.9, voice: '15-lofi' }, { t: 56.4, who: 'lofi', hand: 'offer' }, { t: 58.2, who: 'lofi', hand: null },
    { t: 58.7, who: 'mogul', clip: 'Stand' }, { t: 59, who: 'mogul', hand: 'no' },
    { t: 59.3, who: 'mogul', say: 'No. Tomorrow. Your four, my four.', for: 3.3, voice: '16-mogul' }, { t: 60.5, who: 'mogul', hand: 'point' }, { t: 62.5, who: 'mogul', hand: 'akimbo' },
    { t: 62.7, who: 'mogul', say: 'Winner picks the music.', for: 1.9, voice: '17-mogul' },
    { t: 65.7, who: 'flurry', say: 'Two sides, swap at twenty, first to forty?', for: 4.3, voice: '18-flurry' }, { t: 66.9, who: 'flurry', hand: 'shrug' }, { t: 68.7, who: 'flurry', hand: null },
    { t: 70.3, who: 'lofi', say: 'Bring your own tape.', for: 1.7, voice: '19-lofi' },
    { t: 72.4, who: 'mogul', hand: null },
    { t: 72.8, who: 'lofi', walk: [[-0.3, 3.6]], speed: 1.6 }, { t: 72.8, who: 'flurry', face: [6, 4.5] }, { t: 72.8, who: 'biscuit', face: [6, 4.5] }, { t: 72.8, who: 'puck', face: [6, 5] },
    { t: 74.4, who: 'lofi', face: [6, 4.8] },
    { t: 73.6, who: 'biscuit', say: 'I’m bringing snacks.', for: 2.5, voice: '20-biscuit' }, { t: 74.2, who: 'puck', hand: 'cheer' }, { t: 76.6, who: 'puck', hand: null },
    { t: 76, title: '{mode}', for: 3.5 },
  ],
};
