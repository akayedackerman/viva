import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Buddy } from "../components/Buddy";
import { Burst, CountUp, Cta, group, item, Press, soft, spring, useTilt } from "../components/Fun";
import { StillLine } from "../components/VoiceLine";
import { type Key, reasonKey, useText } from "../i18n";
import { Meter, PrintButton, Problem, problemKey } from "../components/Pieces";
import { Reward } from "../components/Reward";
import { justMade, useApp } from "../lib/app";
import { go } from "../lib/route";
import { api } from "../lib/api";
import { effect } from "../lib/effects";
import { readAloud } from "../lib/voice";
import { spread } from "../lib/spread";
import { type Coaching, CRITERIA, type Mode, type Report as ReportData, type Variety } from "../types";

const SIGN = { fix: "!", good: "✓", pause: "…" };

/** Opens a report by its id, or the sample report. */
export function SavedReport({ id }: { id: string | null }) {
  const { settings } = useApp();
  const [report, setReport] = useState<ReportData | null>(id === null ? null : justMade.get(id) ?? null);
  const [problem, setProblem] = useState<Key | null>(null);
  useEffect(() => {
    if (report) return;
    (id === null ? api.sample(settings.variety) : api.report(id)).then(setReport, (error) => setProblem(problemKey(error)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  if (!report) return <Problem text={problem} />;
  const { kind, about, book, test } = report;
  const back = kind === "mock" && book && test ? ["mock", book, test] : kind === "interview" ? ["interviews", about ?? ""] : kind === "introduction" ? ["introductions", about ?? ""] : ["speaking"];
  return <Report report={report} variety={report.variety ?? settings.variety} again={() => go(...back)} />;
}

export function Report({ report, variety, again }: { report: ReportData; variety: Variety; again: () => void }) {
  const { t, lang } = useText();
  const longest = report.answers.reduce((best, a, i, all) => (a.duration_ms > (all[best]?.duration_ms ?? 0) ? i : best), 0);
  const [at, setAt] = useState(longest);
  const [picked, setPicked] = useState(0);
  const tilt = useTilt(4);
  const [narrow, setNarrow] = useState(innerWidth < 820);
  useEffect(() => {
    const measure = () => setNarrow(innerWidth < 820);
    addEventListener("resize", measure);
    return () => removeEventListener("resize", measure);
  }, []);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const answer = report.answers[at];
  const marks = useMemo(() => report.marks.filter((m) => m.answer === at), [report, at]);
  const places = answer ? spread(marks.map((m) => (m.start_ms / answer.duration_ms) * 100), narrow ? 9 : 3.2) : [];
  const mark = marks[picked];
  const say = (text: string) => void readAloud(text, variety).catch(() => {});

  return (
    <motion.div variants={group} initial="hidden" animate="shown">
      {report.sample && <p className="notice inline">{t("sampleBanner")}</p>}
      <div className="page-line"><p className="quiet report-kind">{report.kind && report.kind !== "exam" ? report.title : t(report.mode as Mode)}</p><PrintButton /></div>
      <div className="result">
        <motion.div variants={item} className="score">
          <h1 ref={title} tabIndex={-1} className="plain">{t("estimate")}</h1>
          {report.overall === null ? (
            <div className="num none">{t("notScored")}</div>
          ) : (
            <div className="num">
              <CountUp to={report.overall} digits={1} />
              {!report.sample && <Burst />}
            </div>
          )}
          <Buddy mood={report.overall === null ? "sorry" : "happy"} size={130} />
        </motion.div>
        <div className="scale">
          {CRITERIA.map((c) => {
            const { band, reason, comment } = report.criteria[c];
            return (
              <motion.div key={c} variants={item} data-testid={c}>
                <span>{t(c)}</span>
                <span className="track">{band !== null && <motion.i style={{ transformOrigin: "left" }} initial={{ scaleX: 0 }} animate={{ scaleX: band / 9 }} transition={{ ...soft, delay: 0.35 }} />}</span>
                <b>{band === null ? t("notScored") : <CountUp to={band} />}</b>
                <p className="quiet small">{band === null ? t(reasonKey(reason)) : comment?.[lang]}</p>
              </motion.div>
            );
          })}
          <motion.div variants={item} className="pron" data-testid="pronunciation">
            <span>{t("pronunciation")}</span>
            <span className="track">
              {report.pronunciation.score !== null && <motion.i style={{ transformOrigin: "left" }} initial={{ scaleX: 0 }} animate={{ scaleX: report.pronunciation.score / 10 }} transition={{ ...soft, delay: 0.5 }} />}
            </span>
            <b>{report.pronunciation.score === null ? t("notScored") : t("outOf10", { n: report.pronunciation.score.toFixed(1) })}</b>
            <p className="quiet small">{report.pronunciation.score === null ? t(reasonKey(report.pronunciation.reason)) : t("pronNote")}</p>
          </motion.div>
          <p className="quiet small">
            {t("notOfficial")} {report.overall !== null && t("estimateNote")}
          </p>
        </div>
      </div>
      {report.reward && <Reward reward={report.reward} />}
      {report.coaching && <Coached coaching={report.coaching} report={report} say={say} />}
      {report.off_topic && <p className="notice inline">{t("offTopic")}</p>}
      {report.answers_lost > 0 && <p className="notice inline">{t("lost_answers", { n: report.answers_lost })}</p>}

      {answer && (
        <motion.section className="section" variants={item}>
          <h2>{t(answer.part === 2 && report.answers.length === 1 ? "yourTalk" : "yourAnswer")}</h2>
          <p className="quiet">{t("pickMark")}</p>
          {report.answers.length > 1 && (
            <div className="answers" role="group" aria-label={t("pickAnswer")}>
              {report.answers.map((a, i) => (
                <motion.button
                  key={i}
                  lang="en"
                  aria-pressed={i === at}
                  whileHover={{ y: -4 }}
                  whileTap={{ scale: 0.95 }}
                  transition={spring}
                  onClick={() => {
                    effect("tap");
                    setAt(i);
                    setPicked(0);
                  }}
                >
                  {a.question}
                </motion.button>
              ))}
            </div>
          )}
          <div className="strip-line" key={at}>
            <StillLine levels={answer.envelope} height={130} />
            {marks.map((m, i) => (
              <motion.button
                key={i}
                className={`mark ${m.kind}`}
                whileHover={{ scale: 1.18 }}
                whileTap={{ scale: 0.85 }}
                style={{ left: `${places[i]}%` }}
                aria-pressed={i === picked}
                aria-label={`${t(m.kind)}${m.quote ? `: ${m.quote}` : ""}`}
                onClick={() => {
                  effect("mark");
                  setPicked(i);
                }}
                initial={{ opacity: 0, y: -70 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ type: "spring", stiffness: 300, damping: 14, delay: 0.7 + i * 0.12 }}
              >
                <span><em>{SIGN[m.kind]}</em></span>
              </motion.button>
            ))}
          </div>
          <motion.div className="note" aria-live="polite" {...tilt}>
            <AnimatePresence mode="wait">
              <motion.div key={`${at}-${picked}`} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.18 }}>
                {mark ? (
                  <>
                    <h3 className={mark.kind}>{t(mark.kind)}</h3>
                    {mark.quote && <p className="said" lang="en">“{mark.kind === "fix" ? <del>{mark.quote}</del> : mark.quote}”</p>}
                    {mark.better && (
                      <p className="better" lang="en">
                        “{mark.better}” <button className="link small" onClick={() => say(mark.better)}><span lang={lang === "zh" ? "zh-CN" : "en"}>{t("hearBetter")}</span></button>
                      </p>
                    )}
                    <p>{mark.kind === "pause" ? t("pauseWhy", { n: ((mark.end_ms - mark.start_ms) / 1000).toFixed(1) }) : mark.why?.[lang]}</p>
                  </>
                ) : (
                  <p>{t("noMarks")}</p>
                )}
              </motion.div>
            </AnimatePresence>
          </motion.div>
          {!report.corrections_checked && <p role="note">{t("unchecked")}</p>}
          <details>
            <summary>{t("fullText")}</summary>
            <p lang="en">{answer.text}</p>
          </details>
          <p className="quiet small">{t("measured", { wpm: report.metrics.wpm, pauses: report.metrics.long_pauses, fillers: report.metrics.fillers })}</p>
        </motion.section>
      )}

      {report.pronunciation.unclear.length > 0 && (
        <motion.section className="section" variants={item}>
          <h2>{t("unclearTitle")}</h2>
          <p className="quiet">{t("unclearNote")}</p>
          <div className="words">
            {report.pronunciation.unclear.map((w, i) => {
              const word = w.text.replace(/[^\w'’-]/g, "");
              return <Press key={i} className="toggle" lang="en" onClick={() => say(word)}>{word}</Press>;
            })}
          </div>
        </motion.section>
      )}

      {report.next_steps.length > 0 && (
        <motion.section className="section next" variants={item}>
          <h2>{t("nextTitle")}</h2>
          {!report.sample && <p className="quiet small">{t("nextNote")}</p>}
          <ol>{report.next_steps.map((s, i) => <li key={i}>{s[lang]}</li>)}</ol>
        </motion.section>
      )}
      <motion.div className="section" variants={item}><Cta onClick={again}>{t("again")}</Cta></motion.div>
    </motion.div>
  );
}

/** How well each answer did its job in the interview or introduction. */
function Coached({ coaching, report, say }: { coaching: Coaching; report: ReportData; say: (text: string) => void }) {
  const { t, lang, pick } = useText();
  return (
    <motion.section className="section" variants={item}>
      <h2>{t("coachTitle")}</h2>
      <p className="quiet">{t("coachNote")}</p>
      {coaching.pace && <p>{t("paceNote", { wpm: report.metrics.wpm, aim: coaching.pace })}</p>}
      <div className="scale coach-points">
        {coaching.points.map((p) => (
          <div key={p.id}><span>{pick(p.name)}</span>{p.mean === null ? <span /> : <Meter share={p.mean / 5} />}<b>{p.mean === null ? "–" : t("outOf5", { n: p.mean.toFixed(1) })}</b></div>
        ))}
      </div>
      <ol className="coached">
        {coaching.answers.map((a, i) => (
          <li key={i}>
            <details open={i === 0}>
              <summary lang="en">{report.answers[i]?.question}</summary>
              <p lang="en" className="said">“{report.answers[i]?.text}”</p>
              {a.advice ? <p><b>{t("advice")}{t("colon")}</b>{a.advice[lang]}</p> : <p className="quiet">{t("notReviewed")}</p>}
              {a.better && <p className="better" lang="en">“{a.better}” <button className="link small" onClick={() => say(a.better!)}>{t("hearBetter")}</button></p>}
              {a.tip && <p className="quiet small">{t("tip")}{t("colon")}{a.tip[lang]}</p>}
            </details>
          </li>
        ))}
      </ol>
    </motion.section>
  );
}
