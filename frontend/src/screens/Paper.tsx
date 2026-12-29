import { motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { Buddy } from "../components/Buddy";
import { Burst, CountUp, Cta, group, item, Press, spring } from "../components/Fun";
import { Icon } from "../components/Icon";
import { Meter, PageHead, PrintButton, Problem, problemKey } from "../components/Pieces";
import { Reward } from "../components/Reward";
import { type Key, reasonKey, useText } from "../i18n";
import { api } from "../lib/api";
import { useApp } from "../lib/app";
import { effect } from "../lib/effects";
import { go, href } from "../lib/route";
import { playWhen, readAloud } from "../lib/voice";
import { cut } from "../test/marks";
import { Passage, TaskText } from "../test/Passage";
import { Questions } from "../test/Questions";
import { type Sheet, SheetContext } from "../test/sheet";
import type { Group, MarkedPaper, MarkedTask, Part } from "../types";

/** A marked paper: the score, every answer, and why. */
export function Paper({ id }: { id: string }) {
  const { t } = useText();
  const { refresh } = useApp();
  const [paper, setPaper] = useState<MarkedPaper | null>(null);
  const [problem, setProblem] = useState<Key | null>(null);
  useEffect(() => {
    api.paper(id).then(setPaper, (error) => setProblem(problemKey(error)));
    void refresh();
  }, [id, refresh]);
  if (!paper) return <Problem text={problem} />;
  const mock = paper.source === "mock";
  const share = paper.total ? (paper.correct ?? 0) / paper.total : (paper.band ?? 0) / 9;
  const back: [string, string][] = mock ? [["#/mock", t("navMock")], [href("mock", paper.book!, paper.test!), paper.title]] : [[`#/${paper.skill}`, t(paper.skill)]];
  const fresh = Date.now() - Date.parse(paper.created) < 120_000;
  return (
    <motion.div variants={group} initial="hidden" animate="shown">
      <PageHead title={mock ? t(paper.skill) : paper.title} up={back}><PrintButton /></PageHead>
      <div className="paper-top">
        <motion.div variants={item} className="score">
          <div className="num big">
            {paper.band != null ? <CountUp to={paper.band} digits={1} /> : <><CountUp to={paper.correct ?? 0} /><small>/{paper.total}</small></>}
            {fresh && share >= 0.6 && <Burst />}
          </div>
          <p>{paper.band != null ? t(mock && paper.total ? "aboutBand" : "estimateWriting") : t("correctWord")}</p>
          {paper.band != null && paper.total != null && <p className="quiet">{t("correctOf", { n: paper.correct ?? 0, total: paper.total })}</p>}
        </motion.div>
        <motion.div variants={item} className="stack">
          <div className="row"><Buddy mood={share >= 0.6 ? "happy" : "hello"} size={104} /><p className="lead">{t(share >= 0.85 ? "praiseHigh" : share >= 0.6 ? "praiseGood" : "praiseTry")}</p></div>
          {paper.reward && <Reward reward={paper.reward} />}
          <Again paper={paper} />
        </motion.div>
      </div>
      {paper.simulated && <p className="notice inline">{t("simulated")}</p>}
      {paper.tasks ? <Written paper={paper} tasks={paper.tasks} /> : <Marked paper={paper} />}
      <p className="quiet small section">{t(paper.tasks ? "writingLimits" : mock ? "bandNote" : "aiMade")}</p>
    </motion.div>
  );
}

function Again({ paper }: { paper: MarkedPaper }) {
  const { t } = useText();
  const { tell } = useApp();
  async function mock(shuffle: boolean) {
    if (paper.skill === "speaking" as never) return;
    try {
      go("test", (await api.startMock(paper.book!, paper.test!, paper.skill, shuffle)).key);
    } catch (error) {
      tell(t(problemKey(error)));
    }
  }
  if (paper.source === "practice")
    return <div className="row"><Cta onClick={() => go(paper.skill)}><Icon name="sparkle" /> {t(paper.skill === "writing" ? "newTask" : "newExercise")}</Cta></div>;
  return (
    <div className="row">
      <Press className="toggle" onClick={() => void mock(false)}><Icon name="repeat" size={18} /> {t("sameAsLast")}</Press>
      {!paper.tasks && <Press className="toggle" onClick={() => void mock(true)}><Icon name="shuffle" size={18} /> {t("shuffle")}</Press>}
      <a className="link" href={href("mock", paper.book!, paper.test!)}>{t("otherSkill")}</a>
    </div>
  );
}

const holds = (g: Group, n: number) => n >= g.first && n <= g.last;

function Marked({ paper }: { paper: MarkedPaper }) {
  const { t } = useText();
  const { settings, tell } = useApp();
  const rows = paper.rows ?? [];
  const byNumber = useMemo(() => new Map(rows.map((r) => [r.n, r])), [rows]);
  const sheet = useMemo<Sheet>(() => ({ get: (n) => byNumber.get(n)?.given ?? "", set: () => {}, visit: () => {}, rows: byNumber }), [byNumber]);
  const parts: Part[] = paper.paper?.parts ?? [];
  const [page, setPage] = useState(0);
  const [proof, setProof] = useState<string | undefined>();
  const [kept, setKept] = useState<Set<number>>(new Set());
  const wrong = rows.filter((r) => !r.right);
  const part = parts[page];
  const jump = (n: number) => {
    effect("mark");
    const to = parts.findIndex((p) => p.groups.some((g) => holds(g, n)));
    if (to >= 0) setPage(to);
    setProof(paper.proof?.[n]);
    requestAnimationFrame(() => document.getElementById(`q${n}`)?.scrollIntoView({ block: "center", behavior: "smooth" }));
  };
  const question = (n: number) => {
    for (const g of parts.flatMap((p) => p.groups)) {
      if (!holds(g, n)) continue;
      const asked = g.items?.find((i) => i.n === n)?.text ?? g.text;
      if (asked) return asked;
      const lines = [...(g.lines ?? []), ...(g.table?.flat(2) ?? [])];
      const line = lines.find((l) => l.t.includes(n));
      if (line) return line.t.map((b) => (b === n ? "…" : typeof b === "number" ? "(…)" : b)).join(" ");
      return g.ask[0] ?? `${n}`;
    }
    return `${n}`;
  };
  const keep = (n: number, answer: string) =>
    api.addCard({ kind: "answer", front: question(n).slice(0, 400), back: answer.slice(0, 400), note: paper.proof?.[n]?.slice(0, 400) ?? "", source: paper.title.slice(0, 80) }).then(() => {
      setKept(new Set(kept).add(n));
      tell(t("wordKept"));
    }, (error) => tell(t(problemKey(error))));
  const hear = (i: number) => void playWhen(api.exerciseLine((paper as MarkedPaper & { exercise: string }).exercise, i, settings.variety)).catch(() => tell(t("engine_failed")));
  return (
    <>
      <motion.section variants={item} className="section">
        <h2>{t("everyAnswer")}</h2>
        <div className="answer-grid">
          {rows.map((r) => (
            <motion.button key={r.n} className={r.right ? "right" : r.given ? "wrong" : "blank"} onClick={() => jump(r.n)} whileHover={{ scale: 1.12 }} transition={spring} aria-label={`${t("question", { n: r.n })}: ${t(r.right ? "right" : r.given ? "wrong" : "blankWord")}`}>
              {r.n}<Icon name={r.right ? "check" : "close"} size={13} />
            </motion.button>
          ))}
        </div>
      </motion.section>
      {wrong.length > 0 && (
        <motion.section variants={item} className="section">
          <h2>{t("lookAgain")}</h2>
          <ul className="missed">
            {wrong.map((r) => (
              <li key={r.n}>
                <button className="q-n wrong" onClick={() => jump(r.n)} aria-label={t("showQuestion", { n: r.n })}>{r.n}</button>
                <div>
                  <p lang="en">{question(r.n)}</p>
                  <p className="small"><span className="quiet">{t("yourWord")}{t("colon")}</span><span lang="en" className="fix">{r.given || t("blank")}</span> <span className="quiet its-answer">{t("answerIs")}{t("colon")}</span><b lang="en" className="good">{r.answer}</b></p>
                  {paper.proof?.[r.n] && <p className="small quiet" lang="en">“{paper.proof[r.n]}”</p>}
                </div>
                <button className="toggle" disabled={kept.has(r.n)} onClick={() => void keep(r.n, r.answer)}><Icon name={kept.has(r.n) ? "check" : "notebook"} size={18} /> {t(kept.has(r.n) ? "keptIt" : "keepIt")}</button>
              </li>
            ))}
          </ul>
        </motion.section>
      )}
      {part && (
        <section className="section">
          <h2>{t("wholePaper")}</h2>
          {parts.length > 1 && (
            <div className="tabs" role="group" aria-label={t("wholePaper")}>
              {parts.map((_, i) => (
                <button key={i} aria-pressed={i === page} aria-current={i === page ? "page" : undefined} onClick={() => { setPage(i); setProof(undefined); }}>
                  Part {i + 1}{i === page && <motion.i layoutId="paper-tab" className="underline" transition={spring} />}
                </button>
              ))}
            </div>
          )}
          {paper.skill === "listening" && paper.source === "mock" && <audio key={`${part.src}${page}`} className="tape" controls preload="none" src={`${part.src}l${page + 1}.mp3`} aria-label={t("playIt")} />}
          <SheetContext value={sheet}>
            <div className={part.paras ? "look-back two" : "look-back"}>
              {part.paras && <div className="sheet"><Passage part={part} proof={proof} /></div>}
              <div className="sheet exam-sheet">{part.groups.map((g) => <Questions key={g.first} g={g} part={part.n} src={part.src} />)}</div>
            </div>
          </SheetContext>
          {paper.script && (
            <details className="script" open>
              <summary>{t("transcript")}</summary>
              {paper.script.map(([who, text], i) => (
                <p key={i} className={who} lang="en">
                  <button className="icon-button" aria-label={t("hearLine")} onClick={() => hear(i)}><Icon name="play" size={16} /></button>
                  {proof && text.includes(proof) ? <mark className="proof">{text}</mark> : text}
                </p>
              ))}
            </details>
          )}
        </section>
      )}
      {!paper.paper && <p className="notice inline">{t("paperGone")}</p>}
    </>
  );
}

const CRITERIA = ["task", "coherence", "vocabulary", "grammar"] as const;

function Written({ paper, tasks }: { paper: MarkedPaper; tasks: MarkedTask[] }) {
  const { t } = useText();
  const [page, setPage] = useState(0);
  const task = tasks[page]!;
  const asked = paper.paper?.tasks?.[page];
  return (
    <section className="section">
      {tasks.length > 1 && (
        <div className="tabs" role="group" aria-label={t("theTask")}>
          {tasks.map((x, i) => (
            <button key={i} aria-current={i === page ? "page" : undefined} aria-pressed={i === page} onClick={() => setPage(i)}>
              {t("taskN", { n: i + 1 })} {x.band !== null && <b>{x.band.toFixed(1)}</b>}{i === page && <motion.i layoutId="task-tab" className="underline" transition={spring} />}
            </button>
          ))}
        </div>
      )}
      <WrittenTask key={page} task={task} />
      {asked && <details><summary>{t("seeTask")}</summary><div className="sheet"><TaskText task={asked} n={page} count={tasks.length} src={paper.paper?.src} /></div></details>}
    </section>
  );
}

function WrittenTask({ task }: { task: MarkedTask }) {
  const { t, lang } = useText();
  const { settings } = useApp();
  const [picked, setPicked] = useState<number | null>(task.marks.length ? 0 : null);
  const mark = picked === null ? null : task.marks[picked];
  const pieces = cut(task.text, task.marks.map((m, i) => ({ id: i, b: "", start: m.start_ms, end: m.end_ms })));
  return (
    <>
      {task.reason && <p className="notice inline">{t(task.reason === "too_short" ? "tooShort" : reasonKey(task.reason))}</p>}
      <div className="scale">
        {CRITERIA.map((c) => {
          const found = task.criteria[c];
          return found && (
            <div key={c}>
              <span>{t(c === "task" ? "answersTask" : c)}</span>
              <Meter share={found.band / 9} />
              <b><CountUp to={found.band} /></b>
              <p className="quiet small">{found.comment[lang]}</p>
            </div>
          );
        })}
      </div>
      <h2 className="section">{t("yourText")} <span className="quiet small">{t("wordsOf", { n: task.words, need: task.need })}</span></h2>
      <div className="written">
        <div className="sheet essay-text" lang="en">
          {task.text ? pieces.map((piece, i) => {
            const m = piece.mark && task.marks[piece.mark.id];
            return m ? (
              <button key={i} className={`in-text ${m.kind}`} aria-pressed={picked === piece.mark!.id} onClick={() => { effect("mark"); setPicked(piece.mark!.id); }}>{piece.text}</button>
            ) : <span key={i}>{piece.text}</span>;
          }) : t("blank")}
        </div>
        <div className="note" aria-live="polite">
          {mark ? (
            <motion.div key={picked} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
              <h3 className={mark.kind}>{t(mark.kind)}</h3>
              <p className="said" lang="en">“{mark.kind === "fix" ? <del>{mark.quote}</del> : mark.quote}”</p>
              {mark.better && <p className="better" lang="en">“{mark.better}” <button className="link small" onClick={() => void readAloud(mark.better.slice(0, 300), settings.variety).catch(() => {})}>{t("hearBetter")}</button></p>}
              <p>{mark.why?.[lang]}</p>
              {mark.kind === "fix" && <p className="quiet small">{t("inNotebook")}</p>}
            </motion.div>
          ) : <p>{t(task.corrections_checked ? "noMistakes" : "unchecked")}</p>}
        </div>
      </div>
      {task.next_steps.length > 0 && <div className="next section"><h2>{t("nextTitle")}</h2><p className="quiet small">{t("nextNote")}</p><ol>{task.next_steps.map((s, i) => <li key={i}>{s[lang]}</li>)}</ol></div>}
    </>
  );
}
