/** Text to MIST and back, one billion to a SUI, without ever going through a float. */
export function toMist(text: string): bigint {
  const parts = /^(\d{1,9})(?:[.,](\d{1,9}))?$/.exec(text.trim());
  const mist = parts ? BigInt(parts[1] + (parts[2] ?? '').padEnd(9, '0')) : 0n;
  if (mist === 0n) throw new Error('Write an amount like 1 or 0.5.');
  return mist;
}

export function toSui(mist: bigint, places = 4): string {
  const digits = mist.toString().padStart(10, '0');
  return `${digits.slice(0, -9)}.${digits.slice(-9, -9 + places)}`.replace(/\.?0+$/, '') || '0';
}
