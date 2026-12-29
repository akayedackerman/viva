import { AnimatePresence, motion } from "motion/react";
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Buddy } from "../components/Buddy";
import { Cta, Press, soft, spring } from "../components/Fun";
import { Icon } from "../components/Icon";
import { Problem, problemKey, useJob } from "../components/Pieces";
import { TrialClock } from "../components/Trial";
import { type Key, useText } from "../i18n";
import { api, type Work } from "../lib/api";
import { useApp, useBeat, useHush } from "../lib/app";
import { SLEPT_MS, useWake } from "../lib/awake";
import { effect } from "../lib/effects";
import { swap } from "../lib/route";
import type { Attempt, Opened, PaperSkill, Part, Phase, TextMark } from "../types";
import { Clock } from "./Clock";
import { join, selected } from "./marks";
import { Passage, TaskText } from "./Passage";
import { Questions } from "./Questions";
import { type Playback, useLines, useTape } from "./recording";
import { MarksContext, partNumbers, type Sheet, SheetContext } from "./sheet";

const CHECK_S = 120; // time to check answers after the last recording
const PLACE = 10_000; // `at` is part * PLACE + second for a mock recording
const SAVE_MS = 1200;
export const countWords = (text: string) => text.match(/\S*[\p{L}\p{N}]\S*/gu)?.length ?? 0;

export function Test({ id }: { id: string }) {
  const { t } = useText();
  const { me, ask } = useApp();
  const [attempt, setAttempt] = useState<Opened | null>(null);
  const [problem, setProblem] = useState<Key | null>(null);
  const [trying, setTrying] = useState(false);
  const ends = useRef(0);
  const member = !!me?.profile;
  useEffect(() => {
    api.attempt(id).then(setAttempt, (error) => setProblem(problemKey(error)));
  }, [id, member]); // whoever signs up after the free minute gets the same paper, with the answers
  const tryIt = () =>
    api.tryPaper(id).then((found) => {
      ends.current = performance.now() + (found.trial ?? 0) * 1000;
      setAttempt(found);
      setTrying(true);
    }, (error) => setProblem(problemKey(error)));
  const stop = () => {
    setTrying(false); // the desk saves the answers as it closes
    const left = Math.max(0, (ends.current - performance.now()) / 1000);
    setAttempt((was) => was && { ...was, trial: left, phase: "running" });
    ask(left ? "profile_needed" : "trial_over", id);
  };
  if (problem)
    return (
      <main className="check stack">
        <Buddy mood="sorry" />
        <h1>{t(problem)}</h1>
        <Cta onClick={() => swap("")}>{t("navHome")}</Cta>
      </main>
    );
  if (!attempt) return null;
  if (attempt.trial !== undefined && !trying) return <TrialPage attempt={attempt} left={attempt.trial} start={() => void tryIt()} />;
  return attempt.paper && <Desk attempt={{ ...attempt, paper: attempt.paper }} stop={stop} />;
}

/** Before and after a visitor's free minute. */
function TrialPage({ attempt, left, start }: { attempt: Opened; left: number; start: () => void }) {
  const { t } = useText();
  const { ask } = useApp();
  const begun = attempt.phase !== "ready";
  const back = attempt.source === "mock" ? ["mock", attempt.book!, attempt.test!] : [attempt.skill];
  return (
    <main className="check stack">
      <motion.div className="hero-top" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={soft}>
        <div>
          <p className="quiet" lang="en">{attempt.title}</p>
          <h1>{t(left ? attempt.skill : "trialOver")}</h1>
        </div>
        <Buddy mood={left ? "hello" : "happy"} size={130} />
      </motion.div>
      {left ? (
        <ul className="rules">
          <li>{t("trialRule1")}</li>
          <li>{t("trialRule2")}</li>
          <li>{t("trialRule3")}</li>
        </ul>
      ) : (
        <p className="lead">{t(begun ? "trialOverNote" : "trialUsed")}</p>
      )}
      <div className="row">
        {left ? <Cta onClick={start}>{begun ? t("trialGoOn", { n: Math.ceil(left) }) : t("trialStart")}</Cta> : <Cta onClick={() => ask("trial_over", attempt.key)}>{t("signUpOrIn")}</Cta>}
        {left > 0 && <Press className="toggle" onClick={() => ask("profile_needed", attempt.key)}>{t("signUpOrIn")}</Press>}
        <Press className="toggle" onClick={() => swap(...back)}>{t("back")}</Press>
      </div>
    </main>
  );
}

type Look = { size: 0 | 1 | 2; colours: "white" | "black" | "yellow" };
const usual: Look = { size: 0, colours: "white" };
function firstLook(): Look {
  try {
    return { ...usual, ...JSON.parse(localStorage.getItem("viva-test") ?? "{}") };
  } catch {
    return usual;
  }
}

const RULES: Record<PaperSkill, Key[]> = {
  listening: ["ruleOnce", "ruleCheck", "ruleSpelling", "ruleMarks"],
  reading: ["ruleReading", "ruleSpelling", "ruleMarks"],
  writing: ["ruleWriting", "ruleNoSpell"],
};

/** stop: ends a visitor's free minute, which cannot be handed in. */
function Desk({ attempt, stop }: { attempt: Attempt; stop: () => void }) {
  const { t } = useText();
  const { settings, me, tell } = useApp();
  const { skill, paper } = attempt;
  const mock = attempt.source === "mock";
  const listening = skill === "listening";
  const parts = paper.parts;
  const tasks = paper.tasks;
  const pages = parts?.length ?? tasks?.length ?? 1;

  const trial = attempt.trial;
  const next = useRef<Phase>(attempt.phase === "checking" ? "checking" : "running");
  const [phase, setPhase] = useState<Phase>(trial === undefined ? "ready" : next.current);
  const [answers, setAnswers] = useState(attempt.answers);
  const [flags, setFlags] = useState(attempt.flags);
  const [notes, setNotes] = useState(attempt.notes);
  const first = mock && listening ? Math.min(pages - 1, Math.floor(attempt.at / PLACE)) : listening ? 0 : Math.min(pages - 1, attempt.at);
  const [page, setPage] = useState(first);
  const [current, setCurrent] = useState(() => (parts ? partNumbers(parts[first]!)[0]! : first + 1));
  const [look, setLook] = useState(firstLook);
  const [panel, setPanel] = useState<"look" | "notes" | "end" | "leave" | null>(null);
  const [split, setSplit] = useState(50);
  const [side, setSide] = useState<"text" | "questions">("text");
  const { stage, problem, run } = useJob<{ id: string | null }>();
  const [unmarked, setUnmarked] = useState(false);

  const level = useRef(0);
  const [began, setBegan] = useState(attempt.phase !== "ready");
  const [held, setHeld] = useState(false); // back in the test: the voice waits until the learner presses play
  const tape = useTape(mock && listening ? parts : undefined, { part: first, second: attempt.at % PLACE }, level);
  const lines = useLines(!mock && listening ? attempt.exercise : undefined, paper.lines ?? 0, settings.variety, attempt.at, level);
  const sounding = mock ? tape.state : lines.state;

  useBeat(phase === "ready" ? null : attempt.activity, sounding === "playing");
  useHush(phase !== "ready" && (mock || attempt.minutes !== null || sounding === "playing"));

  // Time. A deadline on the page's own clock; for a mock recording, what is left of the recording.
  const deadline = useRef<number | null>(null);
  const kept = useRef(attempt.left);
  const looked = useRef(performance.now());
  const left = useCallback(() => {
    const gap = performance.now() - looked.current;
    looked.current += gap;
    if (gap > SLEPT_MS && deadline.current !== null) deadline.current += gap; // the computer slept, so the clock did too
    if (kept.current === null) return null;
    if (mock && listening && phase === "running") {
      const more = tape.remaining();
      if (more !== null) kept.current = Math.min(kept.current, more + CHECK_S);
      return more === null ? kept.current : more + CHECK_S;
    }
    if (deadline.current !== null) kept.current = Math.max(0, (deadline.current - performance.now()) / 1000);
    return kept.current;
  }, [mock, listening, phase, tape.remaining]);

  // Saving: a moment after each change, every 15 seconds for the time, and when the window closes.
  const work = useRef<Work>({});
  work.current = { answers, flags, notes, phase: phase === "ready" ? (began ? next.current : "ready") : phase };
  const over = useRef(false);
  const save = useCallback(
    (last = false) => {
      if (over.current) return Promise.resolve();
      const where = tape.place();
      const at = mock && listening ? where.part * PLACE + where.second : listening ? lines.place() : page;
      const time = left();
      return api.keep(attempt.key, { ...work.current, at, ...(time === null ? {} : { left: Math.ceil(time) }) }, last);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [attempt.key, left, page, mock, listening],
  );
  const [saved, setSaved] = useState(true);
  const quietly = useRef(save);
  quietly.current = save;
  const changed = useRef(false);
  useEffect(() => {
    if (!changed.current) {
      changed.current = true;
      return;
    }
    setSaved(false);
    const timer = setTimeout(() => void quietly.current().then(() => setSaved(true), () => {}), SAVE_MS);
    return () => clearTimeout(timer);
  }, [answers, flags, notes, page, phase]);
  useEffect(() => {
    if (phase === "ready") return;
    const timer = setInterval(() => void quietly.current().then(() => setSaved(true), () => {}), 15_000);
    const last = () => void quietly.current(true).catch(() => {});
    addEventListener("pagehide", last);
    return () => {
      clearInterval(timer);
      removeEventListener("pagehide", last);
      last();
    };
  }, [phase]);

  function begin() {
    effect("go");
    const speaking = listening && next.current === "running" && sounding !== "ended";
    setPhase(next.current);
    setBegan(true);
    setHeld(speaking && began);
    if (!(speaking && began)) goOn(speaking);
  }
  /** Starts the clock, and the voice if there is more to hear. */
  function goOn(speaking = true) {
    setHeld(false);
    looked.current = performance.now();
    if (kept.current !== null && !(mock && speaking)) deadline.current ??= performance.now() + kept.current * 1000;
    if (speaking) void (mock ? tape.begin() : lines.begin());
  }
  useWake(() => {
    if (phase === "ready" || stage || trial !== undefined) return;
    left();
    deadline.current = null;
    tape.halt();
    if (sounding === "playing" || sounding === "waiting") lines.pause();
    next.current = phase;
    setPanel(null);
    setPhase("ready");
  });
  useEffect(() => {
    if (trial !== undefined) begin(); // the start button was on the page before
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // After the last recording, two minutes to check the answers.
  useEffect(() => {
    if (tape.state !== "ended" || phase !== "running") return;
    kept.current = Math.min(kept.current ?? CHECK_S, CHECK_S);
    deadline.current = performance.now() + kept.current * 1000;
    setPhase("checking");
  }, [tape.state, phase]);
  // The page follows the recording to the next part, unless the learner is looking elsewhere on purpose.
  const heard = useRef(first);
  useEffect(() => {
    if (tape.part === heard.current) return;
    const was = heard.current;
    heard.current = tape.part;
    if (page === was) turn(tape.part);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tape.part]);

  const handing = useRef(false);
  const handIn = useCallback(async () => {
    if (trial !== undefined) return stop();
    if (handing.current) return; // pressed twice, or pressed as the time ran out
    handing.current = true;
    tape.halt();
    if (listening && !mock && lines.state !== "ended") lines.pause();
    setPanel(null);
    setUnmarked(false);
    await quietly.current().catch(() => {});
    over.current = true;
    const done = await run(() => api.handIn(attempt.key, settings.variety));
    if (done?.id) return swap("paper", done.id);
    over.current = handing.current = false; // not marked: the paper is still open
    setUnmarked(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt.key, run, settings.variety, trial, lines.state]);

  const numbers = useMemo(() => (parts ? parts.map(partNumbers) : (tasks ?? []).map((_, i) => [i + 1])), [parts, tasks]);
  const all = numbers.flat();
  const blank = all.filter((n) => !answers[n]?.trim()).length;

  function turn(to: number, n = numbers[to]?.[0]) {
    if (to < 0 || to >= pages) return;
    setPage(to);
    if (n) setCurrent(n);
  }
  function jump(n: number) {
    const to = numbers.findIndex((list) => list.includes(n));
    turn(to, n);
    setSide("questions");
    requestAnimationFrame(() => {
      const place = document.getElementById(`q${n}`);
      place?.scrollIntoView({ block: "center", behavior: "smooth" });
      document.querySelector<HTMLElement>(`[data-n="${n}"]`)?.focus({ preventScroll: true });
    });
  }
  const step = (by: number) => {
    const next = all[all.indexOf(current) + by];
    if (next) jump(next);
  };

  const sheet = useMemo<Sheet>(
    () => ({
      get: (n) => answers[n] ?? "",
      set: (n, value) => setAnswers((old) => ({ ...old, [n]: value })),
      visit: setCurrent,
    }),
    [answers],
  );

  // Highlights and notes
  const paperBox = useRef<HTMLDivElement>(null);
  const [tool, setTool] = useState<{ box: DOMRect; mark?: number; pick?: NonNullable<ReturnType<typeof selected>> } | null>(null);
  const [writing, setWriting] = useState<string | null>(null);
  const [meaning, setMeaning] = useState<{ word: string; busy: boolean; found?: { meaning: string; zh: string; example: string } } | null>(null);
  const openMark = useCallback((mark: number, box: DOMRect) => {
    asking.current++;
    setWriting(null);
    setMeaning(null);
    setTool({ box, mark });
  }, []);
  const marksValue = useMemo(() => ({ marks: notes, open: openMark }), [notes, openMark]);
  const lift = () => {
    const found = paperBox.current && selected(paperBox.current);
    if (!found) return;
    asking.current++;
    setWriting(null);
    setMeaning(null);
    setTool({ box: found.box, pick: found });
  };
  const asking = useRef(0);
  const closeTool = () => {
    asking.current++;
    setTool(null);
    setWriting(null);
    setMeaning(null);
  };
  function mark(note?: string) {
    if (tool?.pick) {
      let next = notes;
      tool.pick.places.forEach((place, i) => (next = join(next, { ...place, id: Date.now() + i, ...(note && i === 0 ? { note } : {}) })));
      setNotes(next);
      getSelection()?.removeAllRanges();
    } else if (tool?.mark !== undefined) setNotes(notes.map((m) => (m.id === tool.mark ? { ...m, note: note || undefined } : m)));
    effect("mark");
    closeTool();
  }
  async function explain() {
    if (!tool?.pick) return;
    const { text, sentence } = tool.pick;
    const mine = ++asking.current;
    setMeaning({ word: text, busy: true });
    try {
      const found = await api.word(text, sentence);
      if (mine === asking.current) setMeaning({ word: text, busy: false, found }); // or the learner is at another word by now
    } catch (error) {
      if (mine !== asking.current) return;
      closeTool();
      tell(t(problemKey(error)));
    }
  }
  async function keepWord() {
    const found = meaning?.found;
    if (!found) return;
    await api.addCard({ kind: "word", front: meaning.word, back: `${found.meaning} ${found.zh}`, note: found.example, source: attempt.title }).then(() => tell(t("wordKept")), () => {});
    closeTool();
  }
  useEffect(() => {
    if (!tool) return;
    const away = (e: PointerEvent) => !(e.target as Element).closest?.(".mark-tool, mark") && closeTool();
    const key = (e: KeyboardEvent) => e.key === "Escape" && closeTool();
    addEventListener("pointerdown", away);
    addEventListener("keydown", key);
    return () => {
      removeEventListener("pointerdown", away);
      removeEventListener("keydown", key);
    };
  }, [tool]);

  const setTheLook = (next: Partial<Look>) => {
    const now = { ...look, ...next };
    setLook(now);
    localStorage.setItem("viva-test", JSON.stringify(now));
  };
  const leave = () => {
    void quietly.current().catch(() => {}).then(() => {
      const back = mock ? ["mock", attempt.book!, attempt.test!] : [skill];
      swap(...back);
      tell(t("keptForLater"));
    });
  };
  const open = tool?.mark !== undefined ? notes.find((m) => m.id === tool.mark) : undefined;

  if (stage || unmarked)
    return (
      <main className="check stack">
        <div className="hero-top">
          <h1>{t(unmarked ? "notMarked" : "marking")}</h1>
          <Buddy mood={unmarked ? "sorry" : "thinking"} />
        </div>
        {unmarked ? (
          <>
            <p>{t("notMarkedNote")}</p>
            <Problem text={problem} />
            <div className="row">
              <Cta onClick={() => void handIn()}>{t("tryAgain")}</Cta>
              <Press className="toggle" onClick={() => { setUnmarked(false); setHeld(tape.state === "paused" || lines.state === "paused"); }}>{t("backToPaper")}</Press>
            </div>
          </>
        ) : (
          <Marking stage={stage!} skill={skill} />
        )}
      </main>
    );

  if (phase === "ready")
    return (
      <main className="check stack">
        <motion.div className="hero-top" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={soft}>
          <div>
            <p className="quiet">{attempt.title}</p>
            <h1>{t(skill)}</h1>
          </div>
          <Buddy mood="hello" size={130} />
        </motion.div>
        <ul className="facts">
          <li><Icon name="clock" /> {attempt.minutes ? t("minutes", { n: began && attempt.left !== null ? Math.max(1, Math.ceil(attempt.left / 60)) : attempt.minutes }) : t("noLimit")}{began && attempt.left !== null && ` ${t("stillLeft")}`}</li>
          <li><Icon name="text" /> {skill === "writing" ? t("tasksN", { n: pages }) : t("questionsCount", { n: all.length })}</li>
          {mock && <li><Icon name="mock" /> {t("partsN", { n: pages })}</li>}
        </ul>
        <ol className="rules">
          {RULES[skill].filter((rule) => (mock || rule !== "ruleCheck") && (attempt.minutes || rule !== "ruleReading")).map((rule) => <li key={rule}>{t(!mock && rule === "ruleOnce" ? "ruleAgain" : rule)}</li>)}
          {!mock && <li>{t("ruleAi")}</li>}
        </ol>
        {listening && mock && (
          <label className="row volume">
            <Icon name="sound" /> {t("volume")}
            <input type="range" min="0" max="1" step="0.05" value={tape.volume} onChange={(e) => tape.setVolume(+e.target.value)} />
          </label>
        )}
        <div className="row">
          <Cta onClick={begin}>{t(began ? "continueTest" : "startTest")}</Cta>
          <Press className="toggle" onClick={() => (mock ? swap("mock", attempt.book!, attempt.test!) : swap(skill))}>{t("notNow")}</Press>
        </div>
      </main>
    );

  const part = parts?.[page];
  const task = tasks?.[page];
  const reading = skill === "reading";
  const two = reading || skill === "writing";
  const groups = part && part.groups.map((g) => <Questions key={g.first} g={g} part={part.n} src={part.src} />);
  return (
    <SheetContext value={sheet}>
      <MarksContext value={marksValue}>
        <div className={`exam size-${look.size} ${look.colours}`} style={{ "--split": `${split}%` } as CSSProperties}>
          <header className="exam-top">
            <p className="exam-who"><b>{me?.profile?.username ?? t("guest")}</b><span>{attempt.title}</span></p>
            <Clock left={left} running={!stage} done={() => void handIn()} quiet={listening} />
            <div className="exam-tools">
              {trial !== undefined && <TrialClock seconds={trial} end={stop} quiet={listening} />}
              <span className="quiet small" role="status">{t(saved ? "saved" : "saving")}</span>
              {listening && <Player mock={mock} state={sounding} play={() => goOn()} tape={tape} lines={lines} />}
              <button className="exam-button" aria-expanded={panel === "notes"} onClick={() => setPanel(panel === "notes" ? null : "notes")}><Icon name="notebook" size={18} /> {t("notesList")}</button>
              <button className="exam-button" aria-expanded={panel === "look"} aria-label={t("textAndColours")} title={t("textAndColours")} onClick={() => setPanel(panel === "look" ? null : "look")}><Icon name="text" size={18} /></button>
              <button className="exam-button" onClick={() => setPanel("leave")}>{t("leave")}</button>
              <button className="exam-button main" onClick={() => (trial === undefined ? setPanel("end") : stop())}>{t("finish")}</button>
            </div>
          </header>

          <div className="exam-part" lang="en">
            <h2>{task ? `Part ${page + 1}` : `Part ${part!.n}`}</h2>
            <p>{task ? "" : reading ? `Read the text and answer questions ${numbers[page]![0]}–${numbers[page]!.at(-1)}.` : `Listen and answer questions ${numbers[page]![0]}–${numbers[page]!.at(-1)}.`}</p>
          </div>
          {held && (
            <p className="exam-note held" role="status">
              {t("heldNote")} <button className="exam-button main" autoFocus onClick={() => goOn()}><Icon name="play" size={18} /> {t("playIt")}</button>
            </p>
          )}
          {phase === "checking" && <p className="exam-note" role="status">{t("checkNow")}</p>}

          {two && (
            <div className="exam-sides" role="group" aria-label={t("showSide")}>
              <button aria-pressed={side === "text"} onClick={() => setSide("text")}>{t(task ? "theTask" : "theText")}</button>
              <button aria-pressed={side === "questions"} onClick={() => setSide("questions")}>{t(task ? "yourText" : "theQuestions")}</button>
            </div>
          )}

          <div ref={paperBox} className={`exam-paper ${two ? `two ${side}` : ""}`} onPointerUp={() => setTimeout(lift)} onKeyUp={(e) => e.shiftKey && lift()}>
            {two && (
              <>
                <div className="pane" key={`left${page}`} tabIndex={0} role="region" aria-label={t(task ? "theTask" : "theText")}>
                  {task ? <TaskText task={task} n={page} count={pages} src={paper.src} /> : <Passage part={part!} />}
                </div>
                <Divider split={split} move={setSplit} />
              </>
            )}
            <div className="pane" key={`right${page}`} tabIndex={task ? -1 : 0} role="region" aria-label={t(task ? "yourText" : "theQuestions")}>
              {task ? <Essay text={answers[page + 1] ?? ""} need={task.words} write={(text) => sheet.set(page + 1, text)} /> : groups}
            </div>
          </div>

          <footer className="exam-foot">
            {!task && (
              <label className="review">
                <input type="checkbox" checked={flags.includes(current)} onChange={(e) => setFlags(e.target.checked ? [...flags, current] : flags.filter((n) => n !== current))} />
                <Icon name="flag" size={18} /> {t("review")} {current}
              </label>
            )}
            <nav aria-label={t("theQuestions")}>
              {numbers.map((list, i) => {
                const done = list.filter((n) => answers[n]?.trim()).length;
                return (
                  <div key={i} className={i === page ? "part-nav on" : "part-nav"}>
                    <button onClick={() => turn(i)} aria-current={i === page ? "step" : undefined}>
                      <b>Part {i + 1}</b> {i !== page && !task && <span>{t("doneOf", { n: done, total: list.length })}</span>}
                      {task && <span>{t("wordsN", { n: countWords(answers[i + 1] ?? "") })}</span>}
                    </button>
                    {i === page && !task && list.map((n) => (
                      <button
                        key={n}
                        className={`num-nav ${answers[n]?.trim() ? "done" : ""} ${flags.includes(n) ? "flagged" : ""}`}
                        aria-current={n === current ? "true" : undefined}
                        aria-label={`${t("question", { n })}${answers[n]?.trim() ? `, ${t("answered")}` : ""}${flags.includes(n) ? `, ${t("review")}` : ""}`}
                        onClick={() => jump(n)}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                );
              })}
            </nav>
            {!task && (
              <div className="step">
                <button className="exam-button" aria-label={t("previous")} disabled={current === all[0]} onClick={() => step(-1)}><Icon name="back" /></button>
                <button className="exam-button" aria-label={t("following")} disabled={current === all.at(-1)} onClick={() => step(1)}><Icon name="next" /></button>
              </div>
            )}
          </footer>

          {tool && (
            <div className="mark-tool" role="dialog" aria-label={t("highlight")} style={{ left: Math.max(10, Math.min(innerWidth - 330, tool.box.left)), top: tool.box.bottom + 230 > innerHeight ? undefined : tool.box.bottom + 8, bottom: tool.box.bottom + 230 > innerHeight ? innerHeight - tool.box.top + 8 : undefined }}>
              {meaning ? (
                meaning.busy ? <p role="status">{t("lookingUp")}</p> : (
                  <>
                    <p><b lang="en">{meaning.word}</b> <span lang="zh-CN">{meaning.found!.zh}</span></p>
                    <p lang="en">{meaning.found!.meaning}</p>
                    <p lang="en" className="quiet small">{meaning.found!.example}</p>
                    <button className="exam-button main" onClick={() => void keepWord()}>{t("keepWord")}</button>
                  </>
                )
              ) : writing !== null ? (
                <>
                  <textarea autoFocus value={writing} maxLength={500} aria-label={t("yourNote")} onChange={(e) => setWriting(e.target.value)} />
                  <button className="exam-button main" onClick={() => mark(writing.trim())}>{t("save")}</button>
                </>
              ) : (
                <>
                  {open?.note && <p>{open.note}</p>}
                  <div className="row">
                    {tool.pick && <button className="exam-button" onClick={() => mark()}>{t("highlight")}</button>}
                    <button className="exam-button" onClick={() => setWriting(open?.note ?? "")}>{t(open?.note ? "changeNote" : "note")}</button>
                    {open && <button className="exam-button" onClick={() => { setNotes(notes.filter((m) => m !== open)); closeTool(); }}>{t("removeMark")}</button>}
                    {!mock && trial === undefined && tool.pick && tool.pick.text.length <= 60 && <button className="exam-button" onClick={() => void explain()}>{t("explain")}</button>}
                  </div>
                </>
              )}
            </div>
          )}

          <AnimatePresence>
            {panel === "look" && <LookPanel look={look} set={setTheLook} close={() => setPanel(null)} />}
            {panel === "notes" && <NotesPanel notes={notes} parts={parts} close={() => setPanel(null)} remove={(id) => setNotes(notes.filter((m) => m.id !== id))} />}
            {(panel === "end" || panel === "leave") && (
              <motion.div className="veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <motion.div className="ask-box" role="alertdialog" aria-modal="true" aria-label={t(panel === "end" ? "finishSure" : "leaveSure")} initial={{ scale: 0.8, y: 40 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.9 }} transition={spring}>
                  <h2>{t(panel === "end" ? "finishSure" : "leaveSure")}</h2>
                  {panel === "end" ? (
                    <>
                      {!task && <p>{blank ? t("blankN", { n: blank }) : t("noBlank")}</p>}
                      {flags.length > 0 && <p>{t("flaggedN", { n: flags.length })}</p>}
                      {task && tasks!.map((x, i) => <p key={i}>{t("partWords", { part: i + 1, n: countWords(answers[i + 1] ?? ""), need: x.words })}</p>)}
                    </>
                  ) : (
                    <p>{t(mock && listening ? "leaveListening" : "leaveNote")}</p>
                  )}
                  <div className="row">
                    <button className="cta" autoFocus onClick={() => (panel === "end" ? void handIn() : leave())}>{t(panel === "end" ? "finishYes" : "leaveYes")}</button>
                    <button className="toggle" onClick={() => setPanel(null)}>{t("backToPaper")}</button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </MarksContext>
    </SheetContext>
  );
}

function Player({ mock, state, play, tape, lines }: { mock: boolean; state: Playback; play: () => void; tape: ReturnType<typeof useTape>; lines: ReturnType<typeof useLines> }) {
  const { t } = useText();
  if (mock)
    return (
      <span className="player-mini">
        <span role="status" className="small">{t(state === "failed" ? "soundFailed" : state === "ended" ? "tapeOver" : state === "off" || state === "paused" ? "tapePaused" : "tapePlaying")}</span>
        {state === "failed" && <button className="exam-button" onClick={play}>{t("tryAgain")}</button>}
        <label className="volume"><Icon name="sound" size={18} /><span className="sr">{t("volume")}</span><input type="range" min="0" max="1" step="0.05" value={tape.volume} onChange={(e) => tape.setVolume(+e.target.value)} /></label>
      </span>
    );
  const on = state === "playing" || state === "waiting";
  return (
    <span className="player-mini">
      <button className="exam-button" onClick={() => (on ? lines.pause() : play())}>
        <Icon name={on ? "pause" : "play"} size={18} /> {t(state === "waiting" ? "loadingSound" : on ? "pauseIt" : state === "ended" ? "playAgain" : "playIt")}
      </button>
      {state === "paused" && <button className="exam-button" onClick={lines.again}>{t("fromStart")}</button>}
      {state === "failed" && <span role="alert" className="small">{t("soundFailed")}</span>}
    </span>
  );
}

function Divider({ split, move }: { split: number; move: (split: number) => void }) {
  const { t } = useText();
  const fit = (v: number) => move(Math.max(25, Math.min(75, v)));
  return (
    <div
      className="divider"
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={t("divider")}
      aria-valuenow={Math.round(split)}
      aria-valuemin={25}
      aria-valuemax={75}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const box = e.currentTarget.parentElement!.getBoundingClientRect();
        fit(((e.clientX - box.left) / box.width) * 100);
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") fit(split - 4);
        if (e.key === "ArrowRight") fit(split + 4);
      }}
    />
  );
}

function Essay({ text, need, write }: { text: string; need: number; write: (text: string) => void }) {
  const { t } = useText();
  const words = countWords(text);
  return (
    <div className="essay">
      <textarea lang="en" value={text} onChange={(e) => write(e.target.value)} maxLength={20_000} spellCheck={false} autoCorrect="off" autoCapitalize="off" autoComplete="off" aria-label={t("yourText")} />
      <p className={words >= need ? "enough" : ""}>{t("wordCount", { n: words })} {words < need && <span className="quiet">{t("wordsNeeded", { n: need })}</span>}</p>
    </div>
  );
}

function LookPanel({ look, set, close }: { look: Look; set: (next: Partial<Look>) => void; close: () => void }) {
  const { t } = useText();
  return (
    <motion.aside className="exam-panel" aria-label={t("textAndColours")} initial={{ x: 340 }} animate={{ x: 0 }} exit={{ x: 340 }} transition={spring}>
      <button className="exam-button" onClick={close}>{t("close")}</button>
      <h2>{t("textSize")}</h2>
      {([["sizeUsual", 0], ["sizeLarge", 1], ["sizeLargest", 2]] as const).map(([name, size]) => (
        <label key={size}><input type="radio" name="size" checked={look.size === size} onChange={() => set({ size })} /> {t(name)}</label>
      ))}
      <h2>{t("colours")}</h2>
      {([["blackOnWhite", "white"], ["whiteOnBlack", "black"], ["yellowOnBlack", "yellow"]] as const).map(([name, colours]) => (
        <label key={colours}><input type="radio" name="colours" checked={look.colours === colours} onChange={() => set({ colours })} /> {t(name)}</label>
      ))}
    </motion.aside>
  );
}

/** Every highlight with the words it covers. */
function NotesPanel({ notes, parts, close, remove }: { notes: TextMark[]; parts?: Part[]; close: () => void; remove: (id: number) => void }) {
  const { t } = useText();
  const words = (m: TextMark) => {
    const shown = document.querySelector(`[data-b="${CSS.escape(m.b)}"]`)?.textContent;
    const place = /^p(\d+)\.(\d+)$/.exec(m.b);
    const text = shown ?? (place ? parts?.find((p) => p.n === +place[1]!)?.paras?.[+place[2]!]?.text : undefined);
    return text ? `“${text.slice(m.start, m.end)}”` : t("elsewhere");
  };
  return (
    <motion.aside className="exam-panel" aria-label={t("notesList")} initial={{ x: 340 }} animate={{ x: 0 }} exit={{ x: 340 }} transition={spring}>
      <button className="exam-button" onClick={close}>{t("close")}</button>
      <h2>{t("notesList")}</h2>
      {notes.length === 0 && <p>{t("noNotes")}</p>}
      <ul>
        {notes.map((m) => (
          <li key={m.id}>
            <p lang="en">{words(m)}</p>
            {m.note && <p><b>{m.note}</b></p>}
            <button className="link small" onClick={() => remove(m.id)}>{t("removeMark")}</button>
          </li>
        ))}
      </ul>
    </motion.aside>
  );
}

const STAGES = ["grading", "correcting", "advising"] as const;
const STAGE_TEXT: Record<(typeof STAGES)[number], Key> = { grading: "stageGrading", correcting: "stageCorrecting", advising: "stageAdvising" };

function Marking({ stage, skill }: { stage: { stage: string; task?: number; tasks?: number }; skill: PaperSkill }) {
  const { t } = useText();
  if (skill !== "writing") return <p className="quiet">{t("oneMoment")}</p>;
  const at = STAGES.indexOf(stage.stage as (typeof STAGES)[number]);
  return (
    <>
      {(stage.tasks ?? 1) > 1 && <p>{t("taskOf", { n: stage.task ?? 1, total: stage.tasks! })}</p>}
      <ol className="stages" aria-live="polite">
        {STAGES.map((name, i) => <li key={name} className={i < at ? "done" : i === at ? "now" : ""}>{t(STAGE_TEXT[name])}</li>)}
      </ol>
      <p className="quiet">{t("writingNote")}</p>
    </>
  );
}
