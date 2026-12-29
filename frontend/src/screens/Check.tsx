import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Buddy } from "../components/Buddy";
import { Cta, group, item, Press } from "../components/Fun";
import { LiveLine } from "../components/VoiceLine";
import { type Key, useText } from "../i18n";
import { type Level, Mic, play, type Playing } from "../lib/sound";

/** Microphone check. Hands the open microphone to the test. */
export function Check({ begin, back, sample }: { begin: (mic: Mic, level: Level) => void; back: () => void; sample: () => void }) {
  const { t } = useText();
  const level = useRef(0);
  const mic = useRef<Mic | null>(null);
  const kept = useRef(false);
  const gone = useRef(false);
  const playing = useRef<Playing | null>(null);
  const [state, setState] = useState<"off" | "opening" | "on" | "recording" | "playing">("off");
  const [problem, setProblem] = useState<Key | null>(null);
  const [heard, setHeard] = useState(false);

  useEffect(() => {
    kept.current = gone.current = false;
    return () => {
      gone.current = true;
      playing.current?.stop();
      if (!kept.current) mic.current?.close();
    };
  }, []);
  useEffect(() => {
    if (state !== "on" || heard) return;
    const timer = setInterval(() => level.current > 0.16 && setHeard(true), 100);
    return () => clearInterval(timer);
  }, [state, heard]);

  async function open() {
    setProblem(null);
    setState("opening");
    try {
      const opened = await Mic.open(level);
      if (gone.current) return opened.close(); // left while the browser was asking
      mic.current = opened;
      setState("on");
    } catch (error) {
      setState("off");
      setProblem(error instanceof DOMException && error.name === "NotFoundError" ? "micNone" : "micDenied");
    }
  }

  async function tryIt() {
    const pieces: Int16Array[] = [];
    setState("recording");
    if (mic.current) mic.current.onPcm = (pcm) => pieces.push(new Int16Array(pcm));
    await new Promise((done) => setTimeout(done, 3000));
    if (!mic.current || gone.current) return;
    mic.current.onPcm = null;
    setState("playing");
    const all = new Int16Array(pieces.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of pieces) {
      all.set(p, at);
      at += p.length;
    }
    playing.current = play(all, level);
    await playing.current.done;
    setState("on");
  }

  const on = state !== "off" && state !== "opening";
  const status: Key | null = state === "recording" ? "recordingTest" : state === "playing" ? "playingTest" : on ? (heard ? "heard" : "sayHello") : null;
  return (
    <motion.section className="check stack" variants={group} initial="hidden" animate="shown">
      <motion.div className="hero-top" variants={item}>
        <h1 tabIndex={-1}>{t("checkTitle")}</h1>
        <Buddy mood={problem ? "sorry" : heard ? "happy" : on ? "listening" : "hello"} level={level} size={130} />
      </motion.div>
      <motion.p variants={item}>{t("privacy")}</motion.p>
      <motion.p variants={item} className="quiet small">{t("aiNote")}</motion.p>
      <LiveLine level={level} tone={state === "playing" ? "other" : on ? "me" : "idle"} />
      <p role="status">{status && t(status)}</p>
      {problem && (
        <motion.div role="alert" className="notice inline" initial={{ x: 0 }} animate={{ x: [0, -12, 10, -6, 0] }}>
          <span>{t(problem)}</span>
          <button className="link" onClick={sample}>{t("sample")}</button>
        </motion.div>
      )}
      <motion.div className="row" variants={item}>
        {on ? (
          <>
            <Cta
              disabled={state !== "on"}
              onClick={() => {
                if (!mic.current) return;
                kept.current = true;
                begin(mic.current, level);
              }}
            >
              {t("begin")}
            </Cta>
            <Press className="toggle" disabled={state !== "on"} onClick={tryIt}>{t("recordTest")}</Press>
          </>
        ) : (
          <Cta disabled={state === "opening"} onClick={open}>{t("allowMic")}</Cta>
        )}
        <Press className="toggle" onClick={back}>{t("back")}</Press>
      </motion.div>
    </motion.section>
  );
}
