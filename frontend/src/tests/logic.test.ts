import { expect, test } from "vitest";
import { shade } from "../components/Charts";
import { cheerFor } from "../lib/cheer";
import { suggest, weakest } from "../lib/suggest";
import { compare } from "../lib/voice";
import { strength } from "../screens/Auth";
import { greeting, welcome } from "../screens/Home";
import { rowsOf } from "../screens/Results";
import { cut, join, sentenceAt } from "../test/marks";
import { apart, steps } from "../test/TaskChart";
import { countWords } from "../test/Test";
import { translate } from "../i18n";
import type { PaperResult, Result, Skill, Summary, Waiting } from "../types";

const score = (quality: number) => ({ at: "2026-12-29T08:00:00+00:00", quality });
function summary(change: Partial<Summary> = {}, scores: Partial<Record<Skill, number[]>> = {}): Summary {
  const skill = (s: Skill) => ({ minutes: 0, scores: (scores[s] ?? []).map(score) });
  return {
    guest: false, today: "2026-12-29", cards_due: 0, goals: [], streak: { days: 0, best: 0, shields: 0, today: false },
    minutes: { today: 0, week: 0, all: 50, days: [] }, prefs: { exam_date: null, daily_minutes: 20 },
    skills: { listening: skill("listening"), reading: skill("reading"), writing: skill("writing"), speaking: skill("speaking") },
    ...change,
  } as unknown as Summary;
}

test("an unfinished paper comes first, then the streak, and never more than three ideas", () => {
  const open = [{ key: "mock-15-1-reading", title: "Cambridge IELTS 15 · Test 1", skill: "reading" }] as Waiting[];
  const ideas = suggest(summary({ cards_due: 4, streak: { days: 6, best: 6, shields: 0, today: false } }, { reading: [0.4], writing: [0.8] }), open);
  expect(ideas.map((i) => i.id)).toEqual(["continue", "streak", "cards"]);
});

test("the weakest skill needs two skills to compare, and a real difference", () => {
  expect(weakest(summary({}, { reading: [0.2] }))).toBeNull();
  expect(weakest(summary({}, { reading: [0.5], writing: [0.5] }))).toBeNull();
  expect(weakest(summary({}, { reading: [0.9, 0.9], writing: [0.5] }))).toBe("writing");
});

test("the welcome fits what the learner last did", () => {
  const with_ = (day: string | null, today = 0) => welcome(summary({ minutes: { today, week: 0, all: 9, days: day ? [{ day, reading: 9 }] : [{ day: "2026-12-29" }] } }));
  expect(with_(null).text).toBe("welcomeNew");
  expect(with_("2026-12-10")).toEqual({ text: "welcomeLong", values: { n: 19 } });
  expect(with_("2026-12-26").text).toBe("welcomeBack");
  expect(with_("2026-12-29", 5)).toEqual({ text: "welcomeMore", values: { n: 15 } });
  expect(with_("2026-12-29", 25).text).toBe("welcomeDone");
  expect([3, 8, 14, 21].map(greeting)).toEqual(["goodEvening", "goodMorning", "goodAfternoon", "goodEvening"]);
});

test("the buddy speaks once for each step, and the daily target wins", () => {
  expect(cheerFor(9, 10, 10, 20)).toBe("milestone");
  expect(cheerFor(10, 10, 10, 20)).toBeNull();
  expect(cheerFor(19, 20, 10, 20)).toBe("target");
  expect(cheerFor(59, 60, 10, 20)).toBe("rest");
});

test("highlights that touch become one and keep their notes", () => {
  const text = "The nutmeg tree is large.";
  const one = join([{ id: 1, b: "p", start: 4, end: 10, note: "spice" }], { id: 2, b: "p", start: 8, end: 15 });
  expect(one).toEqual([{ id: 2, b: "p", start: 4, end: 15, note: "spice" }]);
  expect(cut(text, one).map((x) => x.text)).toEqual(["The ", "nutmeg tree", " is large."]);
  expect(cut(text, [{ id: 1, b: "p", start: 20, end: 99 }]).map((x) => x.text).join("")).toBe(text);
  expect(sentenceAt("It rained. We left early. Then it stopped.", 14)).toBe("We left early.");
});

test("a spoken sentence is compared word by word, without minding case or marks", () => {
  expect(compare("She has two cats.", "she has cats").map((w) => w.ok)).toEqual([true, true, false, true]);
  expect(compare("It’s fine.", "it's FINE").every((w) => w.ok)).toBe(true);
  expect(compare("Go on", "").some((w) => w.ok)).toBe(false);
});

test("words are counted as in the real test, and charts keep their labels apart", () => {
  expect(countWords("It's a well-known fact - 25% agree.")).toBe(6);
  expect(countWords("  \n ")).toBe(0);
  expect(steps(87).at(-1)).toBeGreaterThanOrEqual(87);
  const y = apart([100, 101, 102], 17, 300);
  expect(y[1]! - y[0]!).toBeGreaterThanOrEqual(17);
  expect(Math.max(...apart([295, 298, 299], 17, 300))).toBeLessThanOrEqual(300);
  expect([0, 5, 15, 25, 45].map((m) => shade(m, 20))).toEqual([0, 1, 2, 3, 4]);
});

test("a short or repetitive password is never called strong", () => {
  expect(strength("short")).toBe(0);
  expect(strength("aaaaaaaaaaaaaaaa")).toBe(1);
  expect(strength("a long test phrase")).toBe(3);
});

test("spoken and written results are in one list, the newest first", () => {
  const talk = { id: "t", created: "2026-12-29T09:00:00", mode: "part1", kind: "exam", title: "", overall: 6 } as unknown as Result;
  const paper = { id: "p", created: "2026-12-29T10:00:00", skill: "reading", source: "mock", title: "Cambridge IELTS 15 · Test 1", correct: 30, total: 40, band: 7 } as unknown as PaperResult;
  const rows = rowsOf([talk], [paper], translate("en"));
  expect(rows.map((r) => [r.to, r.shown, r.mock])).toEqual([["#/paper/p", "7.0", true], ["#/report/t", "6.0", false]]);
});
