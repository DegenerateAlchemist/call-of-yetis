import { Color3 } from '@babylonjs/core/Maths/math.color';

/** Colours are authored in sRGB hex and used linear by the PBR materials. */
export const linear = (hex: string) => Color3.FromHexString(hex).toLinearSpace();

export const INK = '#17191C';
export const LAMP = '#FFC02E';

/** Colour of far air. Matches the horizon painted by tools/textures/bake.py. */
export const HAZE = '#CDC5D3';

export const PAINT = {
  snow: '#E4E8F0',
  snowPath: '#B7C2D3',
  snowShade: '#B4C0D4',
  cedar: '#A65F33',
  cedarDark: '#6E3B20',
  larch: '#C08A54',
  larchDark: '#7E5632',
  red: '#C4302B',
  spruce: '#1E5A4A',
  teal: '#1FA592',
  cream: '#EFE3CB',
  lamp: LAMP,
  mustard: '#DE9B26',
  plum: '#9A84A8',
  plumDark: '#6A567C',
  stone: '#A29DA6',
  stoneDark: '#7D7884',
  steel: '#8A919C',
  steelDark: '#5C626D',
  navy: '#23405F',
  ice: '#A9DCEC',
  iceDeep: '#7DBAD2',
  rock: '#928B96',
  rockDark: '#78727F',
  pine: '#24594B',
  pineDark: '#184038',
  ink: INK,
  rubber: '#22262D',
} as const;

export type Paint = keyof typeof PAINT;
