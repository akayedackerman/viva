import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { TEXT } from "../i18n";
import { api } from "../lib/api";
import { ExamSocket } from "../lib/socket";
import { Mic, play, silence } from "../lib/sound";
import { playWhen, readAloud } from "../lib/voice";
import { Check } from "../screens/Check";

/** Stands in for the browser's sound: every voice that starts is noted, and ends when the test says so. */
const voices: { text: string; live: boolean; end: () => void }[] = [];
const live = () => voices.filter((v) => v.live).map((v) => v.text);
class FakeContext {
  destination = {};
  resume = async () => {};
  decodeAudioData = async (data: ArrayBuffer) => new TextDecoder().decode(data);
  createBuffer = () => ({ copyToChannel() {} });
  createAnalyser = () => ({ connect: () => {}, getFloatTimeDomainData() {} });
  createBufferSource() {
    const source = {
      buffer: "",
      onended: () => {},
      connect: (next: unknown) => next,
      start() {
        const voice = { text: String(source.buffer), live: true, end: () => {
          if (!voice.live) return;
          voice.live = false;
          source.onended();
        } };
        voices.push(voice);
        source.stop = voice.end;
      },
      stop: () => {},
    };
    return source;
  }
}
vi.stubGlobal("AudioContext", FakeContext);
const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
const settle = () => act(async () => void (await new Promise((next) => setTimeout(next, 5))));

beforeEach(() => {
  silence();
  voices.length = 0;
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test("pressing Hear again stops the voice and starts from the beginning", async () => {
  const say = vi.spyOn(api, "say").mockImplementation(async (text) => bytes(text));
  void readAloud("One here. Two here. Three here.", "uk");
  await settle();
  voices[0]!.end();
  await settle();
  expect(live()).toEqual(["Two here."]);
  void readAloud("One here. Two here. Three here.", "uk");
  await settle();
  expect(live()).toEqual(["One here."]);
  voices.at(-1)!.end();
  await settle();
  expect(live()).toEqual(["Two here."]);
  expect(say).toHaveBeenCalledTimes(3); // sentences that were heard before are not made again
});

test("many quick presses leave one voice, also when the first sounds arrive last", async () => {
  const waiting: (() => void)[] = [];
  const slow = (text: string) => new Promise<ArrayBuffer>((done) => waiting.push(() => done(bytes(text))));
  void playWhen(slow("old"));
  void playWhen(slow("new"));
  waiting[1]!();
  await settle();
  waiting[0]!();
  await settle();
  expect(live()).toEqual(["new"]);
});

test("a new voice ends the old one, and leaving the page ends them all", async () => {
  const first = play(bytes("first"));
  await settle();
  play(bytes("second"));
  await settle();
  expect(await first.done).toBe(false);
  expect(live()).toEqual(["second"]);
  dispatchEvent(new HashChangeEvent("hashchange"));
  expect(live()).toEqual([]);
});

test("leaving the microphone check closes a microphone that opens late, and plays nothing back", async () => {
  let allow = (_: Mic) => {};
  vi.spyOn(Mic, "open").mockImplementation(() => new Promise((done) => (allow = done)));
  const mic = { onPcm: null, close: vi.fn() } as unknown as Mic;
  const { unmount } = render(<Check begin={() => {}} back={() => {}} sample={() => {}} />);
  fireEvent.click(screen.getByText(TEXT.allowMic[0]));
  unmount();
  allow(mic);
  await settle();
  expect(mic.close).toHaveBeenCalled();

  render(<Check begin={() => {}} back={() => {}} sample={() => {}} />);
  fireEvent.click(screen.getByText(TEXT.allowMic[0]));
  allow(mic);
  await settle();
  vi.useFakeTimers();
  fireEvent.click(screen.getByText(TEXT.recordTest[0]));
  cleanup();
  await vi.advanceTimersByTimeAsync(4000);
  vi.useRealTimers();
  await settle();
  expect(live()).toEqual([]);
});

test("a question that arrives after leaving the talk is not passed on", () => {
  const made: { onmessage?: (e: { data: string }) => void; close: () => void }[] = [];
  vi.stubGlobal("WebSocket", class { onmessage?: (e: { data: string }) => void; constructor() { made.push(this); } close() {} });
  const heard = vi.fn();
  const socket = new ExamSocket({}, heard, () => {});
  made[0]!.onmessage!({ data: '{"type":"saved"}' });
  socket.close();
  made[0]!.onmessage!({ data: '{"type":"step"}' });
  expect(heard).toHaveBeenCalledTimes(1);
});
