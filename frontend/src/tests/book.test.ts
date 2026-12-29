import { expect, test } from "vitest";
import { cover } from "../lib/book";

const BOOKS = Array.from({ length: 21 }, (_, i) => i + 1);
const lab = (book: number) => {
  const { l, c, h } = cover(book);
  return [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)] as const;
};
/** Linear red, green and blue of an OKLab colour, cut to what a screen can show. */
function light(book: number): number {
  const [l, a, b] = lab(book);
  const [x, y, z] = [l + 0.3963 * a + 0.2158 * b, l - 0.1056 * a - 0.0639 * b, l - 0.0895 * a - 1.2915 * b].map((v) => v ** 3) as [number, number, number];
  const rgb = [4.0767 * x - 3.3077 * y + 0.231 * z, -1.2684 * x + 2.6098 * y - 0.3413 * z, -0.0042 * x - 0.7034 * y + 1.7076 * z].map((v) => Math.min(1, Math.max(0, v)));
  return 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!;
}

test("white text is readable on every cover", () => {
  for (const book of BOOKS) expect(1.05 / (light(book) + 0.05), `book ${book}`).toBeGreaterThan(4.5);
});

test("no two covers look the same, and neighbours differ clearly", () => {
  const far = (a: number, b: number) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]!));
  for (const a of BOOKS) for (const b of BOOKS) if (a < b) expect(far(a, b), `${a} and ${b}`).toBeGreaterThan(b - a === 1 ? 0.15 : 0.025);
});
