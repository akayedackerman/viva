import type { TextMark } from "../types";

/** A block of text cut where its highlights begin and end. */
export function cut(text: string, marks: TextMark[]): { text: string; mark?: TextMark }[] {
  const out: { text: string; mark?: TextMark }[] = [];
  let at = 0;
  for (const mark of [...marks].sort((a, b) => a.start - b.start)) {
    const start = Math.max(at, mark.start);
    const end = Math.min(text.length, mark.end);
    if (end <= start) continue;
    if (start > at) out.push({ text: text.slice(at, start) });
    out.push({ text: text.slice(start, end), mark });
    at = end;
  }
  if (at < text.length || !out.length) out.push({ text: text.slice(at) });
  return out;
}

/** A new highlight takes in the ones it touches, and keeps their notes. */
export function join(marks: TextMark[], fresh: TextMark): TextMark[] {
  const touched = marks.filter((m) => m.b === fresh.b && m.start < fresh.end && fresh.start < m.end);
  const note = [...touched.map((m) => m.note), fresh.note].filter(Boolean).join("\n");
  const whole: TextMark = {
    id: fresh.id,
    b: fresh.b,
    start: Math.min(fresh.start, ...touched.map((m) => m.start)),
    end: Math.max(fresh.end, ...touched.map((m) => m.end)),
    ...(note ? { note } : {}),
  };
  return [...marks.filter((m) => !touched.includes(m)), whole];
}

const offset = (block: Element, node: Node, at: number) => {
  const range = document.createRange();
  range.selectNodeContents(block);
  range.setEnd(node, at);
  return range.toString().length;
};

/** What the learner has selected, as places in the blocks of text (elements with data-b). */
export function selected(root: HTMLElement): { places: Omit<TextMark, "id">[]; text: string; sentence: string; box: DOMRect } | null {
  const selection = getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;
  const places: Omit<TextMark, "id">[] = [];
  let sentence = "";
  for (const block of root.querySelectorAll("[data-b]")) {
    if (!range.intersectsNode(block)) continue;
    const text = block.textContent ?? "";
    let start = block.contains(range.startContainer) ? offset(block, range.startContainer, range.startOffset) : 0;
    let end = block.contains(range.endContainer) ? offset(block, range.endContainer, range.endOffset) : text.length;
    while (start < end && /\s/.test(text[start]!)) start++;
    while (end > start && /\s/.test(text[end - 1]!)) end--;
    if (start >= end) continue;
    places.push({ b: block.getAttribute("data-b")!, start, end });
    sentence ||= sentenceAt(text, start);
  }
  return places.length ? { places, text: selection.toString().trim(), sentence, box: range.getBoundingClientRect() } : null;
}

/** The sentence around a place in a text. */
export function sentenceAt(text: string, at: number): string {
  let from = 0;
  for (const m of text.matchAll(/[.!?]["”’')]*\s+/g)) {
    const next = m.index + m[0].length;
    if (next > at) return text.slice(from, next).trim();
    from = next;
  }
  return text.slice(from).trim();
}
