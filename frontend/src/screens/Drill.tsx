import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Cta, CountUp, Press, soft, spring } from "../components/Fun";
import { Icon } from "../components/Icon";
import { Meter, Problem, problemKey } from "../components/Pieces";
import { Reward } from "../components/Reward";
import { TrialClock } from "../components/Trial";
import { LiveLine } from "../components/VoiceLine";
import { type Key, useText } from "../i18n";
import { api, ApiError } from "../lib/api";
import { useApp, useBeat, useHush } from "../lib/app";
import { effect } from "../lib/effects";
import { href } from "../lib/route";
import { play, silence } from "../lib/sound";
import { useTake } from "../lib/take";
import { playWhen, readAloud } from "../lib/voice";
import type { Phone, SaidSound, SaidWord, SetDone, SoundChoice, SoundSet, TakeResult } from "../types";

type Said = Extract<TakeResult, { other: false }>;
export const verdict = (score: number): Key => (score >= 90 ? "verdictGreat" : score >= 78 ? "verdictGood" : score >= 62 ? "verdictFix" : "verdictTry");

/** One set, one item at a time. */
export function Drill({ set, sounds, making, again, leave }: { set: SoundSet; sounds: Phone[]; making: boolean; again: () => void; leave: () => void }) {
  const { t } = useText();
  const { me, ask, refresh } = useApp();
  const [at, setAt] = useState(0);
  const [done, setDone] = useState<SetDone | null>(null);
  const [problem, setProblem] = useState<Key | null>(null);
  const top = useRef<HTMLHeadingElement>(null);
  useHush(!done);
  useBeat(done || !me?.profile ? null : set.activity);
  useEffect(() => {
    scrollTo(0, 0);
    top.current?.focus({ preventScroll: true });
  }, [done]);
  useEffect(() => () => void silence(), []);

  const ending = useRef(false);
  const finish = useCallback(async () => {
    if (ending.current) return;
    ending.current = true;
    silence();
    setProblem(null);
    try {
      setDone(await api.finishSet(set.id));
      void refresh();
    } catch (error) {
      setProblem(problemKey(error));
    } finally {
      ending.current = false;
    }
  }, [set.id, refresh]);
  const next = useCallback(() => {
    silence();
    if (at + 1 < set.items.length) setAt(at + 1);
    else void finish();
  }, [at, set.items.length, finish]);

  if (done) return <Finished result={done} set={set} sounds={sounds} making={making} again={again} leave={leave} />;
  const Item = set.mode === "hear" ? Hear : set.mode === "stress" ? Stress : Speak;
  return (
    <div className="say-room">
      <header className="drill-top">
        <h1 ref={top} tabIndex={-1}>{t(`mode_${set.mode}`)}</h1>
        <span className="num quiet">{t("itemOf", { n: at + 1, m: set.items.length })}</span>
        {set.trial !== undefined && !me?.profile && <TrialClock seconds={set.trial} end={() => ask("trial_over")} quiet />}
        <button className="toggle" onClick={() => (me?.profile && at > 0 ? void finish() : leave())}><Icon name="close" size={18} /> {t("endSet")}</button>
      </header>
      <Meter share={(at + 1) / set.items.length} delay={0} />
      <Problem text={problem} />
      <AnimatePresence mode="wait">
        <motion.section key={at} className="drill-item" initial={{ opacity: 0, x: 60 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40, transition: { duration: 0.1 } }} transition={soft}>
          <Item set={set} n={at} sounds={sounds} last={at + 1 === set.items.length} next={next} fail={setProblem} />
        </motion.section>
      </AnimatePresence>
    </div>
  );
}

interface ItemProps { set: SoundSet; n: number; sounds: Phone[]; last: boolean; next: () => void; fail: (problem: Key | null) => void }

/** Plays the example of an item. Pressing again starts it from the beginning. */
function useExample(set: SoundSet, n: number, fail: (problem: Key | null) => void) {
  const made = useRef<Record<string, Promise<ArrayBuffer>>>({});
  const level = useRef(0);
  const hear = useCallback((slow = false) => {
    const key = String(slow);
    const sound = (made.current[key] ??= api.setSound(set.id, n, slow));
    return playWhen(sound, level).then(() => {}, (error) => {
      delete made.current[key];
      if (!(error instanceof ApiError && error.code.startsWith("trial"))) fail(error instanceof ApiError && error.code === "set_lost" ? "setLost" : "noVoice");
    });
  }, [set.id, n, fail]);
  return { hear, level };
}

function Next({ last, next, quiet = false }: { last: boolean; next: () => void; quiet?: boolean }) {
  const { t } = useText();
  if (quiet) return <button className="toggle" onClick={next}>{t("skipItem")}</button>;
  return <Cta onClick={next}>{t(last ? "lastItem" : "nextItem")} <Icon name="next" /></Cta>;
}

function Speak({ set, n, sounds, last, next, fail }: ItemProps) {
  const { t } = useText();
  const item = set.items[n]!;
  const long = (item.text ?? "").includes(" ");
  const { hear } = useExample(set, n, fail);
  const { on, problem, level, take, stop } = useTake();
  const [said, setSaid] = useState<Said | null>(null);
  const [note, setNote] = useState<Key | null>(null);
  const [working, setWorking] = useState(false);
  const mine = useRef<Int16Array<ArrayBuffer> | null>(null);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);

  async function say() {
    if (working) return;
    setNote(null);
    fail(null);
    const pcm = await take(long ? "sentence" : "word");
    if (!pcm || !here.current) return;
    setWorking(true);
    try {
      const told = await api.sayIn(set.id, n, new Blob([pcm]));
      if (!here.current) return;
      if (!told.heard) setNote("takeSilent");
      else if (told.other) setNote("takeOther");
      else {
        mine.current = pcm;
        setSaid(told);
        effect(told.score >= 78 ? "right" : "tap");
      }
    } catch (error) {
      if (here.current) fail(problemKey(error));
    } finally {
      if (here.current) setWorking(false);
    }
  }
  const other = item.options && item.answer !== undefined ? item.options[1 - item.answer]! : null;
  return (
    <>
      {other && <p className="quiet">{t("sayThis")}</p>}
      <div className={long ? "say-text long" : "say-text"} lang="en">
        {said ? <Marked words={said.words} sounds={sounds} /> : <p>{item.text}</p>}
        {!said && item.ipa && <p className="ipa" lang="en-fonipa">/{item.ipa}/</p>}
        {other && !said && <p className="quiet">{t("notThis", { word: other })}</p>}
      </div>
      {said && (
        <motion.div className="told" role="status" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={soft}>
          <b className="num score"><CountUp to={said.score} /></b>
          <div>
            {said.understood === null && <p>{t("understoodUnsure")}</p>}
            {typeof said.understood === "number" && item.options && (
              <p className={said.understood === item.answer ? "ok" : "off"}>
                <Icon name={said.understood === item.answer ? "check" : "close"} size={20} /> {t(said.understood === item.answer ? "understoodRight" : "understoodWrong", { word: item.options[said.understood]! })}
              </p>
            )}
            {(said.understood === undefined || said.understood === item.answer) && <p>{t(verdict(said.score))}</p>}
          </div>
        </motion.div>
      )}
      <Problem text={problem ?? note} />
      <div className="mic-lane">
        {on && <LiveLine level={level} tone="me" height={90} />}
        <p className="quiet" role="status">{on ? t("listeningNow") : working ? t("scoringTake") : ""}</p>
      </div>
      <div className="row drill-keys">
        {on ? (
          <Cta className="recording" onClick={stop}><Icon name="check" /> {t("stopTake")}</Cta>
        ) : (
          <Press className={said ? "toggle" : "cta"} disabled={working} onClick={() => void say()}><Icon name="speaking" /> {t(said ? "sayOnceMore" : "sayNow")}</Press>
        )}
        <Press className="toggle" disabled={on} onClick={() => void hear()}><Icon name="sound" size={18} /> {t("hearIt")}</Press>
        <Press className="toggle" disabled={on} onClick={() => void hear(true)}><Icon name="clock" size={18} /> {t("hearSlow")}</Press>
        {said && <Press className="toggle" disabled={on} onClick={() => mine.current && void play(mine.current)}><Icon name="profile" size={18} /> {t("hearMe")}</Press>}
        {!on && <Next last={last} next={next} quiet={!said} />}
      </div>
    </>
  );
}

const STATES: Record<SaidSound["state"], Key> = { good: "soundGood", close: "soundClose", off: "soundOff" };

/** The words that were said, with every sound under them. A sound that needs work opens its advice. */
export function Marked({ words, sounds }: { words: SaidWord[]; sounds: Phone[] }) {
  const { t, pick } = useText();
  const { variety } = useApp().settings;
  const all = words.flatMap((w, i) => w.sounds.map((s, k) => ({ s, id: `${i}-${k}` })));
  const worst = all.find(({ s }) => s.state === "off" && s.target) ?? all.find(({ s }) => s.state === "off") ?? all.find(({ s }) => s.state === "close");
  const [open, setOpen] = useState(worst?.id ?? null);
  const chosen = all.find(({ id }) => id === open)?.s;
  const phone = chosen && sounds.find((p) => p.id === chosen.sound);
  return (
    <>
      <div className="marked">
        {words.map((w, i) => (
          <span key={i} className="marked-word">
            <b>{w.text}</b>
            <span>
              {w.sounds.map((s, k) => (
                <motion.button
                  key={k}
                  className={`sound ${s.state} ${s.target ? "target" : ""}`}
                  aria-pressed={open === `${i}-${k}`}
                  aria-label={`${s.sign}, ${t(STATES[s.state])}`}
                  onClick={() => setOpen(`${i}-${k}`)}
                  lang="en-fonipa"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...spring, delay: Math.min(0.6, (i * 3 + k) * 0.025) }}
                >
                  {s.sign}
                </motion.button>
              ))}
            </span>
          </span>
        ))}
      </div>
      <div className="advice">
        {chosen ? (
          <motion.div key={open} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <p><b lang="en-fonipa">/{chosen.sign}/</b> <span className={`verdict ${chosen.state}`}>{t(STATES[chosen.state])}</span></p>
            {chosen.state !== "good" && <p>{chosen.heard ? t("heardAs", { sound: sounds.find((p) => p.id === chosen.heard)?.sign[variety] ?? "" }) : t("heardOther")}</p>}
            {phone && <p>{pick(phone.how)}</p>}
            {phone && <a className="link small" href={href("pronunciation", "sound", phone.id)}>{t("openSound")}</a>}
          </motion.div>
        ) : (
          <p className="quiet">{t("tapSound")}</p>
        )}
      </div>
    </>
  );
}

/** The first choice is sent once. Later presses only play the word. */
function useChoice(set: SoundSet, n: number, fail: (problem: Key | null) => void) {
  const [told, setTold] = useState<(SoundChoice & { chosen: number }) | null>(null);
  const asked = useRef(false);
  const choose = useCallback(async (chosen: number) => {
    if (asked.current) return;
    asked.current = true;
    fail(null);
    try {
      const answer = await api.chooseIn(set.id, n, chosen);
      effect(answer.right ? "right" : "wrong");
      setTold({ ...answer, chosen });
    } catch (error) {
      asked.current = false;
      fail(problemKey(error));
    }
  }, [set.id, n, fail]);
  return { told, choose };
}

function Hear({ set, n, last, next, fail }: ItemProps) {
  const { t } = useText();
  const { settings } = useApp();
  const { hear, level } = useExample(set, n, fail);
  const { told, choose } = useChoice(set, n, fail);
  const options = set.items[n]!.options!;
  useEffect(() => void hear(), [hear]);
  return (
    <>
      <h2>{t("whichWord")}</h2>
      <LiveLine level={level} tone="other" height={90} />
      <div className="row drill-keys">
        <Press className="toggle" onClick={() => void hear()}><Icon name="sound" size={18} /> {t("hearIt")}</Press>
        <Press className="toggle" onClick={() => void hear(true)}><Icon name="clock" size={18} /> {t("hearSlow")}</Press>
      </div>
      <div className="word-pair" lang="en">
        {options.map((word, i) => {
          const state = !told ? "" : i === told.answer ? "good" : i === told.chosen ? "off" : "dim";
          return (
            <motion.button key={word} className={`big-choice ${state}`} whileHover={told ? undefined : { y: -6, rotate: i ? 1 : -1 }} whileTap={{ scale: 0.95 }} transition={spring} onClick={() => (told ? void readAloud(word, settings.variety).catch(() => fail("noVoice")) : void choose(i))}>
              {told && <Icon name={i === told.answer ? "check" : i === told.chosen ? "close" : "sound"} size={26} />} {word}
            </motion.button>
          );
        })}
      </div>
      <Answer told={told} text={told && t(told.right ? "rightAnswer" : "wrongAnswer", { word: told.text })}>
        <p className="quiet small">{t("hearBoth")}</p>
      </Answer>
      <div className="row drill-keys">{told ? <Next last={last} next={next} /> : <Next last={last} next={next} quiet />}</div>
    </>
  );
}

function Answer({ told, text, children }: { told: SoundChoice | null; text: string | null; children?: React.ReactNode }) {
  return (
    <div className="answer" role="status">
      {told && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
          <p className={told.right ? "ok" : "off"}><Icon name={told.right ? "check" : "close"} size={20} /> <b>{text}</b> <span className="ipa" lang="en-fonipa">/{told.ipa}/</span></p>
          {children}
        </motion.div>
      )}
    </div>
  );
}

function Stress({ set, n, last, next, fail }: ItemProps) {
  const { t } = useText();
  const { hear } = useExample(set, n, fail);
  const { told, choose } = useChoice(set, n, fail);
  const item = set.items[n]!;
  return (
    <>
      <h2>{t("whichStrong")}</h2>
      <p className="say-text" lang="en">{item.text}</p>
      <div className="beats">
        {Array.from({ length: item.beats ?? 2 }, (_, i) => {
          const state = !told ? "" : i === told.answer ? "good" : i === told.chosen ? "off" : "dim";
          return (
            <motion.button key={i} className={`beat ${state}`} aria-label={t("partN", { n: i + 1 })} disabled={!!told} whileHover={{ scale: 1.12 }} whileTap={{ scale: 0.85 }} animate={{ scale: told ? (i === told.answer ? 1.3 : 0.7) : 1 }} transition={spring}
              onClick={() => void choose(i).then(() => hear())}>
              {i + 1}
            </motion.button>
          );
        })}
      </div>
      <Answer told={told} text={told && t(told.right ? "rightAnswer" : "strongWas", { n: told.answer + 1 })} />
      <div className="row drill-keys">
        <Press className="toggle" onClick={() => void hear()}><Icon name="sound" size={18} /> {t("hearIt")}</Press>
        <Press className="toggle" onClick={() => void hear(true)}><Icon name="clock" size={18} /> {t("hearSlow")}</Press>
        <Next last={last} next={next} quiet={!told} />
      </div>
    </>
  );
}

function Finished({ result, set, sounds, making, again, leave }: { result: SetDone; set: SoundSet; sounds: Phone[]; making: boolean; again: () => void; leave: () => void }) {
  const { t } = useText();
  return (
    <div className="say-room">
      <header className="drill-top"><h1 tabIndex={-1}>{t("setDone")}</h1></header>
      <div className="set-score">
        {result.score !== null && <b className="num"><CountUp to={result.score} /><small>%</small></b>}
        <p>{result.score !== null && <>{t("setScore")}<br /></>}<span className="quiet">{t("setCount", { n: result.done, m: result.total })}</span></p>
      </div>
      {result.reward && <Reward reward={result.reward} />}
      <div className="row section">
        <Cta disabled={making} onClick={again}><Icon name="repeat" /> {t(making ? "makingSet" : "anotherSet")}</Cta>
        <button className="toggle" onClick={leave}>{t("changeSettings")}</button>
        <a className="toggle" href="#/pronunciation">{t("otherWays")}</a>
      </div>
      {result.hardest.length > 0 && (
        <section className="section">
          <h2>{t("workOnNext")}</h2>
          <ul className="near">
            {result.hardest.map((id) => sounds.find((s) => s.id === id)).filter((s) => !!s).map((s) => (
              <li key={s.id}><a className="toggle" href={href("pronunciation", "sound", s.id)}><b lang="en-fonipa">/{s.sign[set.variety]}/</b> <span lang="en">{s.word}</span></a></li>
            ))}
          </ul>
        </section>
      )}
      <ul className="list set-items">
        {result.items.map((i, k) => (
          <li key={k}><span lang="en">{i.text}</span><span className={`num ${i.score === null ? "quiet" : i.score >= 60 ? "ok" : "off"}`}>{i.score === null ? "–" : i.score}</span></li>
        ))}
      </ul>
    </div>
  );
}
