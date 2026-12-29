import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { Buddy } from "../components/Buddy";
import { Cta, Press, soft } from "../components/Fun";
import { Icon } from "../components/Icon";
import { Choice, PageHead, Problem, problemKey, useJob } from "../components/Pieces";
import { TrialNote } from "../components/Trial";
import { type Key, useText } from "../i18n";
import { api } from "../lib/api";
import { useApp } from "../lib/app";
import { effect } from "../lib/effects";
import { go } from "../lib/route";
import { Passage } from "../test/Passage";
import { type Difficulty, DIFFICULTIES, type PaperResult, type PaperSkill, type Setting, type Waiting } from "../types";

/** The four levels, with what each one changes in this kind of work. */
export const levelPicks = (t: ReturnType<typeof useText>["t"], work: "paper" | "talk" | "job" | "intro" | "sound" = "paper") => DIFFICULTIES.map((d) => ({ value: d, label: t(d), note: t(`${d}_${work}` as Key) }));

const LENGTHS = { reading: { short: [5, 7], medium: [8, 13], long: [12, 20] }, listening: { short: [5, 5], medium: [7, 8], long: [10, 12] } } as const;
type Length = "short" | "medium" | "long";
type Kind = "essay" | "letter" | "report";
const WORDS: Record<Kind, number[]> = { essay: [150, 250, 350], letter: [100, 150], report: [100, 150] };
const TIMES = [0, 5, 10, 15, 20, 30, 45, 60];

interface Last {
  difficulty: Difficulty;
  length: Length;
  kind: Kind;
  words: number;
  minutes: number;
}

/** Endless exercises for one skill. The learner sets the difficulty, the length and the time. */
export function Practice({ skill }: { skill: PaperSkill }) {
  const { t } = useText();
  const { settings, status } = useApp();
  const place = `viva-${skill}`;
  const [set, setSet] = useState<Last>(() => {
    const usual: Last = { difficulty: "medium", length: "medium", kind: "essay", words: 250, minutes: 0 };
    try {
      return { ...usual, ...JSON.parse(localStorage.getItem(place) ?? "{}") };
    } catch {
      return usual;
    }
  });
  const change = (next: Partial<Last>) => {
    const now = { ...set, ...next };
    if (!WORDS[now.kind].includes(now.words)) now.words = WORDS[now.kind].at(-1)!;
    setSet(now);
    localStorage.setItem(place, JSON.stringify(now));
  };
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [past, setPast] = useState<PaperResult[]>([]);
  useEffect(() => {
    api.waiting().then((all) => setWaiting(all.filter((w) => w.skill === skill && w.source === "practice")), () => {});
    api.papers().then((all) => setPast(all.filter((p) => p.skill === skill && p.source === "practice").slice(0, 5)), () => {});
  }, [skill]);
  const { stage, problem, run, stop } = useJob<{ exercise: string }>();
  const [startProblem, setStartProblem] = useState<Key | null>(null);
  const ready = status?.engines.llm === "ready";

  async function make() {
    const setting: Setting = {
      skill,
      difficulty: set.difficulty,
      variety: settings.variety,
      ...(skill === "writing" ? { kind: set.kind, words: set.words } : { length: set.length }),
    };
    setStartProblem(null);
    const made = await run(() => api.make(setting));
    if (!made) return;
    try {
      const attempt = await api.startExercise(made.exercise, setting, set.minutes || null);
      effect("go");
      go("test", attempt.key);
    } catch (error) {
      setStartProblem(problemKey(error));
    }
  }

  if (stage) return <Making skill={skill} stage={stage} stop={stop} />;
  return (
    <>
      <PageHead title={t(skill)} note={t(`about_${skill}` as Key)}>
        <a className="toggle" href="#/mock"><Icon name="mock" size={18} /> {t("goMock")}</a>
      </PageHead>
      <Problem text={problem ?? startProblem} />
      {waiting.length > 0 && (
        <ul className="open-papers">
          {waiting.slice(0, 3).map((w) => (
            <li key={w.key}>
              <a href={`#/test/${w.key}`}><Icon name="play" size={18} /> <b lang="en">{w.title}</b> <span className="quiet">{t("halfDone", { n: w.answered })}</span></a>
              <button className="icon-button" aria-label={t("throwAway")} onClick={() => void api.drop(w.key).then(() => setWaiting(waiting.filter((x) => x !== w)), () => {})}><Icon name="bin" size={18} /></button>
            </li>
          ))}
        </ul>
      )}
      <motion.section className="setup" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={soft}>
        <Choice legend={t("difficulty")} cards options={levelPicks(t)} value={set.difficulty} change={(difficulty) => change({ difficulty })} />
        {skill === "writing" ? (
          <>
            <Choice
              legend={t("writingKind")}
              cards
              options={(["essay", "letter", "report"] as const).map((k) => ({ value: k, label: t(k), note: t(`${k}Note`) }))}
              value={set.kind}
              change={(kind) => change({ kind })}
            />
            <Choice legend={t("howLong")} options={WORDS[set.kind].map((n) => ({ value: n, label: t("wordsN", { n }) }))} value={set.words} change={(words) => change({ words })} />
          </>
        ) : (
          <Choice
            legend={t("howLong")}
            cards
            options={(["short", "medium", "long"] as const).map((l) => ({ value: l, label: t(`${l}One`), note: t("lengthNote", { n: LENGTHS[skill][l][0], m: LENGTHS[skill][l][1] }) }))}
            value={set.length}
            change={(length) => change({ length })}
          />
        )}
        <Choice legend={t("timeLimit")} options={TIMES.map((n) => ({ value: n, label: n ? t("minutes", { n }) : t("noLimit") }))} value={set.minutes} change={(minutes) => change({ minutes })} />
        <div className="row">
          <Cta disabled={!ready} onClick={() => void make()}><Icon name="sparkle" /> {t(skill === "writing" ? "newTask" : "newExercise")}</Cta>
          <p className="quiet small">{t("madeHere")}</p>
        </div>
        <TrialNote test={`practice-${skill}`} />
      </motion.section>
      {skill === "listening" && (
        <section className="section">
          <h2>{t("readyRecordings")}</h2>
          <p className="quiet">{t("listeningNote")}</p>
          <a className="toggle" href="#/listening/recordings"><Icon name="listening" size={18} /> {t("choosePaper")}</a>
        </section>
      )}
      {past.length > 0 && (
        <section className="section">
          <h2>{t("lately")}</h2>
          <ul className="list lately">
            {past.map((p) => (
              <li key={p.id}><a href={`#/paper/${p.id}`}><b lang="en">{p.title}</b><span className="quiet">{t(p.difficulty as Difficulty)}</span><span className="num">{p.band != null ? p.band.toFixed(1) : `${p.correct}/${p.total}`}</span></a></li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

const MAKING: Record<string, Key> = { starting: "makeStarting", writing: "makeWriting", asking: "makeAsking", checking: "makeChecking" };

function Making({ skill, stage, stop }: { skill: PaperSkill; stage: { stage: string; title?: string; paras?: { letter?: string; text: string }[]; done?: number; total?: number }; stop: () => void }) {
  const { t } = useText();
  const at = ["writing", "asking", "checking"].indexOf(stage.stage);
  return (
    <section className="stack">
      <div className="hero-top">
        <div>
          <h1 className="page-title">{t(skill === "writing" ? "makingTask" : "makingTitle")}</h1>
          <p role="status">{t(MAKING[stage.stage] ?? "makeStarting")} {stage.total ? t("questionsKept", { n: stage.done ?? 0, total: stage.total }) : ""}</p>
        </div>
        <Buddy mood="thinking" size={130} />
      </div>
      <div className="track"><motion.i animate={{ scaleX: at < 0 ? 0.05 : at === 0 ? 0.25 : 0.35 + 0.6 * ((stage.done ?? 0) / (stage.total || 1)) }} transition={soft} /></div>
      <p className="quiet">{t(stage.paras ? "readAhead" : "makeNote")}</p>
      <Press className="toggle" onClick={stop}>{t("cancel")}</Press>
      {stage.paras && <motion.div className="sheet" initial={{ opacity: 0, y: 60 }} animate={{ opacity: 1, y: 0 }} transition={soft}><Passage part={{ n: 1, title: stage.title, paras: stage.paras }} /></motion.div>}
    </section>
  );
}
