import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { Side } from "../components/Side";
import { LangContext, TEXT } from "../i18n";
import { AppContext, type Shared } from "../lib/app";
import { curve, edge, REACH } from "../lib/edge";

const flat = { y: 0, loud: 0 };
beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});
afterEach(cleanup);

test("the edge swells at the open page and stays inside its lane", () => {
  const points = edge(800, 2, { y: 400, loud: 1 }, flat, []);
  const loudest = points.indexOf(Math.max(...points)) * 7;
  expect(Math.abs(loudest - 400)).toBeLessThan(30);
  expect(points[0]).toBeLessThan(6);
  for (let s = 0; s < 3; s += 0.1) {
    const all = edge(800, s, { y: 400, loud: 1 }, { y: 400, loud: 1 }, [{ y: 400, age: 0.05 }]);
    expect(Math.max(...all)).toBeLessThanOrEqual(REACH);
    expect(Math.min(...all)).toBeGreaterThanOrEqual(1);
  }
  expect(curve(points)).not.toContain("NaN");
});

test("the menu marks the open page once, and lists every section for a visitor and a member", () => {
  const value = (profile: object | null) => ({ me: { profile }, progress: { guest: !profile, cards_due: 3, ranks: [], rank: { level: 1, name: ["Seed", "种子"] }, prefs: { title: 1, avatar: "fox" }, level: 2, level_from: 0, level_to: 10, xp: 5 } }) as unknown as Shared;
  const page = (profile: object | null) => <LangContext value="en"><AppContext value={value(profile)}><Side page="reading" place="menu" /></AppContext></LangContext>;
  const { container, rerender } = render(page(null));
  expect([...container.querySelectorAll("[aria-current=page]")].map((a) => a.getAttribute("href"))).toEqual(["#/reading"]);
  expect(container.querySelectorAll("nav a")).toHaveLength(12);
  expect(container.querySelector("nav a[href='#/notebook'] em")?.textContent).toBe("3");
  screen.getByText(TEXT.signUp[0]);
  rerender(page({ username: "lin" }));
  screen.getByText("lin");
  expect(screen.queryByText(TEXT.signUp[0])).toBeNull();
});
