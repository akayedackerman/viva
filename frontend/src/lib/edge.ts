/** The side menu's right edge: a voice line standing on its end. All sizes are in pixels. */

export interface Swell {
  y: number;
  /** 0 is flat, 1 is as loud as it gets. */
  loud: number;
}
export interface Ring {
  y: number;
  /** Seconds since the click. */
  age: number;
}

export const REACH = 26;
export const RING_S = 1.3;
const STEP = 7;

const near = (gap: number, wide: number) => Math.exp(-((gap / wide) ** 2));

/** How far the edge stands out at each point from top to bottom, never more than REACH. */
export function edge(height: number, seconds: number, page: Swell, pointer: Swell, rings: Ring[]): number[] {
  return Array.from({ length: Math.ceil(height / STEP) + 1 }, (_, i) => {
    const y = i * STEP;
    let out = 3 + 1.8 * Math.sin(seconds * 1.7 + y * 0.03);
    out += page.loud * near(y - page.y, 30) * (13 + 4 * Math.sin(seconds * 7 + y * 0.32));
    out += pointer.loud * near(y - pointer.y, 24) * (8 + 3 * Math.sin(seconds * 11 - y * 0.4));
    for (const r of rings) out += 13 * near(Math.abs(y - r.y) - r.age * 520, 22) * Math.max(0, 1 - r.age / RING_S);
    return Math.max(1, Math.min(REACH, out));
  });
}

/** A smooth line through the points. */
export function curve(points: number[]): string {
  let path = `M${(points[0] ?? 0).toFixed(1)},0`;
  for (let i = 1; i < points.length; i++) {
    const half = (i - 0.5) * STEP;
    path += `C${points[i - 1]!.toFixed(1)},${half} ${points[i]!.toFixed(1)},${half} ${points[i]!.toFixed(1)},${i * STEP}`;
  }
  return path;
}
