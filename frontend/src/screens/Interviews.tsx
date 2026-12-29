import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { Cta, group, item, Press, soft, spring } from "../components/Fun";
import { Icon, isIcon } from "../components/Icon";
import { Choice, PageHead } from "../components/Pieces";
import { TrialNote } from "../components/Trial";
import { useText } from "../i18n";
import { api } from "../lib/api";
import { useApp } from "../lib/app";
import { href } from "../lib/route";
import { talkName } from "../lib/trial";
import { readAloud } from "../lib/voice";
import type { Difficulty, Interviews as Content } from "../types";
import { levelPicks } from "./Practice";

let kept: Promise<Content> | null = null;
function useContent(): Content | null {
  const [content, setContent] = useState<Content | null>(null);
  useEffect(() => {
    kept ??= api.interviews();
    kept.then(setContent, () => (kept = null));
  }, []);
  return content;
}
const icon = (name: string) => (isIcon(name) ? name : "interviews");

export function Interviews({ about }: { about?: string }) {
  const { t, pick } = useText();
  const { ready, talk } = useApp();
  const content = useContent();
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [count, setCount] = useState(7);
  const [role, setRole] = useState("");
  if (!content) return null;
  const kind = content.kinds.find((k) => k.id === about);
  if (!kind)
    return (
      <>
        <PageHead title={t("navInterviews")} note={t("interviewsNote")} />
        <motion.ul className="cards-grid" variants={group} initial="hidden" animate="shown">
          {content.kinds.map((k) => (
            <motion.li key={k.id} variants={item}>
              <motion.a href={href("interviews", k.id)} whileHover={{ y: -8, rotate: -0.8 }} whileTap={{ scale: 0.96 }} transition={spring}>
                <Icon name={icon(k.icon)} size={32} /><b>{pick(k.name)}</b><span className="quiet">{pick(k.about)}</span><span className="small">{t("questionsPool", { n: k.questions })}</span>
              </motion.a>
            </motion.li>
          ))}
        </motion.ul>
        <p className="section"><a className="link" href="#/introductions">{t("tryIntroduction")}</a></p>
      </>
    );
  return (
    <>
      <PageHead title={pick(kind.name)} note={pick(kind.about)} up={[["#/interviews", t("navInterviews")]]} />
      <motion.section className="setup" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={soft}>
        <Choice legend={t("difficulty")} cards options={levelPicks(t, "job")} value={difficulty} change={setDifficulty} />
        <Choice legend={t("howLong")} options={content.counts.map((n) => ({ value: n, label: t("questionsCount", { n }), note: t("aboutMinutes", { n: Math.round(n * 1.3) }) }))} value={count} change={setCount} />
        <label className="field">
          <b>{t("roleLabel")}</b>
          <small className="quiet">{t("roleNote")}</small>
          <input value={role} maxLength={300} placeholder={t("roleExample")} onChange={(e) => setRole(e.target.value)} />
        </label>
        <div className="row">
          <Cta disabled={!ready} onClick={() => talk({ mode: "interview", about: kind.id, count, difficulty, back: `interviews/${kind.id}`, ...(role.trim() ? { role: role.trim() } : {}) })}>
            <Icon name="speaking" /> {t("startInterview")}
          </Cta>
          <p className="quiet small">{t("interviewReport")}</p>
        </div>
        <TrialNote test={talkName({ mode: "interview", about: kind.id })} />
      </motion.section>
    </>
  );
}

export function Introductions({ about }: { about?: string }) {
  const { t, lang, pick } = useText();
  const { ready, talk, settings, tell } = useApp();
  const content = useContent();
  const [seconds, setSeconds] = useState(60);
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [draft, setDraft] = useState("");
  if (!content) return null;
  const one = content.introductions.find((i) => i.id === about);
  if (!one)
    return (
      <>
        <PageHead title={t("navIntroductions")} note={t("introductionsNote")} />
        <motion.ul className="cards-grid" variants={group} initial="hidden" animate="shown">
          {content.introductions.map((i) => (
            <motion.li key={i.id} variants={item}>
              <motion.a href={href("introductions", i.id)} whileHover={{ y: -8, rotate: -0.8 }} whileTap={{ scale: 0.96 }} transition={spring}>
                <Icon name={icon(i.icon)} size={32} /><b>{pick(i.name)}</b><span className="quiet">{pick(i.steps[0]!)}{lang === "en" ? ". " : "。"}{pick(i.steps[1]!)}…</span>
              </motion.a>
            </motion.li>
          ))}
        </motion.ul>
      </>
    );
  const hear = () => void readAloud(one.model, settings.variety).catch(() => tell(t("noVoice")));
  return (
    <>
      <PageHead title={pick(one.name)} note={t("introductionNote")} up={[["#/introductions", t("navIntroductions")]]} />
      <div className="lesson">
        <section>
          <h2>{t("theSteps")}</h2>
          <ol className="steps">{one.steps.map((s, i) => <motion.li key={i} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ ...soft, delay: i * 0.08 }}>{pick(s)}</motion.li>)}</ol>
          <h2>{t("usefulPhrases")}</h2>
          <ul className="phrases" lang="en">{one.phrases.map((p) => <li key={p}>{p}</li>)}</ul>
        </section>
        <section>
          <h2>{t("anExample")}</h2>
          <blockquote lang="en">{one.model}</blockquote>
          <Press className="toggle" onClick={hear}><Icon name="sound" size={18} /> {t("hearBetter")}</Press>
          <label className="field"><b>{t("yourDraft")}</b><small className="quiet">{t("draftNote")}</small><textarea lang="en" value={draft} maxLength={1500} onChange={(e) => setDraft(e.target.value)} /></label>
        </section>
      </div>
      <section className="setup section">
        <Choice legend={t("howLong")} options={content.seconds.map((n) => ({ value: n, label: n < 60 ? t("secondsN", { n }) : t("minutes", { n: n / 60 }) }))} value={seconds} change={setSeconds} />
        <Choice legend={t("yourLevel")} cards options={levelPicks(t, "intro")} value={difficulty} change={setDifficulty} />
        <div className="row"><Cta disabled={!ready} onClick={() => talk({ mode: "introduction", about: one.id, seconds, difficulty, back: `introductions/${one.id}` })}><Icon name="speaking" /> {t("startIntroduction")}</Cta></div>
        <TrialNote test={talkName({ mode: "introduction", about: one.id })} />
      </section>
    </>
  );
}
