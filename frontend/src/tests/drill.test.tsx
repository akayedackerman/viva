import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { LangContext, TEXT } from "../i18n";
import { AppContext, type Shared } from "../lib/app";
import { endOfSpeech } from "../lib/take";
import { Drill, Marked, verdict } from "../screens/Drill";
import type { Phone, SaidWord, SoundSet } from "../types";

vi.mock("../lib/voice", () => ({ playWhen: vi.fn(async () => {}), readAloud: vi.fn(async () => {}) }));

const phone = (id: string, sign: string): Phone => ({ id, group: "consonant", sign: { us: sign, uk: sign }, word: "thin", how: [`How ${id}`, "怎么发"], slip: ["", ""], versus: [], tries: 0, share: null }) as unknown as Phone;
const sounds = [phone("th", "θ"), phone("s", "s"), phone("ih", "ɪ")];
const app = { me: { profile: { username: "lin" }, trials: {} }, settings: { variety: "uk" }, ask() {}, tell() {}, refresh: async () => {}, hush() {}, practised() {} } as unknown as Shared;
const inside = (page: React.ReactNode) => <LangContext value="en"><AppContext value={app}>{page}</AppContext></LangContext>;
let sent: [string, unknown][] = [];

beforeEach(() => {
  sent = [];
  vi.stubGlobal("scrollTo", () => {});
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    sent.push([url, init.body && JSON.parse(init.body as string)]);
    const data = url.endsWith("/finish")
      ? { score: 50, done: 2, total: 2, items: [{ text: "thin", score: 100 }, { text: "sum", score: 0 }], hardest: ["th"], reward: null }
      : { right: String(init.body).includes(":0"), answer: 0, text: "thin", ipa: "θɪn" };
    return { ok: true, status: 200, json: async () => data, arrayBuffer: async () => new ArrayBuffer(8) };
  });
});
afterEach(cleanup);

test("a recording ends after the speaker, not before and not during a short pause", () => {
  const listen = endOfSpeech(900);
  for (let i = 0; i < 30; i++) expect(listen(60, 100)).toBe("waiting"); // a quiet room
  expect(listen(4000, 100)).toBe("waiting"); // a knock is no speech yet
  expect(listen(4000, 100)).toBe("speaking");
  for (let i = 0; i < 8; i++) expect(listen(70, 100)).toBe("speaking");
  expect(listen(4000, 100)).toBe("speaking"); // goes on after a pause
  for (let i = 0; i < 8; i++) expect(listen(70, 100)).toBe("speaking");
  expect(listen(70, 100)).toBe("over");
});

test("the worst sound opens its advice by itself, and says what was heard", () => {
  const words: SaidWord[] = [{ text: "thin", score: 40, sounds: [{ sign: "θ", sound: "th", state: "off", heard: "s", target: true }, { sign: "ɪ", sound: "ih", state: "good", heard: null, target: false }] }] as unknown as SaidWord[];
  render(inside(<Marked words={words} sounds={sounds} />));
  expect(screen.getByText("How th")).toBeTruthy();
  expect(screen.getByText(TEXT.heardAs[0].replace("{sound}", "s"))).toBeTruthy();
  fireEvent.click(screen.getByLabelText(`ɪ, ${TEXT.soundGood[0]}`));
  expect(screen.getByText("How ih")).toBeTruthy();
});

test("a listening set: one answer counts for each word, and the set ends with a result", async () => {
  const set: SoundSet = { id: "s1", mode: "hear", sound: null, difficulty: "easy", variety: "uk", activity: "a", items: [{ options: ["thin", "sin"] }, { options: ["thumb", "sum"] }] };
  render(inside(<Drill set={set} sounds={sounds} making={false} again={() => {}} leave={() => {}} />));
  await act(async () => fireEvent.click(screen.getByText("thin")));
  expect(screen.getByText(TEXT.rightAnswer[0].replace("{word}", "thin"))).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByText("sin")));
  expect(sent.filter(([url]) => url.endsWith("/choice"))).toEqual([["/api/pronunciation/sets/s1/0/choice", { choice: 0 }]]);
  fireEvent.click(screen.getByText(TEXT.nextItem[0]));
  const sum = await screen.findByText("sum");
  await act(async () => fireEvent.click(sum));
  await act(async () => fireEvent.click(screen.getByText(TEXT.lastItem[0])));
  expect(await screen.findByText(TEXT.setDone[0])).toBeTruthy();
  expect(sent.filter(([url]) => url.endsWith("/finish"))).toHaveLength(1);
});

test("the words for a score follow its size", () => {
  expect([95, 80, 65, 30].map(verdict)).toEqual(["verdictGreat", "verdictGood", "verdictFix", "verdictTry"]);
});
