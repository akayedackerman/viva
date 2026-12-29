/** Moves marks apart so that none hides another. Positions and the gap are in percent, and the order is kept. */
export function spread(wanted: number[], gap: number): number[] {
  const order = wanted.map((_, i) => i).sort((a, b) => wanted[a]! - wanted[b]! || a - b);
  const space = Math.min(gap, 100 / Math.max(1, wanted.length - 1));
  const at = order.map((i) => Math.min(100, Math.max(0, wanted[i]!)));
  for (let k = 1; k < at.length; k++) at[k] = Math.max(at[k]!, at[k - 1]! + space);
  if (at.length) at[at.length - 1] = Math.min(100, at[at.length - 1]!);
  for (let k = at.length - 2; k >= 0; k--) at[k] = Math.min(at[k]!, at[k + 1]! - space);
  const out = new Array<number>(wanted.length);
  order.forEach((i, k) => (out[i] = Math.max(0, at[k]!)));
  return out;
}
