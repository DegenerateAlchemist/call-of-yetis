export type WeaponId = 'ar' | 'sniper';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  blurb: string;
  damage: number;
  headshotMultiplier: number;
  range: number;
  fireRateMs: number;
  reloadMs: number;
  maxAmmo: number;
  adsFov: number;
  recoilKick: number;
  /** half-angle in radians when firing from the hip, standing still */
  hipSpread: number;
  automatic: boolean;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  ar: {
    id: 'ar',
    name: 'Ridgeline',
    blurb: 'Automatic. Good anywhere.',
    damage: 17,
    headshotMultiplier: 1.6,
    range: 90,
    fireRateMs: 110,
    reloadMs: 1850,
    maxAmmo: 30,
    adsFov: 48,
    recoilKick: 0.02,
    hipSpread: 0.012,
    automatic: true,
  },
  sniper: {
    id: 'sniper',
    name: 'Long Drop',
    blurb: 'One shot at a time. Aim for the head.',
    damage: 50,
    headshotMultiplier: 2,
    range: 130,
    fireRateMs: 850,
    reloadMs: 2100,
    maxAmmo: 5,
    adsFov: 20,
    recoilKick: 0.075,
    hipSpread: 0.035,
    automatic: false,
  },
};
