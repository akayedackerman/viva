import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { Gate } from "../components/Gate";
import { TrialClock, TrialNote } from "../components/Trial";
import { LangContext, TEXT } from "../i18n";
import { api, type Me } from "../lib/api";
import { AppContext, type Shared } from "../lib/app";
import { onRefused, talkName } from "../lib/trial";
import { Test } from "../test/Test";

const guest: Me = { profile: null, phone_codes: false, trials: { "practice-reading": 0, "practice-writing": 25 } };
const member: Me = { profile: { username: "lin", email: null, phone: null }, phone_codes: false, trials: {} };
const ask = vi.fn();
const app = (me: Me) => ({ me, ask, tell() {}, refresh: async () => {}, hush() {}, practised() {}, progress: null, settings: { variety: "uk" } }) as unknown as Shared;
const inside = (me: Me, page: React.ReactNode) => <LangContext value="en"><AppContext value={app(me)}>{page}</AppContext></LangContext>;
const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  ask.mockReset();
});

test("the page and the server call a spoken test the same", () => {
  expect(talkName({ mode: "mock", book: 7, test: 1 })).toBe("mock-7-1-speaking");
  expect(talkName({ mode: "interview", about: "job" })).toBe("interview-job");
  expect(talkName({ mode: "part2" })).toBe("speaking-part2");
});

test("the countdown ends once, after the seconds that were left", () => {
  vi.useFakeTimers();
  const end = vi.fn();
  render(inside(guest, <TrialClock seconds={12} end={end} />));
  act(() => void vi.advanceTimersByTime(11_000));
  expect(screen.getByRole("timer").textContent).toContain("1 s");
  expect(end).not.toHaveBeenCalled();
  act(() => void vi.advanceTimersByTime(30_000));
  expect(end).toHaveBeenCalledTimes(1);
});

test("visitors see what is left of their minute, and members see nothing", () => {
  const { rerender, container } = render(inside(guest, <TrialNote test="practice-reading" />));
  expect(container.textContent).toContain(TEXT.trialUsed[0]);
  rerender(inside(guest, <TrialNote test="practice-writing" />));
  expect(container.textContent).toContain("25 seconds");
  rerender(inside(guest, <TrialNote test="practice-listening" />));
  expect(container.textContent).toContain(TEXT.trialFree[0]);
  rerender(inside(member, <TrialNote test="practice-reading" />));
  expect(container.textContent).toBe("");
});

test("when the server refuses, the page hears why", async () => {
  vi.stubGlobal("fetch", async () => reply(401, { detail: "profile_needed" }));
  const heard = vi.fn();
  const stop = onRefused(heard);
  await expect(api.prefs({ avatar: "panda" })).rejects.toThrow("profile_needed");
  stop();
  expect(heard).toHaveBeenCalledWith("profile_needed");
});

test("signing in from the window takes the paper along; the recovery code cannot be closed by accident", async () => {
  const sent: [string, unknown][] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    sent.push([url, JSON.parse(init.body as string)]);
    return reply(200, { username: "lin", recovery: "ABCD-ABCD-ABCD-ABCD" });
  });
  const close = vi.fn();
  render(inside(guest, <Gate why="trial_over" take="mock-7-1-reading" close={close} />));
  expect(screen.getByRole("heading").textContent).toBe(TEXT.trialOver[0]);
  fireEvent.click(screen.getByText(TEXT.haveProfile[0]));
  fireEvent.change(screen.getByLabelText(TEXT.userOrEmail[0]), { target: { value: "lin" } });
  fireEvent.change(screen.getByLabelText(TEXT.password[0]), { target: { value: "x" } });
  fireEvent.submit(document.querySelector("form")!);
  await waitFor(() => expect(close).toHaveBeenCalled());
  expect(sent[0]).toEqual(["/api/auth/sign-in", { who: "lin", password: "x", take: "mock-7-1-reading" }]);

  cleanup();
  close.mockReset();
  render(inside(guest, <Gate why="trial_over" close={close} />));
  fireEvent.submit(document.querySelector("form")!);
  await screen.findByText("ABCD-ABCD-ABCD-ABCD");
  fireEvent(document.querySelector("dialog")!, new Event("cancel"));
  expect(screen.queryByText(TEXT.keepLooking[0])).toBeNull();
  expect(close).not.toHaveBeenCalled();
});

test("a visitor's paper closes after the minute, asks to sign up, and opens again for the new member", async () => {
  const work = { key: "k", source: "practice", skill: "writing", title: "Paper", activity: "a", minutes: null, difficulty: "easy", answers: {}, flags: [], notes: [], at: 0, left: null, phase: "ready" };
  const paper = { tasks: [{ text: ["City or country?"], pictures: [], words: 250, minutes: 40 }] };
  let kept: { answers: Record<string, string> } | null = null;
  let me = guest;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (init.method === "PUT") kept = JSON.parse(init.body as string);
    if (url.endsWith("/try")) return reply(200, { ...work, paper, trial: 0.5 });
    return reply(200, me === guest ? { ...work, paper: null, trial: 60 } : { ...work, ...kept, paper, phase: "running" });
  });
  const { rerender } = render(inside(guest, <Test id="k" />));
  fireEvent.click(await screen.findByText(TEXT.trialStart[0]));
  fireEvent.change(await screen.findByRole("textbox"), { target: { value: "I prefer the city" } });
  await screen.findByText(TEXT.trialOver[0], {}, { timeout: 3000 });
  expect(ask).toHaveBeenCalledWith("trial_over", "k");
  expect(screen.queryByText("City or country?")).toBeNull();
  expect(kept!.answers).toEqual({ "1": "I prefer the city" });
  me = member;
  rerender(inside(member, <Test id="k" />));
  fireEvent.click(await screen.findByText(TEXT.continueTest[0]));
  expect((await screen.findByRole<HTMLTextAreaElement>("textbox")).value).toBe("I prefer the city");
  expect(screen.queryByText(/Free:/)).toBeNull();
});
