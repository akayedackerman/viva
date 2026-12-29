import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import "../pronunciation.css";
import { Cta, group, item, soft, spring } from "../components/Fun";
import { Icon, type IconName } from "../components/Icon";
import { Choice, PageHead, Problem, problemKey } from "../components/Pieces";
import { TrialNote } from "../components/Trial";
import { type Key, useText } from "../i18n";
import { api } from "../lib/api";
import { useApp } from "../lib/app";
import { href } from "../lib/route";
import { readAloud } from "../lib/voice";
import type { Difficulty, Phone, SetMode, SoundSet, SoundsPage } from "../types";
import { Drill } from "./Drill";
import { levelPicks } from "./Practice";

export const MODES: [SetMode, IconName][] = [
  ["mine", "target"], ["words", "text"], ["sentences", "speaking"], ["hear", "listening"],
  ["say", "shuffle"], ["stress", "podium"], ["twisters", "flame"], ["own", "writing"],
];
/** Kinds of practice that can be about one chosen sound. */
const BY_SOUND: SetMode[] = ["words", "sentences", "hear", "say", "twisters"];

export function Pronunciation({ at, sound }: { at?: string; sound?: string }) {
  const { t } = useText();
  const [page, setPage] = useState<SoundsPage | null>(null);
  const [problem, setProblem] = useState<Key | null>(null);
  const load = useCallback(() => api.sounds().then(setPage, (error) => setProblem(problemKey(error))), []);
  useEffect(() => void load(), [load]);
  if (!page) return <Problem text={problem} />;
  const phone = page.sounds.find((s) => s.id === sound);
  if (at === "sound" && phone) return <OneSound phone={phone} page={page} />;
  const mode = MODES.find(([m]) => m === at)?.[0];
  if (mode) return <SetUp key={mode} mode={mode} page={page} sound={phone?.id ?? null} done={() => void load()} />;
  return (
    <>
      <PageHead title={t("navPronunciation")} note={t("soundNote")} />
      <motion.ul className="modes" variants={group} initial="hidden" animate="shown" aria-label={t("pronWays")}>
        {MODES.map(([m, icon]) => (
          <motion.li key={m} variants={item} className={m === "mine" ? "first" : m === "own" ? "last" : ""}>
            <motion.a href={href("pronunciation", m)} whileHover={{ y: -6 }} whileTap={{ scale: 0.97 }} transition={spring}>
              <Icon name={icon} size={28} />
              <b>{t(`mode_${m}`)}</b>
              <span>{t(`modeNote_${m}`)}</span>
              {m === "mine" && <Mine page={page} />}
            </motion.a>
          </motion.li>
        ))}
      </motion.ul>
      <section className="section">
        <h2>{t("pronChart")}</h2>
        <p className="quiet">{t("pronChartNote")}</p>
        <Chart sounds={page.sounds} />
      </section>
      <p className="quiet small section">{t("pronHonest")}</p>
    </>
  );
}

function Mine({ page }: { page: SoundsPage }) {
  const { settings } = useApp();
  if (!page.hardest.length) return null;
  return <span className="signs" lang="en-fonipa">{page.hardest.map((s) => <i key={s}>{page.sounds.find((p) => p.id === s)?.sign[settings.variety]}</i>)}</span>;
}

/** Every sound as a tile that fills as it is mastered. */
function Chart({ sounds }: { sounds: Phone[] }) {
  const { t } = useText();
  const { settings } = useApp();
  return (["vowel", "consonant", "ending"] as const).map((g) => (
    <div key={g} className="chart-part">
      <h3>{t(`${g}s`)}</h3>
      <motion.ul className="phones" variants={{ shown: { transition: { staggerChildren: 0.015 } } }} initial="hidden" animate="shown">
        {sounds.filter((s) => s.group === g).map((s) => (
          <motion.li key={s.id} variants={{ hidden: { opacity: 0, scale: 0.7 }, shown: { opacity: 1, scale: 1 } }}>
            <motion.a href={href("pronunciation", "sound", s.id)} whileHover={{ y: -5, rotate: -2 }} whileTap={{ scale: 0.92 }} transition={spring}>
              <motion.i className="fill" initial={{ scaleY: 0 }} animate={{ scaleY: s.share ?? 0 }} transition={{ ...soft, delay: 0.3 }} aria-hidden="true" />
              <b lang="en-fonipa">{s.sign[settings.variety]}</b>
              <span lang="en">{s.word}</span>
              <span className="sr">{s.share === null ? t("notTried") : t("masteredShort", { n: Math.round(s.share * 100) })}</span>
            </motion.a>
          </motion.li>
        ))}
      </motion.ul>
    </div>
  ));
}

function OneSound({ phone, page }: { phone: Phone; page: SoundsPage }) {
  const { t, pick } = useText();
  const { settings, tell } = useApp();
  const v = settings.variety;
  const hear = (text: string) => void readAloud(text, v).catch(() => tell(t("noVoice")));
  const near = phone.versus.map((id) => page.sounds.find((s) => s.id === id)).filter((s) => !!s);
  const pairs = page.contrasts[v].some((c) => c.includes(phone.id));
  const ways = MODES.filter(([m]) => BY_SOUND.includes(m) && (pairs || (m !== "hear" && m !== "say")));
  return (
    <>
      <PageHead title={`${phone.sign[v]}  ${phone.word}`} up={[["#/pronunciation", t("navPronunciation")]]} />
      <div className="lesson">
        <section>
          <motion.button className="big-sign" onClick={() => hear(phone.word)} whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.94 }} transition={spring} aria-label={`${t("hearIt")}: ${phone.word}`}>
            <b lang="en-fonipa">{phone.sign[v]}</b>
            <span lang="en"><Icon name="sound" size={20} /> {phone.word}</span>
          </motion.button>
          <p className="quiet">{phone.share === null ? t("notTried") : t("yourScoreHere", { n: Math.round(phone.share * 100), m: phone.tries })}</p>
        </section>
        <section>
          <h2>{t("howToMake")}</h2>
          <p>{pick(phone.how)}</p>
          <h2>{t("commonSlip")}</h2>
          <p>{pick(phone.slip)}</p>
          {near.length > 0 && (
            <>
              <h2>{t("easyToMix")}</h2>
              <ul className="near">
                {near.map((s) => <li key={s.id}><a className="toggle" href={href("pronunciation", "sound", s.id)}><b lang="en-fonipa">/{s.sign[v]}/</b> <span lang="en">{s.word}</span></a></li>)}
              </ul>
            </>
          )}
        </section>
      </div>
      <section className="section">
        <h2>{t("practiseIt")}</h2>
        <ul className="modes small-ways">
          {ways.map(([m, icon]) => (
            <li key={m}><motion.a href={href("pronunciation", m, phone.id)} whileHover={{ y: -4 }} whileTap={{ scale: 0.97 }} transition={spring}><Icon name={icon} size={24} /><b>{t(`mode_${m}`)}</b><span>{t(`modeNote_${m}`)}</span></motion.a></li>
          ))}
        </ul>
      </section>
    </>
  );
}

const PLACE = "viva-pronunciation";
interface Last { difficulty: Difficulty; count: number; text: string }

function SetUp({ mode, page, sound: from, done }: { mode: SetMode; page: SoundsPage; sound: string | null; done: () => void }) {
  const { t } = useText();
  const { settings } = useApp();
  const v = settings.variety;
  const [last, setLast] = useState<Last>(() => {
    const usual: Last = { difficulty: "easy", count: 10, text: "" };
    try {
      return { ...usual, ...JSON.parse(localStorage.getItem(PLACE) ?? "{}") };
    } catch {
      return usual;
    }
  });
  const change = (next: Partial<Last>) => {
    const now = { ...last, ...next };
    setLast(now);
    localStorage.setItem(PLACE, JSON.stringify(now));
  };
  const [sound, setSound] = useState(from ?? "");
  const [set, setSet] = useState<SoundSet | null>(null);
  const [making, setMaking] = useState(false);
  const [problem, setProblem] = useState<Key | null>(null);

  async function make() {
    if (making) return;
    if (mode === "own" && !/[a-z]/i.test(last.text)) return setProblem("ownEmpty");
    setProblem(null);
    setMaking(true);
    try {
      setSet(await api.makeSet({ mode, sound: sound || null, difficulty: last.difficulty, variety: v, count: last.count, ...(mode === "own" ? { text: last.text } : {}) }));
    } catch (error) {
      setSet(null);
      setProblem(problemKey(error));
    } finally {
      setMaking(false);
    }
  }

  if (set) return <Drill key={set.id} set={set} sounds={page.sounds} making={making} again={() => void make()} leave={() => { setSet(null); done(); }} />;
  const pairs = mode === "hear" || mode === "say";
  const choices = page.sounds.filter((s) => (pairs ? page.contrasts[v].some((c) => c.includes(s.id)) : true));
  const signs = page.hardest.map((id) => `/${page.sounds.find((s) => s.id === id)?.sign[v]}/`);
  return (
    <>
      <PageHead title={t(`mode_${mode}`)} note={t(`modeNote_${mode}`)} up={[["#/pronunciation", t("navPronunciation")]]} />
      <Problem text={problem} />
      <motion.section className="setup" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={soft}>
        {mode === "mine" && <p>{signs.length ? t("mineNow", { list: signs.join(" ") }) : t("mineUsual")}</p>}
        {mode === "own" && (
          <label className="field">
            <b>{t("ownLabel")}</b>
            <small className="quiet">{t("ownNote")}</small>
            <textarea lang="en" rows={5} maxLength={400} value={last.text} onChange={(e) => change({ text: e.target.value })} />
          </label>
        )}
        {BY_SOUND.includes(mode) && (
          <Choice legend={t("whichSound")} options={[{ value: "", label: t("anySound") }, ...choices.map((s) => ({ value: s.id, label: s.sign[v], note: s.word }))]} value={sound} change={setSound} />
        )}
        {mode !== "own" && (
          <>
            <Choice legend={t("difficulty")} cards options={levelPicks(t, "sound")} value={last.difficulty} change={(difficulty) => change({ difficulty })} />
            <Choice legend={t("howLong")} options={[5, 10, 20].map((n) => ({ value: n, label: t("pieces", { n }) }))} value={last.count} change={(count) => change({ count })} />
          </>
        )}
        <div className="row">
          <Cta disabled={making} onClick={() => void make()}><Icon name="play" /> {t(making ? (mode === "sentences" || mode === "twisters" || mode === "mine" ? "makingSentences" : "makingSet") : "startIt")}</Cta>
          <p className="quiet small" role="status">{making ? t("oneMoment") : ""}</p>
        </div>
        <TrialNote test={`pronunciation-${mode}`} />
      </motion.section>
    </>
  );
}
