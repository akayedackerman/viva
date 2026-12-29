import { createContext, useContext } from "react";
import type { Group, Part, TextMark } from "../types";

export interface Row {
  n: number;
  given: string;
  answer: string;
  right: boolean;
}
/** The answers on the paper. With `rows` it is a marked paper, which can only be read. */
export interface Sheet {
  get: (n: number) => string;
  set: (n: number, value: string) => void;
  /** The learner is working on this question. */
  visit: (n: number) => void;
  rows?: Map<number, Row>;
}
export const SheetContext = createContext<Sheet>({ get: () => "", set: () => {}, visit: () => {} });
export const useSheet = () => useContext(SheetContext);

export const MarksContext = createContext<{ marks: TextMark[]; open: (id: number, box: DOMRect) => void }>({ marks: [], open: () => {} });

export const numbers = (g: Group) => Array.from({ length: g.last - g.first + 1 }, (_, i) => g.first + i);
export const partNumbers = (p: Part) => p.groups.flatMap(numbers);
