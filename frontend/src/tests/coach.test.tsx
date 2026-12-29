import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Coach } from "../components/Coach";
import { LangContext } from "../i18n";
import { CHEERS, cheerFor } from "../lib/cheer";
import type { Summary } from "../types";

const progress = { prefs: { reminders: true, remind_minutes: 20, daily_minutes: 30 } } as Summary;
const show = (minutes: number, quiet = false, p = progress) => (
  <LangContext value="en"><Coach minutes={minutes} quiet={quiet} progress={p} name="Lin" /></LangContext>
);
const bubble = () => document.querySelector(".bubble p")?.textContent ?? null;
const filled = (kind: keyof typeof CHEERS, n: number) => CHEERS[kind].map(([en]) => en.replace("{n}", String(n)).replace("{name}", "Lin"));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("the right moment decides the message", () => {
  expect(cheerFor(19, 20, 20, 30)).toBe("milestone");
  expect(cheerFor(29, 30, 20, 30)).toBe("target");
  expect(cheerFor(59, 60, 20, 30)).toBe("rest");
  expect(cheerFor(20, 21, 20, 30)).toBeNull();
  expect(cheerFor(20, 0, 20, 30)).toBeNull(); // a new day
});

test("opening the app says nothing, and practising long enough does", () => {
  const { rerender } = render(show(19));
  expect(bubble()).toBeNull();
  rerender(show(20));
  expect(filled("milestone", 20)).toContain(bubble());
});

test("a message waits until the timed test or the recording is over", () => {
  const { rerender } = render(show(29, true));
  rerender(show(30, true));
  expect(bubble()).toBeNull();
  rerender(show(30, false));
  expect(filled("target", 30)).toContain(bubble());
});

test("an open app that nobody uses gets a friendly nudge, unless reminders are off", () => {
  const { unmount } = render(show(5));
  act(() => void vi.advanceTimersByTime(21 * 60_000));
  expect(filled("nudge", 5)).toContain(bubble());
  expect(screen.getByRole("link")).toBeTruthy();
  unmount();
  render(show(5, false, { prefs: { ...progress.prefs, reminders: false } } as Summary));
  act(() => void vi.advanceTimersByTime(60 * 60_000));
  expect(bubble()).toBeNull();
});
