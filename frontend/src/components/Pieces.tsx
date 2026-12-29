import { motion } from "motion/react";
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import { type Key, useText } from "../i18n";
import { api, ApiError } from "../lib/api";
import { effect } from "../lib/effects";
import type { Job } from "../types";
import { Icon, type IconName } from "./Icon";
import { spring } from "./Fun";

/** Prints the page. Every system can also save that as a PDF file. */
export function PrintButton() {
  const { t } = useText();
  return <button className="toggle no-print" onClick={() => window.print()}><Icon name="results" size={18} /> {t("print")}</button>;
}

/** The top of a page: where you are, and what it is for. */
export function PageHead({ title, note, up, children }: { title: string; note?: string; up?: [string, string][]; children?: ReactNode }) {
  const { t } = useText();
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus({ preventScroll: true }), []);
  return (
    <header className="page-head">
      {up && (
        <nav aria-label={t("youAreHere")} className="crumbs">
          <ol>
            {up.map(([to, name]) => <li key={to}><a href={to}>{name}</a></li>)}
            <li aria-current="page">{title}</li>
          </ol>
        </nav>
      )}
      <div className="page-line">
        <div>
          <h1 ref={head} tabIndex={-1} className="page-title">{title}</h1>
          {note && <p className="quiet lead">{note}</p>}
        </div>
        {children}
      </div>
    </header>
  );
}

export interface Pick<T> {
  value: T;
  label: string;
  note?: string;
  icon?: IconName;
}

/** One choice out of a few. These are real radio buttons, so the arrow keys work. */
export function Choice<T extends string | number>({ legend, options, value, change, cards = false }: { legend: string; options: Pick<T>[]; value: T; change: (value: T) => void; cards?: boolean }) {
  const name = useId();
  return (
    <fieldset className={cards ? "choice cards" : "choice"}>
      <legend>{legend}</legend>
      <div>
        {options.map((o) => (
          <label key={o.value} className={o.value === value ? "on" : ""}>
            <input
              type="radio"
              name={name}
              checked={o.value === value}
              onChange={() => {
                effect("tap");
                change(o.value);
              }}
            />
            {o.value === value && <motion.i layoutId={name} className="chosen" transition={spring} />}
            {o.icon && <Icon name={o.icon} />}
            <span><b>{o.label}</b>{o.note && <small>{o.note}</small>}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Switch({ label, note, on, change }: { label: string; note?: string; on: boolean; change: (on: boolean) => void }) {
  return (
    <label className="switch">
      <input
        type="checkbox"
        role="switch"
        checked={on}
        onChange={(e) => {
          effect("tap");
          change(e.target.checked);
        }}
      />
      <span className="rail"><motion.i layout transition={spring} style={{ marginLeft: on ? 20 : 0 }} /></span>
      <span><b>{label}</b>{note && <small className="quiet">{note}</small>}</span>
    </label>
  );
}

/** A bar that fills to a share between 0 and 1. The words beside it carry the value. */
export function Meter({ share, delay = 0.15, tone }: { share: number; delay?: number; tone?: "time" | "ink" }) {
  return (
    <span className={`track ${tone ?? ""}`} aria-hidden="true">
      <motion.i initial={{ scaleX: 0 }} animate={{ scaleX: Math.max(0, Math.min(1, share)) }} transition={{ type: "spring", stiffness: 120, damping: 20, delay }} />
    </span>
  );
}

/** Asks once more before something that cannot be undone. */
export function Sure({ ask, yes, no, act, children }: { ask: string; yes: string; no: string; act: () => void; children: (open: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!open) return children(() => setOpen(true));
  return (
    <motion.div className="row sure" role="alertdialog" aria-label={ask} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <span>{ask}</span>
      <button className="toggle fix" onClick={() => { setOpen(false); act(); }}>{yes}</button>
      <button className="toggle" autoFocus onClick={() => setOpen(false)}>{no}</button>
    </motion.div>
  );
}

const PROBLEMS: Record<string, Key> = {
  offline: "offline",
  no_exercise: "noExercise",
  engine_failed: "workFailed",
  llm_not_running: "llmStopped",
  llm_missing: "llmMissing",
  model_missing: "modelMissing",
  no_paper: "noPaper",
  bad_username: "badUsername",
  bad_email: "badEmail",
  bad_phone: "badPhone",
  weak_password: "weakPassword",
  username_taken: "usernameTaken",
  email_taken: "emailTaken",
  phone_taken: "phoneTaken",
  wrong_sign_in: "wrongSignIn",
  wrong_password: "wrongPassword",
  wrong_code: "wrongCode",
  too_many_tries: "tooManyTries",
  code_too_soon: "codeTooSoon",
  codes_off: "codesOff",
  locked: "locked",
  own_key: "ownKeyBad",
  own_limit: "ownLimit",
  own_model: "ownModelBad",
  own_refused: "ownRefused",
  own_offline: "ownOffline",
  own_failed: "ownFailed",
  set_lost: "setLost",
  no_words: "ownEmpty",
  trial_over: "trialOver",
  profile_needed: "needProfile",
};
export const codeKey = (code: string): Key => PROBLEMS[code] ?? "loadFailed";
export const problemKey = (error: unknown): Key => (error instanceof ApiError ? codeKey(error.code) : "loadFailed");

/** Follows work on the server until it is done. */
export function useJob<T>(): { stage: Job<T>["stage"] | null; problem: Key | null; run: (start: () => Promise<string>) => Promise<T | null>; stop: () => void } {
  const [stage, setStage] = useState<Job<T>["stage"] | null>(null);
  const [problem, setProblem] = useState<Key | null>(null);
  const turn = useRef(0);
  const job = useRef<string | null>(null);
  const stop = useCallback(() => {
    turn.current++;
    if (job.current) void api.cancel(job.current).catch(() => {});
    job.current = null;
    setStage(null);
  }, []);
  useEffect(() => stop, [stop]);
  const run = useCallback(async (start: () => Promise<string>) => {
    const mine = ++turn.current;
    setProblem(null);
    setStage({ stage: "starting" });
    try {
      const id = await start();
      if (turn.current !== mine) {
        void api.cancel(id).catch(() => {});
        return null;
      }
      job.current = id;
      for (;;) {
        const now = await api.job<T>(id);
        if (turn.current !== mine) return null;
        if (now.done) {
          job.current = null;
          setStage(null);
          if (now.error || !now.result) throw new ApiError(now.error ?? "engine_failed");
          return now.result;
        }
        setStage(now.stage);
        await new Promise((next) => setTimeout(next, 500));
      }
    } catch (error) {
      if (turn.current === mine) {
        job.current = null;
        setStage(null);
        setProblem(problemKey(error));
      }
      return null;
    }
  }, []);
  return { stage, problem, run, stop };
}

export function Problem({ text }: { text: Key | null }) {
  const { t } = useText();
  return text ? <motion.p className="notice inline" role="alert" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>{t(text)}</motion.p> : null;
}
