import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Buddy } from "../components/Buddy";
import { Burst, CountUp, Cta, group, item, Press, useTilt } from "../components/Fun";
import { Problem, problemKey } from "../components/Pieces";
import { TrialClock, TrialNote } from "../components/Trial";
import { LiveLine } from "../components/VoiceLine";
import { type Key, useText } from "../i18n";
import { api } from "../lib/api";
import { useApp } from "../lib/app";
import { effect, setListening } from "../lib/effects";
import { Mic, play, type Playing, silence } from "../lib/sound";
import { playWhen } from "../lib/voice";
import type { Marked, Recording, Variety } from "../types";

const LONGEST_ANSWER_MS = 6000;
const PAUSE_MS = 450;

export function Listening({ variety }: { variety: Variety }) {
  const { t, lang } = useText();
  const [papers, setPapers] = useState<Recording[] | null>(null);
  const { me } = useApp();
  const [failed, setFailed] = useState(false);
  const [problem, setProblem] = useState<Key | null>(null);
  const [paper, setPaper] = useState<{ paper: Recording; variety: Variety; trial: number | null } | null>(null); // keeps its accent, even if the switch is touched
  useEffect(() => {
    api.recordings(variety).then(setPapers, () => setFailed(true));
  }, [variety]);

  const open = (p: Recording) =>
    api.tryRecording(p.id).then(({ trial }) => setPaper({ paper: p, variety, trial }), (error) => setProblem(problemKey(error)));

  if (paper) return <Sitting key={paper.paper.id} {...paper} leave={() => setPaper(null)} />;
  return (
    <motion.section variants={group} initial="hidden" animate="shown">
      <motion.div className="hero-top" variants={item}>
        <div>
          <h1 tabIndex={-1} className="page-title">{t("choosePaper")}</h1>
          <p className="quiet">{t("listeningNote")}</p>
        </div>
        <Buddy mood="listening" size={140} />
      </motion.div>
      {failed && <p className="notice inline" role="alert">{t("loadFailed")}</p>}
      <Problem text={problem} />
      {me && !me.profile && <TrialNote />}
      <div className="papers">
        {papers?.map((p) => <PaperCard key={p.id} title={p.title[lang]} note={t(p.kind)} open={() => void open(p)} />)}
      </div>
    </motion.section>
  );
}

function PaperCard({ title, note, open }: { title: string; note: string; open: () => void }) {
  const tilt = useTilt(9);
  return (
    <motion.div variants={item}>
      <motion.button className="paper" {...tilt} whileTap={{ scale: 0.95 }} onPointerDown={() => effect("card")} onClick={open}>
        <b>{title}</b>
        <span className="quiet">{note}</span>
      </motion.button>
    </motion.div>
  );
}

type Player = "ready" | "waiting" | "playing" | "failed" | "finished";
const PLAYER_TEXT: Record<Player, Key> = { ready: "readFirst", waiting: "loadingSound", playing: "playingNow", failed: "soundFailed", finished: "playedOnce" };

function Sitting({ paper, variety, trial, leave }: { paper: Recording; variety: Variety; trial: number | null; leave: () => void }) {
  const { t, lang } = useText();
  const { me, ask } = useApp();
  const member = !!me?.profile;
  const [ended, setEnded] = useState(false);
  const over = ended && !member; // a visitor's free minute has passed: nothing works until they sign in
  const frozen = useRef(false);
  frozen.current = over;
  const [player, setPlayer] = useState<Player>("ready");
  const [answers, setAnswers] = useState(() => paper.questions.map(() => ""));
  const [saying, setSaying] = useState<number | null>(null);
  const [working, setWorking] = useState<number | null>(null);
  const [problem, setProblem] = useState<Key | null>(null);
  const [marked, setMarked] = useState<Marked | null>(null);
  const level = useRef(0);
  const playing = useRef<Playing | null>(null);
  const gone = useRef(false);
  const at = useRef(0);
  const mic = useRef<Mic | null>(null);
  const stopSaying = useRef<() => void>(() => {});
  const title = useRef<HTMLHeadingElement>(null);
  const sounds = useRef(new Map<string, Promise<ArrayBuffer>>()); // by accent and line
  const opening = useRef(false);

  const sound = (i: number) => {
    const key = `${variety} ${i}`;
    const known = sounds.current.get(key);
    if (known) return known;
    const asked = api.line(paper.id, i, variety);
    sounds.current.set(key, asked);
    asked.catch(() => sounds.current.delete(key)); // so that it can be tried again
    return asked;
  };

  useEffect(() => {
    gone.current = false;
    // The voice is made while the learner reads the questions, one sentence at a time.
    void (async () => {
      for (let i = 0; i < paper.lines && !gone.current && !frozen.current; i++) await sound(i).catch(() => {});
    })();
    return () => {
      gone.current = true;
      playing.current?.stop();
      stopSaying.current();
      mic.current?.close();
      setListening(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (marked) title.current?.focus();
  }, [marked]);

  async function listen() {
    setProblem(null);
    try {
      for (; at.current < paper.lines; at.current++) {
        setPlayer("waiting");
        const data = await sound(at.current);
        if (gone.current) return;
        if (frozen.current) return setPlayer("ready");
        setPlayer("playing");
        playing.current = play(data.slice(0), level); // decoding empties the buffer it is given
        if (!(await playing.current.done) || gone.current) return;
        await new Promise((done) => setTimeout(done, PAUSE_MS));
        if (gone.current) return;
        if (frozen.current) {
          at.current++;
          return setPlayer("ready");
        }
      }
      setPlayer("finished");
      effect("done");
    } catch {
      setPlayer("failed");
    }
  }

  function endTrial() {
    frozen.current = true;
    setEnded(true);
    playing.current?.stop();
    stopSaying.current();
    setPlayer((now) => (now === "playing" || now === "waiting" ? "ready" : now));
    ask("trial_over");
  }

  function write(i: number, text: string) {
    setAnswers((all) => all.map((a, k) => (k === i ? text : a)));
  }

  async function say(i: number) {
    if (opening.current) return; // pressed twice while the browser asks for the microphone
    opening.current = true;
    setProblem(null);
    silence();
    try {
      mic.current ??= await Mic.open(level);
    } catch (error) {
      setProblem(error instanceof DOMException && error.name === "NotFoundError" ? "micNone" : "micDenied");
      return;
    } finally {
      opening.current = false;
    }
    if (gone.current) return mic.current.close();
    const pieces: ArrayBuffer[] = [];
    setListening(true);
    setSaying(i);
    mic.current.onPcm = (pcm) => pieces.push(pcm);
    await new Promise<void>((done) => {
      const timer = setTimeout(done, LONGEST_ANSWER_MS);
      stopSaying.current = () => {
        clearTimeout(timer);
        done();
      };
    });
    if (mic.current) mic.current.onPcm = null;
    setListening(false);
    setSaying(null);
    if (gone.current) return;
    setWorking(i);
    try {
      const text = await api.spoken(new Blob(pieces));
      if (text) {
        write(i, text);
        effect("mark");
      } else setProblem("heardNothing");
    } catch {
      setProblem("engine_failed");
    }
    setWorking(null);
  }

  async function submit() {
    try {
      setMarked(await api.submit(paper.id, variety, answers));
      playing.current?.stop();
      scrollTo({ top: 0 });
    } catch (error) {
      setProblem(problemKey(error));
    }
  }

  const hear = (line: number) => void playWhen(sound(line), level).catch(() => setProblem("engine_failed"));

  // The keys keep these two apart, so that the results get their own entrance.
  if (marked)
    return (
      <motion.section key="marked" variants={group} initial="hidden" animate="shown">
        <motion.div className="hero-top score" variants={item}>
          <div>
            <h1 ref={title} tabIndex={-1} className="plain">{paper.title[lang]}</h1>
            <p className="page-title num" aria-label={t("correctOf", { n: marked.correct, total: marked.total })}>
              <CountUp to={marked.correct} />/{marked.total}
              {marked.correct > marked.total / 2 && <Burst />}
            </p>
            <p className="quiet">{t("noBand")}</p>
          </div>
          <Buddy mood={marked.correct > marked.total / 2 ? "happy" : "hello"} size={150} />
        </motion.div>
        <motion.div className="sheet" variants={item}>
          <ol>
            {marked.results.map((r, i) => (
              <motion.li key={i} className={r.right ? "right" : "wrong"} initial={{ opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.25 + i * 0.07, type: "spring", stiffness: 260, damping: 20 }}>
                <span className="n">{i + 1}</span>
                <span lang="en">
                  {paper.questions[i]?.before} <b className={r.right ? "good" : ""}>{r.answer}</b> {paper.questions[i]?.after}
                </span>
                <span className={r.right ? "good" : "fix"}>{r.right ? "✓" : "✗"}</span>
                {!r.right && <p className="quiet small">{t("yourWord")}{t("colon")}<span lang="en">{r.given || t("blank")}</span></p>}
                <button className="link small" onClick={() => hear(r.line)}>{t("hearLine")}</button>
              </motion.li>
            ))}
          </ol>
        </motion.div>
        <details>
          <summary>{t("transcript")}</summary>
          <div className="script" lang="en">{marked.script.map((l, i) => <p key={i} className={l.who}>{l.text}</p>)}</div>
        </details>
        {problem && <p className="notice inline" role="alert">{t(problem)}</p>}
        <div className="section"><Cta onClick={leave}>{t("otherPaper")}</Cta></div>
      </motion.section>
    );

  const busy = player === "playing" || player === "waiting";
  return (
    <motion.section key="paper" initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }}>
      <div className="player">
        <div className="row">
          <Buddy mood={saying !== null ? "listening" : player === "playing" ? "speaking" : working !== null || player === "waiting" ? "thinking" : "hello"} level={level} size={84} />
          <div style={{ flex: "1 1 16em" }}>
            <h1 tabIndex={-1} style={{ fontSize: 24 }}>{paper.title[lang]}</h1>
            <p className="quiet small" role="status">{t(PLAYER_TEXT[player])}</p>
          </div>
          {trial !== null && !member && !ended && <TrialClock seconds={trial} end={endTrial} quiet />}
          {!busy && !over && player !== "finished" && <Cta onClick={listen}>{t("playOnce")}</Cta>}
        </div>
        {over && <div className="trial-end"><p>{t("trialOverNote")}</p><Cta onClick={() => ask("trial_over")}>{t("signUpOrIn")}</Cta></div>}
        <LiveLine level={level} tone={saying !== null ? "me" : player === "playing" ? "other" : "idle"} height={74} />
      </div>
      <AnimatePresence>
        {problem && (
          <motion.p className="notice inline" role="alert" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{t(problem)}</motion.p>
        )}
      </AnimatePresence>
      <div className="sheet">
        <ol>
          {paper.questions.map((q, i) => (
            <li key={i}>
              <span className="n">{i + 1}</span>
              <label lang="en">
                {q.before}
                <input value={answers[i]} disabled={over} onChange={(e) => write(i, e.target.value)} maxLength={100} autoComplete="off" spellCheck={false} aria-label={`${t("question", { n: i + 1 })}: ${q.before} … ${q.after}`} />
                {q.after}
              </label>
              {saying === i ? (
                <Press className="toggle" onClick={() => stopSaying.current()}>{t("stopSaying")}</Press>
              ) : (
                <Press className="toggle" disabled={over || busy || saying !== null || working !== null} onClick={() => void say(i)}>{t(working === i ? "hearingYou" : "sayAnswer")}</Press>
              )}
            </li>
          ))}
        </ol>
        <p className="quiet small">{t("afterRecording")}</p>
      </div>
      <div className="row" style={{ marginTop: 24 }}>
        <Cta disabled={over || busy || saying !== null || working !== null} onClick={() => void submit()}>{t("checkAnswers")}</Cta>
        <Press className="toggle" onClick={leave}>{t("back")}</Press>
      </div>
    </motion.section>
  );
}
