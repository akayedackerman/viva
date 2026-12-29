import { type DragEvent, Fragment, memo, useState } from "react";
import { useText } from "../i18n";
import { effect } from "../lib/effects";
import type { Group, Line, Option } from "../types";
import { Icon } from "../components/Icon";
import { numbers, useSheet } from "./sheet";
import { Words } from "./Words";

const range = (g: Group) => (g.first === g.last ? `${g.first}` : `${g.first}–${g.last}`);
const known = (options: Group["options"]) => (options ?? []).map((o): Option => (typeof o === "string" ? [o, ""] : o));

/** The number of a question. On a marked paper it also says whether the answer was right. */
function Number({ n }: { n: number }) {
  const { rows } = useSheet();
  const { t } = useText();
  const row = rows?.get(n);
  return (
    <b className={`q-n ${row ? (row.right ? "right" : "wrong") : ""}`} id={`q${n}`}>
      {n}
      {row && <><Icon name={row.right ? "check" : "close"} size={14} /><span className="sr">{t(row.right ? "right" : "wrong")}</span></>}
    </b>
  );
}

/** The right answer, on a marked paper, under a question that was missed. */
function Answer({ n }: { n: number }) {
  const { rows } = useSheet();
  const row = rows?.get(n);
  return row && !row.right ? <span className="q-answer" lang="en"><Icon name="check" size={14} /> {row.answer}</span> : null;
}

function Gap({ n, options }: { n: number; options?: Option[] }) {
  const sheet = useSheet();
  const { t } = useText();
  if (options) return <Slot n={n} options={options} />;
  return (
    <span className="gap">
      <Number n={n} />
      <input
        data-n={n}
        value={sheet.get(n)}
        readOnly={!!sheet.rows}
        onChange={(e) => sheet.set(n, e.target.value)}
        onFocus={() => sheet.visit(n)}
        maxLength={80}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        aria-label={t("question", { n })}
      />
      <Answer n={n} />
    </span>
  );
}

/** A box for one of the options: drag an option into it, or open the list. */
function Slot({ n, options }: { n: number; options: Option[] }) {
  const sheet = useSheet();
  const { t } = useText();
  const [over, setOver] = useState(false);
  const value = sheet.get(n);
  const text = options.find(([k]) => k === value)?.[1];
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const letter = e.dataTransfer.getData("text/plain");
    if (sheet.rows || !options.some(([k]) => k === letter)) return;
    effect("drop");
    sheet.visit(n);
    sheet.set(n, letter);
  };
  return (
    <span className="gap">
      <span
        className={`slot ${value ? "full" : ""} ${over ? "over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        <Number n={n} />
        <span lang="en">{value && <strong>{value}</strong>} {text}</span>
        {!sheet.rows && (
          <select data-n={n} value={value} onChange={(e) => sheet.set(n, e.target.value)} onFocus={() => sheet.visit(n)} aria-label={t("question", { n })}>
            <option value="">{t("noAnswer")}</option>
            {options.map(([k, text]) => <option key={k} value={k}>{text ? `${k}  ${text}` : k}</option>)}
          </select>
        )}
      </span>
      <Answer n={n} />
    </span>
  );
}

function Options({ g, b }: { g: Group; b: string }) {
  const sheet = useSheet();
  const { t } = useText();
  const options = known(g.options);
  const used = new Set(numbers(g).map((n) => sheet.get(n)));
  return (
    <div className="options">
      {g.list && <h4><Words b={`${b}.list`} text={g.list} /></h4>}
      {!sheet.rows && <p className="hint">{t("dragHint")}</p>}
      <ul className={options.every(([, text]) => !text) ? "letters" : ""}>
        {options.map(([letter, text]) => (
          <li key={letter} draggable={!sheet.rows} className={used.has(letter) ? "used" : ""} onDragStart={(e) => e.dataTransfer.setData("text/plain", letter)}>
            <strong>{letter}</strong> {text && <Words b={`${b}.o${letter}`} text={text} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Radio buttons for one question. */
function One({ n, text, options, b }: { n: number; text: string; options: Option[]; b: string }) {
  const sheet = useSheet();
  return (
    <fieldset className="one" onFocus={() => sheet.visit(n)}>
      <legend><Number n={n} /> <Words b={`${b}.${n}`} text={text} /></legend>
      {options.map(([letter, words]) => (
        <label key={letter} className={sheet.get(n) === letter ? "on" : ""}>
          <input
            type="radio"
            data-n={n}
            name={`q${n}`}
            checked={sheet.get(n) === letter}
            disabled={!!sheet.rows}
            onChange={() => {
              effect("tick");
              sheet.set(n, letter);
            }}
          />
          <span>{words ? <><strong>{letter}</strong> <Words b={`${b}.${n}${letter}`} text={words} /></> : letter}</span>
        </label>
      ))}
      <Answer n={n} />
    </fieldset>
  );
}

/** Several right answers. Each one fills one question number. */
function Several({ g, b }: { g: Group; b: string }) {
  const sheet = useSheet();
  const { t } = useText();
  const all = numbers(g);
  const most = g.pick ?? all.length;
  const chosen = all.map((n) => sheet.get(n)).filter(Boolean);
  const toggle = (letter: string) => {
    const next = chosen.includes(letter) ? chosen.filter((c) => c !== letter) : chosen.length < most ? [...chosen, letter].sort() : chosen;
    if (next === chosen) return;
    effect("tick");
    all.forEach((n, i) => sheet.set(n, next[i] ?? ""));
  };
  return (
    <fieldset className="one" onFocus={() => sheet.visit(all.find((n) => !sheet.get(n)) ?? g.first)}>
      <legend>{all.map((n) => <Number key={n} n={n} />)} {g.text && <Words b={`${b}.text`} text={g.text} />}</legend>
      {known(g.options).map(([letter, words]) => (
        <label key={letter} className={chosen.includes(letter) ? "on" : ""}>
          <input type="checkbox" data-n={g.first} checked={chosen.includes(letter)} disabled={!!sheet.rows || (!chosen.includes(letter) && chosen.length >= most)} onChange={() => toggle(letter)} />
          <span><strong>{letter}</strong> <Words b={`${b}.${letter}`} text={words} /></span>
        </label>
      ))}
      {sheet.rows ? <Answer n={all.find((n) => !sheet.rows!.get(n)?.right) ?? 0} /> : <p className="hint">{t("chosenOf", { n: chosen.length, total: most })}</p>}
    </fieldset>
  );
}

function Lines({ lines, options, b, flow }: { lines: Line[]; options?: Option[]; b: string; flow?: 1 }) {
  return (
    <div className={flow ? "flow" : ""}>
      {lines.map((line, i) => {
        const bits = line.t.map((bit, k) => (typeof bit === "number" ? <Fragment key={k}><Gap n={bit} options={options} />{/^[^.,;:!?)’”]/.test(`${line.t[k + 1] ?? ""}`) ? " " : ""}</Fragment> : <Fragment key={k}><Words b={`${b}.${i}.${k}`} text={bit} />{" "}</Fragment>));
        const Tag = line.head ? "h4" : "p";
        return <Tag key={i} className={`line ${line.b ? (line.b === "sub" ? "sub" : "dot") : ""} ${line.c ? "mid" : ""}`}>{bits}</Tag>;
      })}
    </div>
  );
}

function Gaps({ g, b }: { g: Group; b: string }) {
  const options = g.options ? known(g.options) : undefined;
  const wide = Math.max(0, ...(g.table ?? []).map((row) => row.length));
  return (
    <>
      {options && <Options g={g} b={b} />}
      {g.table ? (
        <div className="table-box" tabIndex={0} role="region" aria-label={g.title ?? g.ask[0]}>
          <table>
            <tbody>
              {g.table.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => {
                    const inside = <Lines lines={cell} options={options} b={`${b}.${r}.${c}`} />;
                    const span = c === row.length - 1 && row.length < wide ? wide - c : undefined;
                    return r === 0 ? <th key={c} scope="col" colSpan={span}>{inside}</th> : <td key={c} colSpan={span}>{inside}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Lines lines={g.lines ?? []} options={options} b={b} flow={g.flow} />
      )}
    </>
  );
}

function Matching({ g, b }: { g: Group; b: string }) {
  const options = known(g.options);
  return (
    <div className="matching">
      <div>
        {g.over && <h4>{g.over}</h4>}
        {g.items!.map((q) => (
          <p key={q.n} className="pair-line">
            {q.text && <Words b={`${b}.${q.n}`} text={q.text} />}
            <Slot n={q.n} options={options} />
          </p>
        ))}
      </div>
      <Options g={g} b={b} />
    </div>
  );
}

/** One set of questions with its instructions. */
export const Questions = memo(function Questions({ g, part, src }: { g: Group; part: number; src?: string }) {
  const { t } = useText();
  const b = `g${part}.${g.first}`;
  const options = known(g.options);
  return (
    <section className={`group ${g.short ? "short" : ""}`} lang="en" aria-label={t("questionsN", { n: range(g) })}>
      <h3>{g.first === g.last ? `Question ${g.first}` : `Questions ${range(g)}`}</h3>
      {g.ask.map((line, i) => <p key={i} className="ask"><Words b={`${b}.ask${i}`} text={line} /></p>)}
      {g.kind === "judge" && <Meaning options={options.map(([k]) => k)} />}
      {g.title && <h4 className="mid"><Words b={`${b}.title`} text={g.title} /></h4>}
      {g.picture && <img className="exam-picture" src={`${src ?? ""}${g.picture}`} alt={t("pictureFor", { n: range(g) })} />}
      {g.kind === "judge" && g.items!.map((q) => <One key={q.n} n={q.n} text={q.text} options={options} b={b} />)}
      {g.kind === "choice" && g.items!.map((q) => <One key={q.n} n={q.n} text={q.text} options={q.options ?? []} b={b} />)}
      {g.kind === "multi" && <Several g={g} b={b} />}
      {g.kind === "match" && <Matching g={g} b={b} />}
      {g.kind === "gap" && <Gaps g={g} b={b} />}
    </section>
  );
});

const SAYS: Record<string, [string, string]> = {
  TRUE: ["the text agrees", "the text says the opposite"],
  YES: ["the writer agrees", "the writer thinks the opposite"],
};
/** What the three answers mean, in our own words. */
function Meaning({ options }: { options: string[] }) {
  const says = SAYS[options[0] ?? ""];
  if (!says || options.length !== 3) return null;
  return (
    <dl className="meaning">
      <dt>{options[0]}</dt><dd>{says[0]}</dd>
      <dt>{options[1]}</dt><dd>{says[1]}</dd>
      <dt>{options[2]}</dt><dd>the text does not say</dd>
    </dl>
  );
}
