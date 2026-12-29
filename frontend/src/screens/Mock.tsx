import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { Buddy } from "../components/Buddy";
import { group, item, Press, spring } from "../components/Fun";
import { Icon } from "../components/Icon";
import { PageHead, Problem, problemKey } from "../components/Pieces";
import { TrialNote } from "../components/Trial";
import { type Key, useText } from "../i18n";
import { api } from "../lib/api";
import { useApp } from "../lib/app";
import { coverStyle } from "../lib/book";
import { go, href } from "../lib/route";
import { type Books, type PaperResult, type PaperState, type Result, type Skill, SKILLS, type Waiting } from "../types";

const WHY: Record<Exclude<PaperState, "ready">, Key> = { no_recording: "soonRecording", not_ready: "soonText", no_book: "soonBook" };

interface Done {
  papers: PaperResult[];
  talks: Result[];
  waiting: Waiting[];
}

/** IELTS Mock: a book, then a test, then a skill, each on its own page. */
export function Mock({ book, test }: { book: number | null; test: number | null }) {
  const [books, setBooks] = useState<Books | null>(null);
  const [done, setDone] = useState<Done>({ papers: [], talks: [], waiting: [] });
  const [problem, setProblem] = useState<Key | null>(null);
  useEffect(() => {
    api.books().then(setBooks, (error) => setProblem(problemKey(error)));
    Promise.all([api.papers(), api.history(), api.waiting()]).then(([papers, talks, waiting]) => setDone({ papers, talks, waiting }), () => {});
  }, []);
  if (problem) return <Problem text={problem} />;
  if (!books) return null;
  const tests = book ? books.books.find((b) => b.book === book)?.tests : undefined;
  if (!books.installed) return <NoBooks />;
  if (!book || !tests) return <Shelf books={books} done={done} />;
  if (!test || !tests[test - 1]) return <Tests book={book} tests={tests} done={done} />;
  return <Skills book={book} test={test} papers={tests[test - 1]!} minutes={books.minutes} done={done} reload={() => api.waiting().then((waiting) => setDone((d) => ({ ...d, waiting })), () => {})} />;
}

const bestBand = (done: Done, book: number, test: number, skill: Skill): number | null => {
  const bands =
    skill === "speaking"
      ? done.talks.filter((r) => r.kind === "mock" && r.title === `Cambridge IELTS ${book} · Test ${test}`).map((r) => r.overall)
      : done.papers.filter((p) => p.source === "mock" && p.book === book && p.test === test && p.skill === skill && p.band !== null).map((p) => p.band!);
  return bands.length ? Math.max(...bands) : null;
};

function NoBooks() {
  const { t } = useText();
  return (
    <>
      <PageHead title={t("navMock")} note={t("mockNote")} />
      <div className="empty"><Buddy mood="thinking" /><h2>{t("noBooks")}</h2><p className="quiet lead">{t("noBooksNote")}</p><a className="cta" href="#/speaking">{t("mockSpeakingInstead")}</a></div>
    </>
  );
}

function Shelf({ books, done }: { books: Books; done: Done }) {
  const { t } = useText();
  const [only, setOnly] = useState(false);
  const count = (tests: Books["books"][number]["tests"]) => tests.reduce((n, x) => n + SKILLS.filter((s) => x[s] === "ready").length, 0);
  const shown = [...books.books].reverse().filter((b) => !only || count(b.tests));
  return (
    <>
      <PageHead title={t("navMock")} note={t("chooseBook")}>
        <button className="toggle" aria-pressed={only} onClick={() => setOnly(!only)}>{t("onlyReady")}</button>
      </PageHead>
      <motion.ul className="shelf" variants={group} initial="hidden" animate="shown" key={`${only}`}>
        {shown.map(({ book, tests }) => {
          const ready = count(tests);
          const taken = tests.reduce((n, _, i) => n + SKILLS.filter((s) => bestBand(done, book, i + 1, s) !== null).length, 0);
          const inside = (
            <>
              <span className="book-no num">{book}</span>
              <b>Cambridge IELTS</b>
              <span className="small">{ready ? t("papersReady", { n: ready }) : t("comingSoon")}</span>
              {ready > 0 && <span className="pips" role="img" aria-label={t("papersTaken", { n: taken, total: ready })}>{Array.from({ length: 16 }, (_, i) => <i key={i} className={i < taken ? "taken" : i < ready ? "" : "none"} />)}</span>}
            </>
          );
          return (
            <motion.li key={book} variants={item} style={coverStyle(book)}>
              {ready ? (
                <motion.a className="book" href={href("mock", book)} whileHover={{ y: -10, rotate: -1.5 }} whileTap={{ scale: 0.95 }} transition={spring}>{inside}</motion.a>
              ) : (
                <div className="book soon" aria-disabled="true">{inside}<Icon name="lock" size={18} /></div>
              )}
            </motion.li>
          );
        })}
      </motion.ul>
      <p className="quiet small section">{t("mockPrivate")}</p>
    </>
  );
}

function Tests({ book, tests, done }: { book: number; tests: Books["books"][number]["tests"]; done: Done }) {
  const { t } = useText();
  return (
    <>
      <PageHead title={`Cambridge IELTS ${book}`} note={t("chooseTest")} up={[["#/mock", t("navMock")]]} />
      <motion.ul className="tests" style={coverStyle(book)} variants={group} initial="hidden" animate="shown">
        {tests.map((papers, i) => {
          const any = SKILLS.some((s) => papers[s] === "ready");
          const inside = (
            <>
              <b className="test-name">{t("testN", { n: i + 1 })}</b>
              <span className="test-skills">
                {SKILLS.map((s) => {
                  const best = bestBand(done, book, i + 1, s);
                  return (
                    <span key={s} className={papers[s] === "ready" ? "" : "off"}>
                      <Icon name={s} size={20} /> {t(s)} <em>{papers[s] !== "ready" ? t("soon") : best !== null ? best.toFixed(1) : "–"}</em>
                    </span>
                  );
                })}
              </span>
            </>
          );
          return (
            <motion.li key={i} variants={item}>
              {any ? <motion.a href={href("mock", book, i + 1)} whileHover={{ y: -6 }} whileTap={{ scale: 0.97 }} transition={spring}>{inside}<Icon name="next" /></motion.a> : <div className="soon">{inside}</div>}
            </motion.li>
          );
        })}
      </motion.ul>
    </>
  );
}

function Skills({ book, test, papers, minutes, done, reload }: { book: number; test: number; papers: Record<Skill, PaperState>; minutes: Books["minutes"]; done: Done; reload: () => Promise<void> }) {
  const { t } = useText();
  const { ready, talk, me, ask } = useApp();
  const visitor = !!me && !me.profile;
  const [problem, setProblem] = useState<Key | null>(null);
  const [asking, setAsking] = useState<Skill | null>(null);

  async function start(skill: Skill, shuffle: boolean) {
    setProblem(null);
    if (skill === "speaking") return talk({ mode: "mock", book, test, back: `mock/${book}/${test}` });
    try {
      go("test", (await api.startMock(book, test, skill, shuffle)).key);
    } catch (error) {
      setProblem(problemKey(error));
    }
  }
  const bands = SKILLS.map((s) => bestBand(done, book, test, s));
  const overall = bands.every((b) => b !== null) ? Math.floor((bands.reduce<number>((a, b) => a + b!, 0) / 4) * 2 + 0.5) / 2 : null;
  return (
    <>
      <PageHead title={t("testN", { n: test })} note={t("chooseSkill")} up={[["#/mock", t("navMock")], [href("mock", book), `Cambridge IELTS ${book}`]]}>
        {overall !== null && <p className="overall"><b className="num">{overall.toFixed(1)}</b> {t("overallBest")}</p>}
      </PageHead>
      <Problem text={problem} />
      <TrialNote />
      <motion.ul className="skills" variants={group} initial="hidden" animate="shown">
        {SKILLS.map((s, i) => {
          const state = papers[s];
          const open = done.waiting.find((w) => w.key === `mock-${book}-${test}-${s}`);
          const best = bands[i];
          return (
            <motion.li key={s} variants={item} className={state === "ready" ? "" : "soon"}>
              <Icon name={s} size={34} />
              <div>
                <h2>{t(s)}</h2>
                <p className="quiet">{state === "ready" ? `${t("minutes", { n: minutes[s] })}${t("comma")}${t(`mockAbout_${s}` as Key)}` : t(WHY[state])}</p>
                {open && <p className="small">{t("halfDone", { n: open.answered })}</p>}
              </div>
              <div className="skill-side">
                {best != null && <p className="best"><b className="num">{best.toFixed(1)}</b> <span className="small quiet">{t("yourBest")}</span></p>}
                {state !== "ready" ? (
                  <span className="tag">{t("comingSoon")}</span>
                ) : visitor && me.trials[`mock-${book}-${test}-${s}`] === 0 ? (
                  <Press className="toggle" onClick={() => ask("trial_over", open?.key)}><Icon name="lock" size={18} /> {t("signUpOrIn")}</Press>
                ) : open ? (
                  <>
                    <Press className="cta small-cta" onClick={() => go("test", open.key)}>{t("continueTest")}</Press>
                    <button className="link small" onClick={() => void api.drop(open.key).then(reload, () => {})}>{t("throwAway")}</button>
                  </>
                ) : asking === s ? (
                  <motion.div className="again-box" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                    <p className="small">{t("howAgain")}</p>
                    <Press className="toggle" onClick={() => void start(s, false)}><Icon name="repeat" size={18} /> {t("sameAsLast")}</Press>
                    <Press className="toggle" onClick={() => void start(s, true)}><Icon name="shuffle" size={18} /> {t("shuffle")}</Press>
                    <p className="quiet small">{t("shuffleNote")}</p>
                  </motion.div>
                ) : (
                  <Press className="cta small-cta" disabled={s === "speaking" && !ready} onClick={() => (best != null && s !== "speaking" && s !== "writing" ? setAsking(s) : void start(s, false))}>{t(visitor ? "tryMinute" : best != null ? "takeAgain" : "startIt")}</Press>
                )}
              </div>
            </motion.li>
          );
        })}
      </motion.ul>
      <p className="quiet small section">{t("bandNote")}</p>
    </>
  );
}
