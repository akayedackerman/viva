import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { LangContext, TEXT } from "../i18n";
import { AppContext, type Shared } from "../lib/app";
import type { Mic } from "../lib/sound";
import { Exam } from "../screens/Exam";
import { Test } from "../test/Test";

class Sound {
  static made: Sound[] = [];
  preload = "";
  src = "";
  volume = 1;
  duration = 600;
  currentTime = 0;
  readyState = 0;
  paused = true;
  ended = false;
  error: object | null = null;
  onplaying: (() => void) | null = null;
  onerror: (() => void) | null = null;
  play = vi.fn(async () => {
    this.paused = false;
    this.onplaying?.();
  });
  pause = vi.fn(() => void (this.paused = true));
  private loaded: (() => void)[] = [];
  constructor() {
    Sound.made.push(this);
  }
  addEventListener(_: string, call: () => void) {
    this.loaded.push(call);
  }
  removeAttribute() {}
  load() {
    this.readyState = 0; // like a real one, it forgets where it was
    this.currentTime = 0;
    this.duration = NaN;
    this.error = null;
  }
  open() {
    this.readyState = 1;
    this.loaded.forEach((call) => call());
  }
}
class Socket {
  static OPEN = 1;
  static made: Socket[] = [];
  readyState = 1;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor() {
    Socket.made.push(this);
  }
  send(text: string) {
    this.sent.push(text);
  }
  close() {}
  tell(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

const me = { profile: { username: "lin", email: null, phone: null }, phone_codes: false, trials: {} };
const app = { me, ask() {}, tell() {}, refresh: async () => {}, hush() {}, practised() {}, progress: null, settings: { variety: "uk" } } as unknown as Shared;
const inside = (page: React.ReactNode) => <LangContext value="en"><AppContext value={app}>{page}</AppContext></LangContext>;
const part = (n: number) => ({ n, src: "/m/", groups: [{ first: n, last: n, ask: ["Answer the question."], kind: "choice", items: [{ n, text: "Where is it?", options: [["A", "Here"], ["B", "There"]] }] }] });
const work = { key: "k", source: "mock", skill: "listening", title: "Paper", activity: "a", book: 7, test: 1, minutes: 30, answers: {}, flags: [], notes: [], at: 95, left: 1500, phase: "running" };
let kept: { at: number; phase: string; left: number }[] = [];
let extra: object = {};

beforeEach(() => {
  Sound.made = [];
  Socket.made = [];
  kept = [];
  extra = {};
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal("Audio", Sound);
  vi.stubGlobal("WebSocket", Socket);
  vi.stubGlobal("scrollTo", () => {});
  vi.stubGlobal("fetch", async (_: string, init?: RequestInit) => {
    if (init?.method === "PUT") kept.push(JSON.parse(init.body as string));
    return { ok: true, status: 200, json: async () => ({ ...work, ...extra, paper: { parts: [part(1), part(2)] } }) };
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("a listening test that is taken up again stays silent until play is pressed, at the same second", async () => {
  const { unmount } = render(inside(<Test id="k" />));
  fireEvent.click(await screen.findByText(TEXT.continueTest[0]));
  const [first] = Sound.made;
  expect(screen.getByText(TEXT.heldNote[0], { exact: false })).toBeTruthy();
  expect(first!.play).not.toHaveBeenCalled();
  unmount(); // left again before the recording was even open
  expect(kept.at(-1)!.at).toBe(95);

  render(inside(<Test id="k" />));
  fireEvent.click(await screen.findByText(TEXT.continueTest[0]));
  const again = Sound.made[2]!;
  act(() => again.open());
  fireEvent.click(screen.getByText(TEXT.playIt[0]));
  expect(again.play).toHaveBeenCalledTimes(1);
  expect(again.currentTime).toBe(95);
  expect(screen.queryByText(TEXT.heldNote[0], { exact: false })).toBeNull();
});

test("leaving through the menu while the voice speaks keeps the second it had reached", async () => {
  const { unmount } = render(inside(<Test id="k" />));
  fireEvent.click(await screen.findByText(TEXT.continueTest[0]));
  const file = Sound.made[0]!;
  act(() => file.open());
  fireEvent.click(screen.getByText(TEXT.playIt[0]));
  file.currentTime = 131.6;
  unmount();
  expect(kept.at(-1)!.at).toBe(131);
});

test("a recording that broke off goes on where it stopped when it is tried again", async () => {
  render(inside(<Test id="k" />));
  fireEvent.click(await screen.findByText(TEXT.continueTest[0]));
  const file = Sound.made[0]!;
  act(() => file.open());
  fireEvent.click(screen.getByText(TEXT.playIt[0]));
  file.currentTime = 140;
  file.error = {};
  act(() => file.onerror!());
  fireEvent.click(screen.getByText(TEXT.tryAgain[0]));
  act(() => file.open());
  expect(file.currentTime).toBe(140);
});

test("a visitor who signs up during a listening test keeps the time that is left", async () => {
  extra = { trial: 60, at: 0, left: 1800, phase: "ready" };
  const { unmount } = render(inside(<Test id="k" />));
  const go = await screen.findByText(TEXT.trialStart[0]);
  await act(async () => fireEvent.click(go));
  act(() => Sound.made.forEach((file) => file.open()));
  unmount();
  expect(kept.at(-1)!.left).toBeGreaterThan(1200);
});

test("after the computer slept, the voice and the clock wait", async () => {
  const now = vi.spyOn(Date, "now");
  render(inside(<Test id="k" />));
  fireEvent.click(await screen.findByText(TEXT.continueTest[0]));
  const file = Sound.made[0]!;
  act(() => file.open());
  fireEvent.click(screen.getByText(TEXT.playIt[0]));
  const later = performance.timeOrigin + performance.now() + 3_600_000;
  now.mockImplementation(() => later + performance.now());
  await screen.findByText(TEXT.continueTest[0], {}, { timeout: 3000 });
  expect(file.paused).toBe(true);
  fireEvent.click(screen.getByText(TEXT.continueTest[0]));
  expect(file.play).toHaveBeenCalledTimes(1);
  now.mockRestore();
});

test("after a dropped connection the examiner waits until the learner is ready", async () => {
  vi.useFakeTimers();
  const mic = { onPcm: null } as unknown as Mic;
  const step = { type: "step", number: 1, part: 1, kind: "question", text: "Where do you live?", points: [], why: "", prep_s: 0, max_s: 30, audio: null };
  render(inside(<Exam plan={{ mode: "part1", back: "" }} mic={mic} level={{ current: 0 }} done={() => {}} leave={() => {}} />));
  const [first] = Socket.made;
  await act(async () => first!.tell({ type: "session", id: "s", activity: "a" }));
  await act(async () => first!.tell(step));
  expect(first!.sent.some((m) => m.includes("answer_start"))).toBe(true);
  act(() => first!.onclose!());
  act(() => void vi.advanceTimersByTime(500));
  const second = Socket.made[1]!;
  await act(async () => second.tell(step));
  expect(second.sent.some((m) => m.includes("answer_start"))).toBe(false);
  expect(mic.onPcm).toBeNull();
  await act(async () => fireEvent.click(screen.getByText(TEXT.continueTest[0])));
  expect(second.sent.some((m) => m.includes("answer_start"))).toBe(true);
});
