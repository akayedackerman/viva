import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Buddy } from "../components/Buddy";
import { Cta, Press, soft, spring } from "../components/Fun";
import { Icon } from "../components/Icon";
import { Choice, PageHead, Problem, problemKey } from "../components/Pieces";
import { LiveLine } from "../components/VoiceLine";
import { type Key, useText } from "../i18n";
import { api } from "../lib/api";
import { useApp } from "../lib/app";
import { effect } from "../lib/effects";
import { compare, readAloud, useSpoken } from "../lib/voice";
import type { Card } from "../types";

type Show = "all" | Card["kind"] | "learned";

/** The learner's own mistakes and words, brought back until they stick. */
export function Notebook() {
  const { t } = useText();
  const { refresh, tell } = useApp();
  const [cards, setCards] = useState<Card[] | null>(null);
  const [problem, setProblem] = useState<Key | null>(null);
  const [drill, setDrill] = useState<string[] | null>(null);
  const [show, setShow] = useState<Show>("all");
  const [find, setFind] = useState("");
  const load = useCallback(() => api.cards().then(setCards, (error) => setProblem(problemKey(error))), []);
  useEffect(() => void load(), [load]);
  const due = useMemo(() => cards?.filter((c) => c.ready) ?? [], [cards]);
  if (!cards) return <Problem text={problem} />;
  if (drill)
    return (
      <Drill
        cards={drill.map((id) => cards.find((c) => c.id === id)!).filter(Boolean)}
        end={() => {
          setDrill(null);
          void load();
          void refresh();
        }}
      />
    );
  const shown = cards.filter((c) => (show === "all" || (show === "learned" ? c.learned : c.kind === show)) && `${c.front} ${c.back}`.toLowerCase().includes(find.toLowerCase()));
  return (
    <>
      <PageHead title={t("navNotebook")} note={t("notebookNote")}>
        {due.length > 0 && <Cta onClick={() => setDrill(due.slice(0, 20).map((c) => c.id))}>{t("reviewN", { n: Math.min(20, due.length) })}</Cta>}
      </PageHead>
      <Problem text={problem} />
      <AddWord added={load} />
      {cards.length === 0 ? (
        <div className="empty"><Buddy mood="hello" /><p className="lead">{t("notebookEmpty")}</p></div>
      ) : (
        <section className="section">
          <div className="filters">
            <Choice legend={t("show")} options={(["all", "sentence", "word", "answer", "learned"] as const).map((k) => ({ value: k, label: t(`cards_${k}` as Key) }))} value={show} change={setShow} />
            <label className="field"><b>{t("find")}</b><input type="search" value={find} onChange={(e) => setFind(e.target.value)} /></label>
          </div>
          <ul className="card-list">
            {shown.slice(0, 100).map((c) => (
              <li key={c.id}>
                <div lang="en"><p className={c.kind === "sentence" ? "was" : "word-front"}>{c.front}</p><p className="better-line">{c.back}</p>{c.note && <p className="quiet small">{c.note}</p>}</div>
                <span className="steps-left" role="img" aria-label={t("knownTimes", { n: Math.min(4, c.step) })}>{[1, 2, 3, 4].map((n) => <i key={n} className={c.step >= n ? "on" : ""} />)}</span>
                <button className="icon-button" aria-label={t("remove")} onClick={() => void api.removeCard(c.id).then(() => { setCards(cards.filter((x) => x !== c)); tell(t("removed")); }, () => {})}><Icon name="bin" size={18} /></button>
              </li>
            ))}
          </ul>
          {shown.length > 100 && <p className="quiet">{t("moreCards", { n: shown.length - 100 })}</p>}
        </section>
      )}
    </>
  );
}

function AddWord({ added }: { added: () => Promise<void> }) {
  const { t } = useText();
  const { status, tell } = useApp();
  const [word, setWord] = useState("");
  const [sense, setSense] = useState("");
  const [example, setExample] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Key | null>(null);
  const now = useRef(word);
  now.current = word;
  const adding = useRef(false);
  async function look() {
    setBusy(true);
    setProblem(null);
    try {
      const found = await api.word(word.trim(), "");
      if (now.current === word) {
        setSense(`${found.meaning} ${found.zh}`);
        setExample(found.example);
      }
    } catch (error) {
      setProblem(problemKey(error));
    }
    setBusy(false);
  }
  async function add() {
    if (adding.current) return;
    adding.current = true;
    try {
      await api.addCard({ kind: "word", front: word.trim(), back: sense.trim(), note: example });
      setWord("");
      setSense("");
      setExample("");
      tell(t("wordKept"));
      await added();
    } catch (error) {
      setProblem(problemKey(error));
    }
    adding.current = false;
  }
  return (
    <form
      className="add-word"
      onSubmit={(e) => {
        e.preventDefault();
        if (word.trim() && sense.trim()) void add();
      }}
    >
      <label className="field"><b>{t("newWord")}</b><input lang="en" value={word} maxLength={60} onChange={(e) => setWord(e.target.value)} /></label>
      <label className="field wide"><b>{t("itsMeaning")}</b><input value={sense} maxLength={400} onChange={(e) => setSense(e.target.value)} /></label>
      <button type="button" className="toggle" disabled={!word.trim() || busy || status?.engines.llm !== "ready"} onClick={() => void look()}><Icon name="sparkle" size={18} /> {t(busy ? "lookingUp" : "lookUp")}</button>
      <button className="toggle" disabled={!word.trim() || !sense.trim()}><Icon name="plus" size={18} /> {t("add")}</button>
      {example && <p lang="en" className="quiet small">{example}</p>}
      <Problem text={problem} />
    </form>
  );
}

function Drill({ cards, end }: { cards: Card[]; end: () => void }) {
  const { t } = useText();
  const { settings } = useApp();
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(false);
  const [knew, setKnew] = useState(0);
  const [heard, setHeard] = useState<ReturnType<typeof compare> | null>(null);
  const { state, problem, level, listen, stop } = useSpoken();
  const card = cards[at];
  async function answer(known: boolean) {
    effect(known ? "right" : "drop");
    void api.answerCard(card!.id, known).catch(() => {});
    if (known) setKnew(knew + 1);
    setOpen(false);
    setHeard(null);
    setAt(at + 1);
  }
  async function say() {
    const text = await listen();
    if (!text) return;
    const words = compare(card!.kind === "sentence" ? card!.back : card!.front, text);
    setHeard(words);
    effect(words.every((w) => w.ok) ? "right" : "mark");
  }
  useEffect(() => {
    if (card) return;
    effect("win");
  }, [card]);
  if (!card)
    return (
      <div className="empty">
        <Buddy mood="happy" size={170} />
        <h1>{t("drillDone")}</h1>
        <p className="lead">{t("drillScore", { n: knew, total: cards.length })}</p>
        <Cta onClick={end}>{t("backToNotebook")}</Cta>
      </div>
    );
  return (
    <section className="drill">
      <div className="row between"><p className="quiet">{at + 1} / {cards.length}</p><button className="link" onClick={end}>{t("stopHere")}</button></div>
      <AnimatePresence mode="popLayout">
        <motion.article key={card.id} className="flash" initial={{ opacity: 0, x: 120, rotate: 6 }} animate={{ opacity: 1, x: 0, rotate: 0 }} exit={{ opacity: 0, x: -140, rotate: -8 }} transition={soft}>
          <p className="quiet small">{t(`ask_${card.kind}` as Key)}</p>
          <p className="flash-front" lang="en">{card.front}</p>
          <AnimatePresence>
            {open && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} transition={spring}>
                <p className="flash-back" lang="en">{heard ? heard.map((w, i) => <span key={i} className={w.ok ? "good" : "fix"}>{w.word}{w.ok ? "" : "*"} </span>) : card.back}</p>
                {heard && <p className="small" role="status">{t(heard.every((w) => w.ok) ? "saidAll" : "saidSome")}</p>}
                {card.note && <p className="quiet">{card.note}</p>}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.article>
      </AnimatePresence>
      <Problem text={problem} />
      {state !== "off" && <LiveLine level={level} tone={state === "recording" ? "me" : "idle"} height={70} />}
      <div className="row">
        {!open ? (
          <Cta onClick={() => { effect("flip"); setOpen(true); }}>{t("showAnswer")}</Cta>
        ) : (
          <>
            <Cta disabled={state !== "off"} onClick={() => void answer(true)}>{t("knewIt")}</Cta>
            <Press className="toggle" disabled={state !== "off"} onClick={() => void answer(false)}>{t("notYet")}</Press>
            <Press className="toggle" onClick={() => void readAloud(card.kind === "sentence" ? card.back : card.front, settings.variety).catch(() => {})} disabled={state !== "off"}><Icon name="sound" size={18} /> {t("hearBetter")}</Press>
            {card.kind !== "answer" && (state === "recording" ? <Press className="toggle" onClick={stop}>{t("stopSaying")}</Press> : <Press className="toggle" disabled={state === "working"} onClick={() => void say()}><Icon name="speaking" size={18} /> {t(state === "working" ? "hearingYou" : "sayAgain")}</Press>)}
          </>
        )}
      </div>
    </section>
  );
}
