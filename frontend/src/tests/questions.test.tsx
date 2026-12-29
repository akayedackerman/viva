import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, test } from "vitest";
import { LangContext } from "../i18n";
import { Passage } from "../test/Passage";
import { Questions } from "../test/Questions";
import { type Row, SheetContext } from "../test/sheet";
import type { Group } from "../types";

afterEach(cleanup);

let answers: Record<number, string> = {};
function Desk({ g, rows }: { g: Group; rows?: Row[] }) {
  const [now, set] = useState<Record<number, string>>(rows ? Object.fromEntries(rows.map((r) => [r.n, r.given])) : {});
  answers = now;
  const sheet = { get: (n: number) => now[n] ?? "", set: (n: number, v: string) => set((old) => ({ ...old, [n]: v })), visit: () => {}, rows: rows && new Map(rows.map((r) => [r.n, r])) };
  return <LangContext value="en"><SheetContext value={sheet}><Questions g={g} part={1} /></SheetContext></LangContext>;
}
const multi: Group = { first: 21, last: 22, ask: ["Choose TWO letters, A-D."], kind: "multi", text: "Which TWO things are free?", options: [["A", "tea"], ["B", "maps"], ["C", "bikes"], ["D", "towels"]] };

test("two right answers fill two question numbers, and a third choice is not possible", () => {
  render(<Desk g={multi} />);
  const box = (name: RegExp) => screen.getByRole("checkbox", { name }) as HTMLInputElement;
  fireEvent.click(box(/towels/));
  fireEvent.click(box(/tea/));
  expect(answers).toEqual({ 21: "A", 22: "D" });
  expect(box(/maps/).disabled).toBe(true);
  fireEvent.click(box(/tea/));
  expect(answers).toEqual({ 21: "D", 22: "" });
});

test("a gap in a table takes typing, and a short heading row covers the whole table", () => {
  render(<Desk g={{ first: 1, last: 1, ask: ["Complete the table."], kind: "gap", table: [[[{ t: ["Holiday"] }]], [[{ t: ["Day 1"] }], [{ t: ["View of the", 1] }]]] }} />);
  fireEvent.change(screen.getByRole("textbox", { name: /1/ }), { target: { value: "river" } });
  expect(answers[1]).toBe("river");
  expect(screen.getByRole("columnheader").getAttribute("colspan")).toBe("2");
});

test("an option can be dropped into a box or chosen from its list", () => {
  render(<Desk g={{ first: 5, last: 6, ask: ["Match."], kind: "match", options: [["A", "cheap"], ["B", "quiet"]], items: [{ n: 5, text: "The hotel" }, { n: 6, text: "The hostel" }] }} />);
  fireEvent.change(screen.getByRole("combobox", { name: /5/ }), { target: { value: "B" } });
  const slot = screen.getByRole("combobox", { name: /6/ }).closest(".slot")!;
  fireEvent.drop(slot, { dataTransfer: { getData: () => "A" } });
  fireEvent.drop(slot, { dataTransfer: { getData: () => "nonsense" } });
  expect(answers).toEqual({ 5: "B", 6: "A" });
});

test("a marked paper cannot be changed and shows the right answer only where one was missed", () => {
  render(<Desk g={{ first: 1, last: 2, ask: ["TRUE, FALSE or NOT GIVEN?"], kind: "judge", options: ["TRUE", "FALSE", "NOT GIVEN"], items: [{ n: 1, text: "It rains." }, { n: 2, text: "It snows." }] }} rows={[{ n: 1, given: "TRUE", answer: "TRUE", right: true }, { n: 2, given: "TRUE", answer: "FALSE", right: false }]} />);
  expect(screen.getAllByRole("radio").every((r) => (r as HTMLInputElement).disabled)).toBe(true);
  const [first, second] = screen.getAllByRole("group");
  expect(first!.querySelector(".q-answer")).toBeNull();
  expect(within(second!).getByText("FALSE", { selector: ".q-answer" })).toBeTruthy();
});

test("the sentence that proves an answer is marked in the text", () => {
  render(<Passage part={{ n: 1, title: "____", paras: [{ letter: "A", text: "Rain fell. The river rose. People left." }] }} proof="The river rose." />);
  expect(document.querySelector("mark.proof")!.textContent).toBe("The river rose.");
  expect(screen.queryByRole("heading")).toBeNull(); // a title without letters is not shown
});
