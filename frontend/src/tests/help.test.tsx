import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { Broken } from "../components/Broken";
import { LangContext, TEXT } from "../i18n";
import { Help } from "../screens/Help";

beforeAll(() => void vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })));
afterEach(cleanup);

test("every help question that was written is on the page", () => {
  render(<LangContext value="zh"><Help /></LangContext>);
  const questions = Object.keys(TEXT).filter((k) => /^help[A-Z]\w*Q\d$/.test(k));
  expect(questions.length).toBeGreaterThan(15);
  for (const key of questions) expect(screen.getByText(TEXT[key as keyof typeof TEXT][1])).toBeTruthy();
});

test("a page that fails says so and offers a way on", () => {
  const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
  const Fails = () => {
    throw new Error("no");
  };
  render(<LangContext value="en"><Broken><Fails /></Broken></LangContext>);
  expect(screen.getByRole("alert").textContent).toContain(TEXT.pageFailed[0]);
  expect(screen.getByText(TEXT.navHome[0]).getAttribute("href")).toBe("#/");
  quiet.mockRestore();
});
