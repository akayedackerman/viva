import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { LangContext } from "../i18n";
import { Report } from "../screens/Report";
import type { Lang, Report as ReportData } from "../types";

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
});
afterEach(cleanup);

const comment = { en: "Clear.", zh: "清楚。" };
const base: ReportData = {
  id: "x", created: "2026-12-29T10:00:00+00:00", mode: "part2", variety: "uk", overall: 6,
  criteria: {
    fluency: { band: 6, reason: null, comment },
    vocabulary: { band: 7, reason: null, comment },
    grammar: { band: 5, reason: null, comment },
  },
  pronunciation: { score: 7.4, reason: null, unclear: [] },
  metrics: { words: 60, wpm: 120, long_pauses: 1, fillers: 0 },
  answers: [{ part: 2, question: "Describe a market.", text: "I like it.", duration_ms: 9000, envelope: [0, 1, 0] }],
  marks: [], corrections_checked: true, next_steps: [], answers_lost: 0, sample: false, simulated: false,
};
const show = (report: ReportData, lang: Lang = "en") =>
  render(<LangContext value={lang}><Report report={report} variety="uk" again={() => {}} /></LangContext>);

test.each(["en", "zh"] as const)("a missing band says not scored and why, never a number (%s)", (lang) => {
  const none = { band: null, reason: "engine_failed", comment: null };
  show({ ...base, overall: null, criteria: { ...base.criteria, grammar: none }, pronunciation: { score: null, reason: "model_missing", unclear: [] } }, lang);
  for (const part of ["grammar", "pronunciation"]) {
    const row = within(screen.getByTestId(part));
    expect(row.getByText(lang === "en" ? "Not scored" : "未评分")).toBeTruthy();
    expect(screen.getByTestId(part).textContent).not.toMatch(/\d/);
  }
  expect(screen.getAllByText(lang === "en" ? "Not scored" : "未评分")).toHaveLength(3);
});

test("a failed correction step is not shown as a perfect answer", () => {
  show({ ...base, corrections_checked: false });
  expect(screen.getByRole("note").textContent).toContain("mistakes may be missing");
});

test("pronunciation is out of ten and never called a band", () => {
  show(base);
  expect(screen.getByTestId("pronunciation").textContent).toContain("7.4 out of 10");
  expect(screen.getByTestId("fluency").textContent).toContain("6");
});
