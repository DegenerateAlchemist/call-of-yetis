/** Index order is the network id. File names match public/assets/models/yeti/<file>.glb, baked by tools/yeti. */
export interface YetiLook {
  file: string;
  name: string;
  /** flat colour used for swatches, map arrows and name tags */
  color: string;
}

export const LOOKS: YetiLook[] = [
  { file: 'lofi', name: 'Lofi', color: '#5C8DC4' },
  { file: 'flurry', name: 'Flurry', color: '#E8542A' },
  { file: 'biscuit', name: 'Biscuit', color: '#1D9B77' },
  { file: 'mogul', name: 'Mogul', color: '#2B3F66' },
  { file: 'gondola', name: 'Gondola', color: '#D97B28' },
  { file: 'slush', name: 'Slush', color: '#8A5FD6' },
  { file: 'puck', name: 'Puck', color: '#E86A9E' },
  { file: 'drift', name: 'Drift', color: '#2F6FD0' },
];

/** Who is who. Lofi and his friends stand against Mogul's crew, in the film and in frontline. */
export const CAST = { lofi: 0, flurry: 1, biscuit: 2, mogul: 3, gondola: 4, slush: 5, puck: 6, drift: 7 } as const;
export const FRIENDS: number[] = [CAST.flurry, CAST.biscuit, CAST.puck];

export const clampLook = (look: unknown) => (Number.isInteger(look) && LOOKS[look as number] ? (look as number) : 0);
