/** The voice line: one ribbon, thick where there is speech and a thread where there is silence. */
export function ribbon(levels: ArrayLike<number>, width: number, height: number): string {
  const middle = height / 2;
  const last = levels.length - 1;
  if (last < 1) return "";
  const x = (i: number) => ((i * width) / last).toFixed(1);
  const y = (i: number, side: number) => (middle + side * Math.max(1.2, Math.min(1, levels[i] ?? 0) * middle)).toFixed(1);
  let path = `M0,${y(0, -1)}`;
  for (let i = 1; i <= last; i++) {
    const c = (((i - 0.5) * width) / last).toFixed(1);
    path += `C${c},${y(i - 1, -1)} ${c},${y(i, -1)} ${x(i)},${y(i, -1)}`;
  }
  path += `L${x(last)},${y(last, 1)}`;
  for (let i = last - 1; i >= 0; i--) {
    const c = (((i + 0.5) * width) / last).toFixed(1);
    path += `C${c},${y(i + 1, 1)} ${c},${y(i, 1)} ${x(i)},${y(i, 1)}`;
  }
  return path + "Z";
}

/** A still speech-like line for the home page. */
export function drawnSpeech(points: number, seed: number, pauses: [number, number][]): number[] {
  let state = seed;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: points }, (_, i) => {
    const at = i / points;
    if (pauses.some(([a, b]) => at > a && at < b)) return 0.025;
    return 0.16 + 0.84 * Math.abs(Math.sin(i * 0.37 + seed)) * (0.35 + 0.65 * random()) * (0.55 + 0.45 * Math.sin(i * 0.09));
  });
}

/** Loudness of 16-bit sound, stretched so ordinary speech fills the line. */
export function loudness(pcm: Int16Array): number {
  let sum = 0;
  for (const v of pcm) sum += v * v;
  return Math.min(1, Math.sqrt(sum / Math.max(1, pcm.length)) / 5000);
}
