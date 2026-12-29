import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { LangContext, TEXT } from "../i18n";
import { AppContext, type Shared } from "../lib/app";
import { Check } from "../screens/Check";
import { Listening } from "../screens/Listening";

const paper = { id: "p", kind: "talk", title: { en: "A talk", zh: "讲话" }, lines: 1, questions: [{ before: "The door is", after: "" }] };
const marked = { correct: 0, total: 1, results: [{ given: "blue", right: false, answer: "green", line: 0 }], script: [{ who: "guest", text: "The door is green." }] };

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal("scrollTo", () => {});
  vi.stubGlobal("fetch", async (url: string) => ({ ok: true, json: async () => (url.endsWith("/submit") ? marked : url.endsWith("/try") ? { trial: null } : [paper]), arrayBuffer: async () => new ArrayBuffer(4) }));
});
afterEach(cleanup);

/** Animated parents can hide text that is on the page, so look at every one of them. */
const shown = (el: HTMLElement | null): boolean => !el || (el.style.opacity !== "0" && shown(el.parentElement));

test("answers stay hidden until the paper is checked, and then the results can be seen", async () => {
  render(<LangContext value="en"><AppContext value={{ me: { profile: { username: "lin" } }, ask() {} } as unknown as Shared}><Listening variety="uk" /></AppContext></LangContext>);
  fireEvent.click(await screen.findByText("A talk"));
  fireEvent.change(await screen.findByRole("textbox"), { target: { value: "blue" } });
  expect(document.body.textContent).not.toContain("green");
  fireEvent.click(screen.getByText(TEXT.checkAnswers[0]));
  const answer = await screen.findByText("green");
  await waitFor(() => expect(shown(answer)).toBe(true), { timeout: 3000 });
  expect(screen.getByText("blue")).toBeTruthy();
});

test("a refused microphone gets an explanation and a way on", async () => {
  vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia: () => Promise.reject(new DOMException("no", "NotAllowedError")) } });
  const sample = vi.fn();
  render(<LangContext value="zh"><Check begin={() => {}} back={() => {}} sample={sample} /></LangContext>);
  fireEvent.click(screen.getByText(TEXT.allowMic[1]));
  expect((await screen.findByRole("alert")).textContent).toContain(TEXT.micDenied[1]);
  fireEvent.click(screen.getByText(TEXT.sample[1]));
  expect(sample).toHaveBeenCalled();
});
