import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { Cta, group, item, Press, soft } from "../components/Fun";
import { Icon } from "../components/Icon";
import { Choice, PageHead, Switch } from "../components/Pieces";
import { TrialNote } from "../components/Trial";
import { type Key, useText } from "../i18n";
import { api } from "../lib/api";
import { useApp } from "../lib/app";
import { talkName } from "../lib/trial";
import type { Difficulty, Mode, Result, Scenario } from "../types";
import { levelPicks } from "./Practice";

const PARTS: [Mode, Key, Key, number][] = [
  ["full", "full", "startNote", 12],
  ["part1", "part1", "part1Note", 4],
  ["part2", "part2", "part2Note", 4],
  ["part3", "part3", "part3Note", 5],
];
const SCENES: Scenario[] = ["interview", "restaurant", "meeting", "chat"];

export function Speaking() {
  const { t } = useText();
  const { ready, talk } = useApp();
  const [mode, setMode] = useState<Mode>("part1");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [count, setCount] = useState(5);
  const [fresh, setFresh] = useState(false);
  const [past, setPast] = useState<Result[]>([]);
  useEffect(() => {
    api.history().then((all) => setPast(all.filter((r) => !r.kind || r.kind === "exam" || r.kind === "mock").slice(0, 5)), () => {});
  }, []);
  const counted = mode === "part1" || mode === "part3";
  const start = () => talk({ mode, difficulty, back: "speaking", ...(counted ? { count } : {}), ...(fresh ? { fresh: true } : {}) });
  return (
    <>
      <PageHead title={t("speaking")} note={t("about_speaking")}>
        <a className="toggle" href="#/mock"><Icon name="mock" size={18} /> {t("goMock")}</a>
      </PageHead>
      <motion.section className="setup" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={soft}>
        <Choice legend={t("whichPart")} cards options={PARTS.map(([value, name, note, n]) => ({ value, label: t(name), note: value === "full" ? t(note) : `${t(note)}${t("comma")}${t("minutes", { n })}` }))} value={mode} change={setMode} />
        <Choice legend={t("difficulty")} cards options={levelPicks(t, "talk")} value={difficulty} change={setDifficulty} />
        {counted && <Choice legend={t("howLong")} options={[3, 5, 8].map((n) => ({ value: n, label: t("questionsCount", { n }) }))} value={count} change={setCount} />}
        <Switch label={t("freshTopic")} note={t("freshNote")} on={fresh} change={setFresh} />
        <div className="row"><Cta disabled={!ready} onClick={start}><Icon name="speaking" /> {t("startTalk")}</Cta></div>
        <TrialNote test={talkName({ mode })} />
      </motion.section>
      <section className="section">
        <h2>{t("free")}</h2>
        <p className="quiet">{t("freeNote")}</p>
        <motion.div className="scenes" variants={group} initial="hidden" animate="shown">
          {SCENES.map((scenario) => <Press key={scenario} variants={item} className="toggle" disabled={!ready} onClick={() => talk({ mode: "free", scenario, back: "speaking" })}>{t(scenario)}</Press>)}
        </motion.div>
      </section>
      {past.length > 0 && (
        <section className="section">
          <h2>{t("lately")}</h2>
          <ul className="list lately">
            {past.map((r) => <li key={r.id}><a href={`#/report/${r.id}`}><b>{r.title && r.kind === "mock" ? r.title : t(r.mode as Mode)}</b><span className="quiet">{new Date(r.created).toLocaleDateString()}</span><span className="num">{r.overall.toFixed(1)}</span></a></li>)}
          </ul>
        </section>
      )}
    </>
  );
}
