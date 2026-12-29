import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Buddy, type Mood } from "../components/Buddy";
import { Cta, Press, soft, useTilt } from "../components/Fun";
import { Icon } from "../components/Icon";
import { TrialClock } from "../components/Trial";
import { LiveLine } from "../components/VoiceLine";
import { type Key, useText } from "../i18n";
import { effect, setListening } from "../lib/effects";
import { ExamSocket } from "../lib/socket";
import { useWake } from "../lib/awake";
import { fromBase64, type Level, type Mic, play, type Playing } from "../lib/sound";
import { useApp, useBeat, useHush } from "../lib/app";
import type { Report, ServerMessage, Step, Talk } from "../types";

type Phase = "connecting" | "held" | "asking" | "preparing" | "answering" | "thinking" | "scoring" | "trial" | "lost";
const STAGES = ["listening", "grading", "correcting", "advising", "coaching"] as const;
const STAGE_TEXT: Record<(typeof STAGES)[number], Key> = {
  listening: "stageListening",
  grading: "stageGrading",
  correcting: "stageCorrecting",
  advising: "stageAdvising",
  coaching: "stageCoaching",
};
const MOODS: Record<Phase, Mood> = {
  connecting: "hello",
  held: "hello",
  asking: "speaking",
  preparing: "thinking",
  answering: "listening",
  thinking: "thinking",
  scoring: "thinking",
  trial: "happy",
  lost: "sorry",
};

interface Props {
  plan: Talk;
  mic: Mic;
  level: Level;
  done: (report: Report) => void;
  leave: () => void;
}

export function Exam({ plan, mic, level, done, leave }: Props) {
  const { t } = useText();
  const { settings, me, ask: gate } = useApp();
  const member = !!me?.profile;
  const { variety } = settings;
  const { mode } = plan;
  const [activity, setActivity] = useState<string | null>(null);
  useBeat(activity, true);
  useHush(true);
  const tilt = useTilt();
  const [phase, setPhase] = useState<Phase>("connecting");
  const [step, setStep] = useState<Step | null>(null);
  const [left, setLeft] = useState(0);
  const [total, setTotal] = useState(1);
  const [stage, setStage] = useState<{ name: (typeof STAGES)[number]; done: number; total: number }>({ name: "listening", done: 0, total: 0 });
  const [trial, setTrial] = useState<number | null>(null);
  const [dropped, setDropped] = useState(false);
  const [failed, setFailed] = useState(false);
  const [ending, setEnding] = useState(false);
  const [textShown, setTextShown] = useState(true);
  const [notes, setNotes] = useState("");
  const socket = useRef<ExamSocket | null>(null);
  const waits = useRef(false);
  const playing = useRef<Playing | null>(null);
  const examiner = useRef(0);
  const deadline = useRef(0);
  const { back: _, ...asked } = plan;
  const start = useRef(asked);
  const finish = useRef(done);
  finish.current = done;

  const timer = useCallback((seconds: number) => {
    deadline.current = performance.now() + seconds * 1000;
    setTotal(seconds);
    setLeft(seconds);
  }, []);

  const answer = useCallback(
    (s: Step) => {
      playing.current?.stop();
      socket.current?.send("answer_start");
      setListening(true);
      mic.onPcm = (pcm) => socket.current?.sendAudio(pcm);
      timer(s.max_s);
      setPhase("answering");
    },
    [mic, timer],
  );

  const ask = useCallback(
    async (s: Step) => {
      playing.current?.stop();
      mic.onPcm = null;
      setListening(false);
      effect("card");
      setPhase("asking");
      if (s.audio) {
        const now = play(fromBase64(s.audio), examiner);
        playing.current = now;
        const ended = await now.done.catch(() => true); // a broken sound must not stop the test
        if (!ended) return;
      }
      if (s.prep_s > 0) {
        timer(s.prep_s);
        setPhase("preparing");
      } else answer(s);
    },
    [answer, mic, timer],
  );

  useEffect(() => {
    const onMessage = (m: ServerMessage) => {
      setDropped(false);
      if (m.type === "session") setActivity(m.activity);
      else if (m.type === "step") {
        setFailed(false);
        setStep(m);
        if (m.trial !== undefined) setTrial(m.trial);
        if (waits.current) setPhase("held"); // back after a break: the examiner waits until the learner is ready
        else void ask(m);
        waits.current = false;
      } else if (m.type === "trial_over") {
        mic.onPcm = null;
        playing.current?.stop();
        setListening(false);
        setTrial(null);
        setPhase("trial");
      } else if (m.type === "saved") setPhase("thinking");
      else if (m.type === "scoring") {
        setPhase("scoring");
        setStage({ name: m.stage, done: m.done ?? 0, total: m.total ?? 0 });
      } else if (m.type === "report") finish.current(m.report);
      else if (m.type === "error") {
        if (["session_lost", "bad_message", "no_paper"].includes(m.code)) setPhase("lost");
        else setFailed(true);
      }
    };
    const onDrop = () => {
      mic.onPcm = null;
      playing.current?.stop();
      setListening(false);
      waits.current = true;
      setDropped(true);
    };
    socket.current = new ExamSocket({ ...start.current, variety }, onMessage, onDrop);
    return () => {
      socket.current?.close();
      playing.current?.stop();
      mic.onPcm = null;
      setListening(false);
    };
  }, [ask, mic, variety]);

  useEffect(() => {
    if (phase !== "trial") return;
    effect("done");
    if (!member) gate("trial_over");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, gate]);
  /** With the new profile. The server asks the question that was cut off once more. */
  function goOn() {
    waits.current = true;
    setPhase("connecting");
    socket.current?.resume();
  }
  useWake(() => {
    if (phase !== "asking" && phase !== "preparing" && phase !== "answering") return;
    playing.current?.stop();
    mic.onPcm = null;
    setListening(false);
    goOn();
  });

  const stop = useCallback(() => {
    mic.onPcm = null;
    setListening(false);
    effect("done");
    socket.current?.send("answer_end");
    setPhase("thinking");
  }, [mic]);

  useEffect(() => {
    if ((phase !== "preparing" && phase !== "answering") || !step) return;
    const tick = setInterval(() => {
      const now = Math.max(0, (deadline.current - performance.now()) / 1000);
      setLeft(now);
      if (now > 0) return;
      clearInterval(tick);
      if (phase === "preparing") answer(step);
      else stop();
    }, 200);
    return () => clearInterval(tick);
  }, [phase, step, answer, stop]);

  // Only while preparing: the microphone is recording during an answer.
  const lastSeconds = phase === "preparing" && left <= 5 ? Math.ceil(left) : 0;
  useEffect(() => {
    if (lastSeconds > 0) effect("tick");
  }, [lastSeconds]);

  function end() {
    playing.current?.stop();
    mic.onPcm = null;
    setListening(false);
    setEnding(false);
    setPhase("scoring");
    socket.current?.send("finish");
  }

  const coached = mode === "interview" || mode === "introduction";
  if (phase === "lost")
    return (
      <section className="check stack">
        <Buddy mood="sorry" />
        <h1>{t("lost")}</h1>
        <Cta onClick={leave}>{t("back")}</Cta>
      </section>
    );

  if (phase === "trial")
    return (
      <section className="check stack">
        <div className="hero-top"><h1 tabIndex={-1}>{t(member ? "trialWelcome" : "trialOver")}</h1><Buddy mood="happy" size={130} /></div>
        <p className="lead">{t("trialTalkNote")}</p>
        <div className="row">
          {member ? <Cta onClick={goOn}>{t("continueTest")}</Cta> : <Cta onClick={() => gate("trial_over")}>{t("signUpOrIn")}</Cta>}
          <Press className="toggle" onClick={leave}>{t("back")}</Press>
        </div>
      </section>
    );

  if (phase === "scoring") {
    const at = STAGES.indexOf(stage.name);
    return (
      <motion.section key="scoring" className="check" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
        <div className="hero-top">
          <h1 tabIndex={-1}>{t("scoringTitle")}</h1>
          <Buddy mood="thinking" />
        </div>
        <ol className="stages" aria-live="polite">
          {STAGES.filter((name) => coached || name !== "coaching").map((name, i) => (
            <motion.li key={name} className={i < at ? "done" : i === at ? "now" : ""} initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} transition={{ ...soft, delay: i * 0.09 }}>
              <span>
                {t(STAGE_TEXT[name])}
                {name === "listening" && i === at && stage.total > 1 ? ` (${stage.done + 1}/${stage.total})` : ""}
              </span>
            </motion.li>
          ))}
        </ol>
        <p className="quiet">{t("scoringNote")}</p>
        {dropped && <p role="alert">{t("reconnecting")}</p>}
      </motion.section>
    );
  }

  const cue = step?.kind === "cue";
  const long = cue || step?.kind === "introduction"; // time to prepare, then one long answer
  const phaseText: Key =
    phase === "connecting" ? "connecting" : phase === "held" ? "heldTalk" : phase === "asking" ? (mode === "free" ? "partner" : coached ? "interviewerAsks" : "asking") : phase === "preparing" ? "prepare" : phase === "thinking" ? "thinking" : long ? "keepTalking" : "answer";
  const hint: Key | null = phase === "held" ? "heldTalkNote" : phase === "asking" ? "listenHint" : phase === "preparing" ? "prepHint" : phase === "answering" ? (cue ? "talkHint" : long ? "introHint" : "answerHint") : null;
  const seconds = Math.ceil(left);
  const parts: [number, Key][] = [[1, "p1"], [2, "p2"], [3, "p3"]];
  const shownParts = mode === "full" || mode === "mock" ? parts : parts.filter(([n]) => mode === `part${n}`);

  return (
    <motion.section key="room" className="room" initial={{ opacity: 0, scale: 0.96, y: 30 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={soft}>
      <div className="room-top">
        <ol className="parts">
          {coached ? (
            <li aria-current="step">{t(mode === "interview" ? "navInterviews" : "navIntroductions")}{mode === "interview" && step && ` ${step.number}/${plan.count}`}</li>
          ) : mode === "free" ? (
            <li aria-current="step">{t("free")}</li>
          ) : (
            shownParts.map(([n, name]) => (
              <li key={n} aria-current={step?.part === n ? "step" : undefined}>
                {t(name)}
                {step?.part === n && <motion.i layoutId="part" className="underline time" transition={soft} />}
              </li>
            ))
          )}
        </ol>
        {trial !== null && !member && <TrialClock seconds={trial} end={() => {}} quiet />}
        {ending ? (
          <motion.div className="row" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
            {step && step.number > 1 && <Press className="toggle" onClick={end}>{t("endNow")}</Press>}
            <Press className="toggle" onClick={leave}>{t("leaveNow")}</Press>
            <Press className="toggle" onClick={() => setEnding(false)}>{t("keepGoing")}</Press>
          </motion.div>
        ) : (
          <button className="link" onClick={() => setEnding(true)}>{t("endTest")}</button>
        )}
      </div>
      {dropped && <p className="notice inline" role="alert">{t("reconnecting")}</p>}
      {failed && <p className="notice inline" role="alert">{t("replyFailed")}</p>}
      <div className="table">
        <motion.div className="deck" {...tilt}>
          <AnimatePresence mode="popLayout">
            <motion.article
              key={step?.number ?? 0}
              className="card"
              lang="en"
              initial={{ opacity: 0, x: 120, y: -30, rotate: 9 }}
              animate={{ opacity: 1, x: 0, y: 0, rotate: -0.6 }}
              exit={{ opacity: 0, x: -160, y: 20, rotate: -14 }}
              transition={soft}
            >
              {step &&
                (textShown || long ? (
                  <>
                    <h2>{step.text}</h2>
                    {cue && (
                      <>
                        <p>{t("shouldSay")}</p>
                        <ul>{step.points.map((p) => <li key={p}>{p}</li>)}</ul>
                        <p>{step.why}</p>
                      </>
                    )}
                    {step.kind === "introduction" && <ul>{step.points.map((p) => <li key={p}>{p}</li>)}</ul>}
                  </>
                ) : (
                  <p className="quiet">{t("hiddenText")}</p>
                ))}
            </motion.article>
          </AnimatePresence>
          {step && !long && (
            <button className="link small" onClick={() => setTextShown(!textShown)}>{t(textShown ? "hideText" : "showText")}</button>
          )}
        </motion.div>
        <div className={`clock ${phase === "answering" ? "speaking" : ""}`}>
          <div className="clock-top">
            <div>
              <p aria-live="polite">{t(phaseText)}</p>
              <motion.div
                className="num"
                role="timer"
                animate={seconds <= 10 && (phase === "answering" || phase === "preparing") ? { scale: [1, 1.08, 1] } : { scale: 1 }}
                transition={{ duration: 0.5 }}
                key={seconds <= 10 ? seconds : "calm"}
              >
                {phase === "preparing" || phase === "answering" ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : "–:––"}
              </motion.div>
            </div>
            <Buddy mood={MOODS[phase]} level={phase === "asking" ? examiner : level} size={130} />
          </div>
          <div className="bar"><i style={{ transform: `scaleX(${phase === "preparing" || phase === "answering" ? left / total : 0})` }} /></div>
          {long && (
            <label>
              {t("notes")}
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
            </label>
          )}
        </div>
      </div>
      <div className="live">
        <LiveLine level={phase === "asking" ? examiner : level} tone={phase === "asking" ? "other" : phase === "answering" ? "me" : "idle"} />
        <div className="live-foot">
          <p className="quiet">{hint && t(hint)}</p>
          <div className="row">
            {phase === "answering" && step?.audio && !long && (
              <Press className="toggle" onClick={() => void ask(step)}>{t("hearAgain")}</Press>
            )}
            {phase === "held" && step && <Cta onClick={() => void ask(step)}><Icon name="play" /> {t("continueTest")}</Cta>}
            {phase === "preparing" && step && <Cta onClick={() => answer(step)}>{t("startTalking")}</Cta>}
            {phase === "answering" && <Cta onClick={stop}>{t(long ? "finishTalk" : "finishAnswer")}</Cta>}
          </div>
        </div>
      </div>
    </motion.section>
  );
}
