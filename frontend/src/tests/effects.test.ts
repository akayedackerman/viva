import { beforeEach, expect, test, vi } from "vitest";
import { effect, setListening, setSounds } from "../lib/effects";

const started = vi.fn();
const cut = vi.fn();
const line = { setValueAtTime() {}, exponentialRampToValueAtTime() {} };
const node = { connect: (next: unknown) => next, start: started, stop() {}, disconnect: cut, frequency: line, gain: line };
vi.stubGlobal("AudioContext", class {
  state = "running";
  currentTime = 0;
  destination = {};
  createOscillator = () => node;
  createGain = () => node;
});

beforeEach(() => {
  started.mockClear();
  setSounds(true);
  setListening(false);
});

test("effects play, and stop when switched off", () => {
  effect("tap");
  expect(started).toHaveBeenCalled();
  started.mockClear();
  setSounds(false);
  effect("win");
  expect(started).not.toHaveBeenCalled();
});

test("nothing sounds while the learner's answer is being recorded", () => {
  setListening(true);
  effect("tick");
  expect(started).not.toHaveBeenCalled();
});

test("a sound still ringing is cut when recording starts", () => {
  effect("win");
  setListening(true);
  expect(cut).toHaveBeenCalled();
});
