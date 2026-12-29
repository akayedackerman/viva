import { expect, test } from "vitest";

const files = import.meta.glob<string>("../*.css", { query: "?raw", import: "default", eager: true });

/** The class names that a style file gives a look of their own. */
function own(css: string): Set<string> {
  const names = new Set<string>();
  for (const [, selectors] of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(?:^|[{}])\s*([^{}@]+)\{/g)) {
    for (const part of selectors!.split(",")) {
      const found = /^\.([\w-]+)$/.exec(part.trim());
      if (found) names.add(found[1]!);
    }
  }
  return names;
}

test("pages that load their own styles do not restyle the rest of the app", () => {
  const of = (name: string) => own(files[`../${name}.css`]!);
  const shared = new Set([...of("theme"), ...of("pages")]);
  expect(shared.size).toBeGreaterThan(100);
  expect([...of("pronunciation"), ...of("test")].filter((name) => shared.has(name))).toEqual([]);
});
