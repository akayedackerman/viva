import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useText } from "../i18n";
import { useApp } from "../lib/app";
import { effect } from "../lib/effects";
import { spring } from "./Fun";
import { Icon } from "./Icon";

const MINUTE = 60;
const ROUND = 2 * Math.PI * 9;

/** The visitor's countdown. seconds: what was left when it appeared. quiet: no ticking while a recording plays. */
export function TrialClock({ seconds, end, quiet = false }: { seconds: number; end: () => void; quiet?: boolean }) {
  const { t } = useText();
  const [left, setLeft] = useState(Math.ceil(seconds));
  const now = useRef({ end, quiet });
  now.current = { end, quiet };
  useEffect(() => {
    const deadline = performance.now() + seconds * 1000;
    let shown = Math.ceil(seconds);
    const timer = setInterval(() => {
      const next = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
      if (next === shown) return;
      shown = next;
      setLeft(next);
      if (next > 0 && next <= 5 && !now.current.quiet) effect("tick");
      if (next > 0) return;
      clearInterval(timer);
      now.current.end();
    }, 200);
    return () => clearInterval(timer);
  }, [seconds]);
  const late = left <= 10;
  return (
    <motion.span className={`trial-clock ${late ? "late" : ""}`} role="timer" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={spring}>
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" className="rail" />
        <circle cx="12" cy="12" r="9" className="run" strokeDasharray={ROUND} strokeDashoffset={ROUND * (1 - Math.min(1, left / MINUTE))} />
      </svg>
      {t("trialLeft", { n: left })}
      {late && <span className="sr" role="status">{t("trialSoon")}</span>}
    </motion.span>
  );
}

/** What a visitor may still do with this test. Someone with a profile sees nothing. */
export function TrialNote({ test }: { test?: string }) {
  const { t } = useText();
  const { me, ask } = useApp();
  if (!me || me.profile) return null;
  const left = test === undefined ? undefined : me.trials[test];
  return (
    <p className="trial-note">
      <Icon name={left === 0 ? "lock" : "clock"} size={18} />
      <span>{left === 0 ? t("trialUsed") : left ? t("trialRunning", { n: left }) : t("trialFree")}</span>
      <button className="link" onClick={() => ask("profile_needed")}>{t("signUp")}</button>
    </p>
  );
}
