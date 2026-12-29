import { motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { Buddy } from "../components/Buddy";
import { group, item, spring } from "../components/Fun";
import { Icon } from "../components/Icon";
import { Choice, Meter, PageHead, Problem, problemKey, Sure } from "../components/Pieces";
import { type Key, useText } from "../i18n";
import { api } from "../lib/api";
import { useApp } from "../lib/app";
import type { PaperResult, Result, Skill } from "../types";

interface Row {
  id: string;
  to: string;
  created: string;
  skill: Skill;
  title: string;
  english: boolean;
  shown: string;
  share: number;
  mock: boolean;
}

/** Every marked piece of work in one list, the newest first. */
export function rowsOf(talks: Result[], papers: PaperResult[], t: ReturnType<typeof useText>["t"]): Row[] {
  const spoken = talks.map((r): Row => ({
    id: r.id,
    to: `#/report/${r.id}`,
    created: r.created,
    skill: "speaking",
    title: r.title && r.kind !== "exam" ? r.title : t(r.mode as Key),
    english: !!r.title && r.kind !== "exam",
    shown: r.overall === null ? "–" : r.overall.toFixed(1),
    share: (r.overall ?? 0) / 9,
    mock: r.kind === "mock",
  }));
  const written = papers.map((p): Row => ({
    id: p.id,
    to: `#/paper/${p.id}`,
    created: p.created,
    skill: p.skill,
    title: p.title,
    english: true,
    shown: p.band != null ? p.band.toFixed(1) : `${p.correct}/${p.total}`,
    share: p.total ? (p.correct ?? 0) / p.total : (p.band ?? 0) / 9,
    mock: p.source === "mock",
  }));
  return [...spoken, ...written].sort((a, b) => b.created.localeCompare(a.created));
}

export function Results() {
  const { t, lang } = useText();
  const { tell, refresh } = useApp();
  const [talks, setTalks] = useState<Result[] | null>(null);
  const [papers, setPapers] = useState<PaperResult[]>([]);
  const [show, setShow] = useState<"all" | "mock" | Skill>("all");
  const [problem, setProblem] = useState<Key | null>(null);
  useEffect(() => {
    Promise.all([api.history(), api.papers()]).then(([a, b]) => {
      setTalks(a);
      setPapers(b);
    }, (error) => setProblem(problemKey(error)));
  }, []);
  const rows = useMemo(() => rowsOf(talks ?? [], papers, t), [talks, papers, t]);
  const shown = rows.filter((r) => show === "all" || (show === "mock" ? r.mock : r.skill === show));
  const date = new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const clear = () =>
    api.clearHistory().then(() => {
      setTalks([]);
      setPapers([]);
      tell(t("removed"));
      void refresh();
    }, (error) => setProblem(problemKey(error)));
  return (
    <>
      <PageHead title={t("navResults")} note={t("historyNote")} />
      <Problem text={problem} />
      {talks && rows.length === 0 && <div className="empty"><Buddy mood="hello" /><p>{t("noResults")}</p><a className="cta" href="#/speaking">{t("startIt")}</a></div>}
      {rows.length > 0 && (
        <>
          <Choice legend={t("show")} options={(["all", "mock", "listening", "reading", "writing", "speaking"] as const).map((k) => ({ value: k, label: t(k === "all" ? "cards_all" : k === "mock" ? "navMock" : k) }))} value={show} change={setShow} />
          <motion.ul className="list past" variants={group} initial="hidden" animate="shown" key={show}>
            {shown.slice(0, 200).map((r) => (
              <motion.li key={r.id} variants={item}>
                <motion.a href={r.to} whileHover={{ x: 8 }} transition={spring}>
                  <Icon name={r.skill} />
                  <span className="quiet">{date.format(new Date(r.created))}</span>
                  <b lang={r.english ? "en" : undefined}>{r.title}</b>
                  <Meter share={r.share} />
                  <span className="num">{r.shown}</span>
                </motion.a>
              </motion.li>
            ))}
          </motion.ul>
          {shown.length === 0 && <p className="quiet">{t("nothingHere")}</p>}
          <Sure ask={t("deleteSure")} yes={t("deleteYes")} no={t("deleteNo")} act={() => void clear()}>
            {(open) => <button className="link" onClick={open}>{t("deleteAll")}</button>}
          </Sure>
        </>
      )}
    </>
  );
}
