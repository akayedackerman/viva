import { memo, useContext } from "react";
import type { TextMark } from "../types";
import { cut } from "./marks";
import { MarksContext } from "./sheet";

const Cut = memo(function Cut({ b, text, marks, open }: { b: string; text: string; marks: TextMark[]; open: (id: number, box: DOMRect) => void }) {
  return (
    <span data-b={b}>
      {cut(text, marks).map((piece, i) =>
        piece.mark ? (
          <mark
            key={i}
            role="button"
            tabIndex={0}
            className={piece.mark.note ? "noted" : ""}
            title={piece.mark.note}
            onClick={(e) => open(piece.mark!.id, e.currentTarget.getBoundingClientRect())}
            onKeyDown={(e) => e.key === "Enter" && open(piece.mark!.id, e.currentTarget.getBoundingClientRect())}
          >
            {piece.text}
          </mark>
        ) : (
          piece.text
        ),
      )}
    </span>
  );
}, (a, b) => a.text === b.text && a.open === b.open && a.marks.length === b.marks.length && a.marks.every((m, i) => m === b.marks[i]));

/** Exam text that can be highlighted. b: the name of this block, the same every time the paper is opened. */
export function Words({ b, text }: { b: string; text: string }) {
  const { marks, open } = useContext(MarksContext);
  return <Cut b={b} text={text} marks={marks.filter((m) => m.b === b)} open={open} />;
}
