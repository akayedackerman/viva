import { motion } from "motion/react";
import { type FormEvent, type InputHTMLAttributes, useEffect, useState } from "react";
import { Buddy, type Mood } from "../components/Buddy";
import { soft, spring } from "../components/Fun";
import { Icon } from "../components/Icon";
import { Problem, problemKey } from "../components/Pieces";
import { type Key, useText } from "../i18n";
import { api } from "../lib/api";
import { useApp } from "../lib/app";
import { effect } from "../lib/effects";
import { go } from "../lib/route";

export type AuthPage = "sign-in" | "sign-up" | "reset";

/** How the card behaves inside the sign-up window. */
interface Inside {
  title: string;
  note: string;
  take?: string;
  show: (page: AuthPage) => void;
  /** The recovery code is on the screen: the window must stay open. */
  hold: () => void;
  done: () => void;
}

/** 0 to 3. Length counts most, because it helps most. */
export function strength(password: string): 0 | 1 | 2 | 3 {
  if (password.length < 8) return 0;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^\w]/].filter((k) => k.test(password)).length;
  if (new Set(password).size < 5) return 1;
  return password.length >= 14 || (password.length >= 11 && kinds >= 3) ? 3 : password.length >= 10 || kinds >= 3 ? 2 : 1;
}

export function Field({ label, note, ...input }: { label: string; note?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return <label className="field"><b>{label}</b>{note && <small className="quiet">{note}</small>}<input required {...input} /></label>;
}

export function PasswordField({ label, value, change, fresh, hide }: { label: string; value: string; change: (v: string) => void; fresh?: boolean; hide?: (hidden: boolean) => void }) {
  const { t } = useText();
  const [seen, setSeen] = useState(false);
  const level = strength(value);
  return (
    <div className="field">
      <label><b>{label}</b>
        <input required type={seen ? "text" : "password"} value={value} minLength={fresh ? 8 : 1} maxLength={200} autoComplete={fresh ? "new-password" : "current-password"} onFocus={() => hide?.(true)} onBlur={() => hide?.(false)} onChange={(e) => change(e.target.value)} />
      </label>
      <button type="button" className="link small" aria-pressed={seen} onClick={() => setSeen(!seen)}>{t(seen ? "hidePassword" : "showPassword")}</button>
      {fresh && value && <p className="strength small" role="status"><span aria-hidden="true">{[1, 2, 3].map((n) => <i key={n} className={level >= n ? `on level-${level}` : ""} />)}</span>{t(`strength_${level}` as Key)}</p>}
    </div>
  );
}

/** Shown once, straight after sign-up or a reset. */
export function Recovery({ code, done }: { code: string; done: () => void }) {
  const { t } = useText();
  const { tell } = useApp();
  const [sure, setSure] = useState(false);
  return (
    <motion.section className="auth-card stack" initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={soft}>
      <h1>{t("recoveryTitle")}</h1>
      <p>{t("recoveryNote")}</p>
      <p className="code" lang="en">{code}</p>
      <button className="toggle" onClick={() => void navigator.clipboard.writeText(code).then(() => tell(t("copied")), () => {})}>{t("copy")}</button>
      <label className="row"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} /> {t("recoverySaved")}</label>
      <button className="cta" disabled={!sure} onClick={done}>{t("goOn")}</button>
    </motion.section>
  );
}

export function Auth({ page, inside }: { page: AuthPage; inside?: Inside }) {
  const { t } = useText();
  const { me, refresh, tell, progress } = useApp();
  const [way, setWay] = useState<"email" | "phone">("email");
  const [who, setWho] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [keep, setKeep] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Key | null>(null);
  const [recovery, setRecovery] = useState<string | null>(null);
  const [mood, setMood] = useState<Mood>("hello");
  const [wait, setWait] = useState(0);
  const phones = me?.phone_codes ?? false;
  const hasWork = !!progress?.guest && (progress.minutes.all > 0 || progress.cards_due > 0 || Object.keys(me?.trials ?? {}).length > 0);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem(null);
    setMood("thinking");
    try {
      const byPhone = way === "phone";
      if (page === "sign-in") {
        await api.signIn({ ...(byPhone ? { who: phone, code } : { who, password }), take: inside?.take });
        effect("win");
        await refresh();
        tell(t("signedIn"));
        if (inside) return inside.done();
        go();
      } else {
        const made = page === "reset"
          ? await api.reset({ username: who, code, password })
          : await api.signUp({ username: who, password, keep_guest_work: keep, ...(byPhone ? { phone, code } : { email }) });
        effect("win");
        inside?.hold();
        setRecovery(made.recovery);
        void refresh();
      }
      setMood("happy");
    } catch (error) {
      setProblem(problemKey(error));
      setMood("sorry");
      effect("wrong");
    }
    setBusy(false);
  }
  const sendCode = () =>
    api.code(phone).then(() => {
      setWait(60);
      tell(t("codeSent"));
    }, (error) => setProblem(problemKey(error)));
  const hide = (hidden: boolean) => setMood(hidden ? "thinking" : "hello");

  const link = (to: AuthPage, text: Key) => (
    <a
      className="link"
      href={`#/${to}`}
      onClick={(e) => {
        if (!inside) return;
        e.preventDefault();
        setProblem(null);
        inside.show(to);
      }}
    >
      {t(text)}
    </a>
  );

  if (recovery) return <Recovery code={recovery} done={inside?.done ?? (() => go())} />;
  const off = page !== "reset" && way === "phone" && !phones;
  return (
    <div className="auth">
      <motion.section className="auth-card" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={soft}>
        <div className="hero-top">
          <div>
            <h1 tabIndex={-1}>{inside && page !== "reset" ? inside.title : t(page === "sign-in" ? "signInTitle" : page === "sign-up" ? "signUpTitle" : "resetTitle")}</h1>
            <p className="quiet">{inside && page !== "reset" ? inside.note : t(page === "sign-in" ? "signInNote" : page === "sign-up" ? "signUpNote" : "resetNote")}</p>
          </div>
          <Buddy mood={mood} size={104} />
        </div>
        {page !== "reset" && (
          <div className="pair ways" role="group" aria-label={t("howToSign")}>
            {(["email", "phone"] as const).map((w) => (
              <button key={w} type="button" aria-pressed={way === w} onClick={() => { setWay(w); setProblem(null); }}>
                {way === w && <motion.i layoutId="way" className="pill" transition={spring} />}{t(w === "email" ? "byEmail" : "byPhone")}
              </button>
            ))}
          </div>
        )}
        {off ? (
          <div className="stack soon-box"><span className="tag">{t("comingSoon")}</span><p>{t("phoneSoon")}</p><button className="toggle" onClick={() => setWay("email")}>{t("useEmail")}</button></div>
        ) : (
          <form className="stack" onSubmit={(e) => void submit(e)}>
            {(page !== "sign-in" || way === "email") && (
              <Field label={t(page === "sign-in" ? "userOrEmail" : "username")} note={page === "sign-up" ? t("usernameNote") : undefined} value={who} onChange={(e) => setWho(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={254} autoFocus />
            )}
            {page === "sign-up" && way === "email" && <Field label={t("email")} note={t("emailNote")} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={254} />}
            {page !== "reset" && way === "phone" && (
              <>
                <Field label={t("phone")} note={t("phoneNote")} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" maxLength={20} />
                <button type="button" className="toggle" disabled={!phone || wait > 0} onClick={() => void sendCode()}>{wait ? t("codeAgain", { n: wait }) : t("sendCode")}</button>
                <Field label={t("code")} value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
              </>
            )}
            {page === "reset" && <Field label={t("recoveryCode")} value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX" autoComplete="off" spellCheck={false} maxLength={30} />}
            {(page !== "sign-in" || way === "email") && <PasswordField label={t(page === "reset" ? "newPassword" : "password")} value={password} change={setPassword} fresh={page !== "sign-in"} hide={hide} />}
            {page === "sign-up" && hasWork && <label className="row"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> {t("keepGuestWork")}</label>}
            <Problem text={problem} />
            <button className="cta" disabled={busy}>{busy ? t("oneMoment") : t(page === "sign-in" ? "signIn" : page === "sign-up" ? "signUp" : "setPassword")}</button>
          </form>
        )}
        <p className="auth-foot">
          {page === "sign-in" ? <>{link("sign-up", "noProfileYet")}{link("reset", "forgot")}</> : link("sign-in", "haveProfile")}
        </p>
        <p className="quiet small"><Icon name="shield" size={14} /> {t("onThisComputer")}</p>
      </motion.section>
    </div>
  );
}
