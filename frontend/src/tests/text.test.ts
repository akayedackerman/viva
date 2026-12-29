import { expect, test } from "vitest";
import { TEXT, translate } from "../i18n";

const chinese = /[\u4e00-\u9fff]/;
const sameInBoth = new Set(["shouldSay", "comma", "colon", "outOf10"]);

test("every text exists in both languages, with the same blanks to fill", () => {
  for (const [key, [en, zh]] of Object.entries(TEXT)) {
    expect(en.trim(), key).not.toBe("");
    expect(zh.trim(), key).not.toBe("");
    const words = /\p{L}/u.test(zh.replace(/\{\w+\}/g, "")); // "{n} / 5" needs no Chinese
    if (words && !sameInBoth.has(key)) expect(chinese.test(en) || chinese.test(zh), key).toBe(true);
    const blanks = (s: string) => [...s.matchAll(/\{\w+\}/g)].map(String).sort();
    expect(blanks(zh), key).toEqual(blanks(en));
  }
});

test("blanks are filled", () => {
  expect(translate("en")("minutes", { n: 5 })).toBe("5 min");
});

test("no two texts share a name, or one would quietly replace the other", () => {
  const files = import.meta.glob<string>(["../i18n.ts", "../texts/*.ts"], { query: "?raw", import: "default", eager: true });
  const names = Object.values(files).flatMap((file) => [...file.matchAll(/(?:^|[,{])\s*(\w+): \["/gm)].map((m) => m[1]!));
  expect(names.length).toBeGreaterThanOrEqual(Object.keys(TEXT).length);
  expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
});
