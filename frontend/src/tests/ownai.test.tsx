import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { LangContext, TEXT } from "../i18n";
import { AppContext, type Shared } from "../lib/app";
import { OwnAi } from "../screens/OwnAi";
import type { OwnAiSetting } from "../types";

const services: OwnAiSetting["services"] = [
  { id: "gemini", name: "Google Gemini", site: "https://aistudio.google.com/apikey" },
  { id: "openai", name: "OpenAI", site: "https://platform.openai.com/api-keys" },
];
const tell = vi.fn();
const app = { me: { profile: { username: "lin", email: null, phone: null }, phone_codes: false, trials: {} }, ask() {}, tell } as unknown as Shared;
const page = () => render(<LangContext value="en"><AppContext value={app}><OwnAi /></AppContext></LangContext>);
let sent: [string, string, { key?: string; on?: boolean }][] = [];
let now: OwnAiSetting["now"] = null;
let refuse = "";

beforeEach(() => {
  sent = [];
  now = null;
  refuse = "";
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const body = init.body ? JSON.parse(init.body as string) : {};
    sent.push([init.method ?? "GET", url, body]);
    const reply = (status: number, data: unknown) => ({ ok: status < 400, status, json: async () => data });
    if (url.endsWith("/models")) return reply(200, { models: ["gemini-3.8-flash", "gemini-4"], best: "gemini-3.8-flash" });
    if (url.endsWith("/test")) return refuse ? reply(502, { detail: refuse }) : reply(200, { seconds: 1.2, meaning: "easy and smooth", zh: "流利的" });
    if (init.method === "PUT") {
      now = { service: body.service, model: body.model, on: body.on, problem: null };
      return reply(204, null);
    }
    return reply(200, { services, now });
  });
});
afterEach(cleanup);
const typeKey = (text: string) => fireEvent.change(screen.getByLabelText(new RegExp(TEXT.yourKey[0])), { target: { value: text } });

test("a key is tested first, then switched on, and then it leaves the page", async () => {
  page();
  await screen.findByText("Google Gemini");
  expect(screen.queryByText(TEXT.saveOwn[0])).toBeNull();
  fireEvent.click(screen.getByText(TEXT.testKey[0]));
  expect(await screen.findByText(TEXT.keyNeeded[0])).toBeTruthy();
  typeKey("  a-made-up-key ");
  fireEvent.click(screen.getByText(TEXT.testKey[0]));
  expect(await screen.findByText(/easy and smooth/)).toBeTruthy();
  expect(sent.filter(([m]) => m === "POST").every(([, , b]) => b.key === "a-made-up-key")).toBe(true);
  fireEvent.click(screen.getByText(TEXT.saveOwn[0]));
  expect(await screen.findByText("Google Gemini is writing for you")).toBeTruthy();
  expect(document.body.innerHTML).not.toContain("a-made-up-key");
});

test("a changed key has to be tested again", async () => {
  page();
  await screen.findByText("Google Gemini");
  typeKey("one");
  fireEvent.click(screen.getByText(TEXT.testKey[0]));
  await screen.findByText(TEXT.saveOwn[0]);
  typeKey("two");
  expect(screen.queryByText(TEXT.saveOwn[0])).toBeNull();
});

test("the page says what is wrong with a key", async () => {
  refuse = "own_key";
  page();
  await screen.findByText("Google Gemini");
  typeKey("wrong");
  fireEvent.click(screen.getByText(TEXT.testKey[0]));
  expect(await screen.findByText(TEXT.ownKeyBad[0])).toBeTruthy();
  expect(screen.queryByText(TEXT.saveOwn[0])).toBeNull();
});

test("it can be switched off without entering the key again", async () => {
  now = { service: "gemini", model: "gemini-4", on: true, problem: "own_limit" };
  page();
  expect(await screen.findByText(new RegExp(TEXT.ownLimit[0].slice(0, 30)))).toBeTruthy();
  fireEvent.click(screen.getByRole("switch"));
  await waitFor(() => expect(sent.find(([m]) => m === "PUT")?.[2]).toEqual({ service: "gemini", key: "", model: "gemini-4", on: false }));
  expect(await screen.findByText(TEXT.ownOffNow[0])).toBeTruthy();
});
