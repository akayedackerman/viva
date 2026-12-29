import type { Key } from "../i18n";
import { SKILLS, type Skill, type Summary, type Waiting } from "../types";

export interface Suggestion {
  id: "continue" | "streak" | "cards" | "try" | "weakest" | "exam" | "goal" | "meet";
  /** Where it leads, as parts of the page address. */
  to: string[];
  text: Key;
  note: Key;
  skill?: Skill;
  values?: Record<string, string | number>;
}

export const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;

/** Whole days from one date to another, both as 2026-12-29. */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** The skill with the lowest recent results, once at least two skills have some. */
export function weakest(s: Summary): Skill | null {
  const tried = SKILLS.filter((k) => s.skills[k].scores.length > 0);
  if (tried.length < 2) return null;
  const recent = (k: Skill) => mean(s.skills[k].scores.slice(-5).map((x) => x.quality));
  const low = tried.reduce((a, b) => (recent(b) < recent(a) ? b : a));
  return tried.every((k) => recent(k) === recent(low)) ? null : low;
}

/** What to do next, the most useful first. Every suggestion rests on something the learner has done or set. */
export function suggest(s: Summary, waiting: Waiting[], most = 3): Suggestion[] {
  const out: Suggestion[] = [];
  const open = waiting[0];
  if (open) out.push({ id: "continue", to: ["test", open.key], text: "sugContinue", note: "sugContinueNote", skill: open.skill, values: { title: open.title } });
  if (!s.guest && s.streak.days > 0 && !s.streak.today) out.push({ id: "streak", to: ["reading"], text: "sugStreak", note: "sugStreakNote", values: { n: s.streak.days } });
  if (s.cards_due > 0) out.push({ id: "cards", to: ["notebook"], text: "sugCards", note: "sugCardsNote", values: { n: s.cards_due } });
  const days = s.prefs.exam_date ? daysBetween(s.today, s.prefs.exam_date) : -1;
  if (days >= 0 && days <= 60) out.push({ id: "exam", to: ["mock"], text: "sugExam", note: "sugExamNote", values: { n: days } });
  const low = weakest(s);
  if (low) out.push({ id: "weakest", to: [low], text: "sugWeakest", note: "sugWeakestNote", skill: low });
  const fresh = SKILLS.find((k) => s.skills[k].scores.length === 0);
  if (fresh) out.push({ id: "try", to: [fresh], text: "sugTry", note: "sugTryNote", skill: fresh });
  if (out.length < 2 && s.minutes.all === 0) out.push({ id: "meet", to: ["introductions"], text: "sugMeet", note: "sugMeetNote" }, { id: "exam", to: ["mock"], text: "sugMock", note: "sugMockNote" });
  const near = s.goals.find((g) => !g.done && g.need > 1 && g.have / g.need >= 0.5);
  if (near) out.push({ id: "goal", to: ["progress"], text: "sugGoal", note: "sugGoalNote", values: { n: near.need - near.have } });
  return out.slice(0, most);
}
