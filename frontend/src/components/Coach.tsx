import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useText } from "../i18n";
import { CHEERS, type Cheer, cheerFor } from "../lib/cheer";
import { effect } from "../lib/effects";
import type { Pair, Summary } from "../types";
import { Buddy } from "./Buddy";
import { spring } from "./Fun";
import { Icon } from "./Icon";

const STAY_MS = 14_000;

/** The buddy in the corner. It counts nothing itself: it reacts to the minutes that the server reports,
    and it waits while a mock test or a recording is running. */
export function Coach({ minutes, quiet, progress, name }: { minutes: number; quiet: boolean; progress: Summary | null; name: string }) {
  const { t, pick } = useText();
  const [said, setSaid] = useState<{ kind: Cheer; words: Pair } | null>(null);
  const waiting = useRef<Cheer | null>(null);
  const before = useRef(-1);
  const active = useRef(Date.now());
  const turn = useRef(Math.floor(Math.random() * 6));
  const on = progress?.prefs.reminders ?? false;
  const every = progress?.prefs.remind_minutes ?? 20;
  const target = progress?.prefs.daily_minutes ?? 20;

  const speak = useCallback((kind: Cheer) => {
    const list = CHEERS[kind];
    setSaid({ kind, words: list[turn.current++ % list.length]! });
    effect(kind === "target" ? "win" : "boing");
  }, []);

  useEffect(() => {
    if (minutes < 0) return;
    const kind = before.current < 0 ? null : cheerFor(before.current, minutes, every, target);
    if (before.current !== minutes) active.current = Date.now();
    before.current = minutes;
    if (kind) waiting.current = kind;
    if (!on) waiting.current = null;
    else if (waiting.current && !quiet) {
      speak(waiting.current);
      waiting.current = null;
    }
  }, [minutes, quiet, on, every, target, speak]);

  // The app is open but nobody is practising.
  useEffect(() => {
    if (!on || quiet) return;
    active.current = Date.now();
    const timer = setInterval(() => {
      if (document.hidden || Date.now() - active.current < every * 60_000) return;
      active.current = Date.now();
      speak("nudge");
    }, 20_000);
    return () => clearInterval(timer);
  }, [on, quiet, every, speak]);

  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(null), STAY_MS);
    return () => clearTimeout(timer);
  }, [said]);

  return (
    <div className="coach" role="status">
      <AnimatePresence>
        {said && !quiet && (
          <motion.div className="coach-in" initial={{ y: 180, rotate: 8 }} animate={{ y: 0, rotate: 0 }} exit={{ y: 220, opacity: 0 }} transition={spring}>
            <motion.div className="bubble" initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...spring, delay: 0.25 }}>
              <p>{pick(said.words).replace("{n}", String(minutes)).replace("{name}", name)}</p>
              {said.kind === "nudge" && <a className="link" href="#/" onClick={() => setSaid(null)}>{t("showIdeas")}</a>}
              <button className="icon-button" aria-label={t("close")} onClick={() => setSaid(null)}><Icon name="close" size={16} /></button>
            </motion.div>
            <Buddy mood={said.kind === "rest" ? "hello" : said.kind === "nudge" ? "speaking" : "happy"} size={104} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
