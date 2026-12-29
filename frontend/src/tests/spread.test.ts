import { expect, test } from "vitest";
import { spread } from "../lib/spread";

test("marks that are far apart stay where they are", () => {
  expect(spread([10, 50, 90], 5)).toEqual([10, 50, 90]);
});

test.each([[[100, 100, 100]], [[0, 0, 0]], [[50, 49, 50.5, 97, 99]], [[140, 20]]])("no mark hides another: %j", (wanted) => {
  const out = spread(wanted, 5);
  const sorted = [...out].sort((a, b) => a - b);
  sorted.slice(1).forEach((v, i) => expect(v - sorted[i]!).toBeGreaterThan(4.99));
  expect(sorted[0]).toBeGreaterThanOrEqual(0);
  expect(sorted.at(-1)).toBeLessThanOrEqual(100);
});

test("many marks still fit on the line", () => {
  const out = spread(new Array(40).fill(80), 5);
  expect(Math.max(...out)).toBeLessThanOrEqual(100);
  expect(new Set(out.map((v) => v.toFixed(2))).size).toBe(40);
});
