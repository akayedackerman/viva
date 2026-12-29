import { motion } from "motion/react";
import { type FormEvent, useRef, useState } from "react";
import { Avatar } from "../components/Avatar";
import { Buddy } from "../components/Buddy";
import { spring } from "../components/Fun";
import { Icon } from "../components/Icon";
import { Choice, PageHead, Problem, problemKey, Switch } from "../components/Pieces";
import { type Key, useText } from "../i18n";
import { api } from "../lib/api";
import { useApp } from "../lib/app";
import { effect } from "../lib/effects";
import { go } from "../lib/route";
import type { Prefs } from "../types";
import { PasswordField, Recovery } from "./Auth";

export function Profile() {
  const { t, pick } = useText();
  const { me, progress, refresh, tell } = useApp();
  const [problem, setProblem] = useState<Key | null>(null);
  if (!me || !progress) return null;
  const { prefs, level } = progress;
  async function set(change: Partial<Prefs>) {
    effect("tap");
    setProblem(null);
    try {
      await api.prefs(change);
      await refresh();
    } catch (error) {
      setProblem(problemKey(error));
    }
  }
  const title = progress.ranks.find((r) => r.level === prefs.title);
  const icons = [...progress.free_icons.map((name) => ({ name, level: 1, from: null })), ...progress.ranks.map((r) => ({ name: r.icon, level: r.level, from: r }))];
  return (
    <>
      <PageHead title={t("navProfile")}>
        {me.profile && <button className="toggle" onClick={() => void api.signOut().then(refresh).then(() => { tell(t("signedOut")); go(); }, () => {})}>{t("signOut")}</button>}
      </PageHead>
      <Problem text={problem} />
      <section className="me">
        <Avatar name={prefs.avatar} rank={prefs.title} size={132} />
        <div>
          <h2>{me.profile?.username ?? t("guest")}</h2>
          <p>{title && pick(title.name)}{t("comma")}{t("levelN", { n: level })}</p>
          <p className="quiet small">{me.profile ? me.profile.email ?? me.profile.phone : t("guestNote")}</p>
          {!me.profile && <div className="row"><a className="cta" href="#/sign-up">{t("signUp")}</a><a className="link" href="#/sign-in">{t("signIn")}</a></div>}
        </div>
      </section>

      <section className="section">
        <h2>{t("yourPicture")}</h2>
        <ul className="pictures">
          {icons.map(({ name, level: need, from }) => {
            const open = level >= need;
            const label = from ? pick(from.name) : t(`icon_${name}` as Key);
            return (
              <li key={name}>
                <motion.button disabled={!open} aria-pressed={prefs.avatar === name} aria-label={open ? label : `${label}, ${t("opensAt", { n: need })}`} title={open ? label : t("opensAt", { n: need })} onClick={() => void set({ avatar: name })} whileHover={open ? { scale: 1.12, rotate: -5 } : {}} whileTap={{ scale: 0.9 }} transition={spring}>
                  <Avatar name={name} size={68} />
                  {!open && <span className="lock"><Icon name="lock" size={14} /> {need}</span>}
                </motion.button>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="two-up section">
        <section>
          <h2>{t("yourTitle")}</h2>
          <p className="quiet small">{t("titleNote")}</p>
          <div className="chips">
            {progress.ranks.map((r) => <button key={r.level} className="toggle" disabled={!r.open} aria-pressed={prefs.title === r.level} onClick={() => void set({ title: r.level })}>{!r.open && <Icon name="lock" size={14} />} {pick(r.name)}</button>)}
          </div>
        </section>
        <section>
          <h2>{t("buddyColour")}</h2>
          <div className="row"><Buddy mood="hello" size={92} />
            <div className="chips">
              {Object.entries(progress.buddies).map(([name, need]) => <button key={name} className="toggle" disabled={level < need} aria-pressed={prefs.buddy === name} onClick={() => void set({ buddy: name })}><i className={`colour buddy-${name}`} /> {t(name === "coral" ? "buddy_coral" : (`buddy_${name}` as Key))}{level < need && ` (${need})`}</button>)}
            </div>
          </div>
        </section>
      </div>

      <section className="section setup">
        <h2>{t("yourTargets")}</h2>
        <Choice legend={t("dailyMinutes")} options={[10, 20, 30, 45, 60, 90].map((n) => ({ value: n, label: t("minutes", { n }) }))} value={prefs.daily_minutes} change={(daily_minutes) => void set({ daily_minutes })} />
        <Choice legend={t("targetBand")} options={[0, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9].map((n) => ({ value: n, label: n ? n.toFixed(1) : t("none") }))} value={prefs.target_band ?? 0} change={(n) => void set({ target_band: n || null })} />
        <label className="field short"><b>{t("examDate")}</b><input type="date" min={progress.today} value={prefs.exam_date ?? ""} onChange={(e) => void set({ exam_date: e.target.value || null })} /></label>
        <Switch label={t("reminders")} note={t("remindersNote")} on={prefs.reminders} change={(reminders) => void set({ reminders })} />
        {prefs.reminders && <Choice legend={t("remindEvery")} options={[10, 20, 30, 45, 60].map((n) => ({ value: n, label: t("minutes", { n }) }))} value={prefs.remind_minutes} change={(remind_minutes) => void set({ remind_minutes })} />}
      </section>

      <section className="section own-link">
        <Icon name="chip" size={30} />
        <div><h2>{t("ownAi")}</h2><p className="quiet">{t("ownAiMore")}</p></div>
        <a className="toggle" href="#/own-ai">{t("ownAiOpen")}</a>
      </section>

      {me.profile && <Account />}
    </>
  );
}

function Account() {
  const { t } = useText();
  const { refresh, tell } = useApp();
  const [open, setOpen] = useState<"password" | "recovery" | "delete" | null>(null);
  const [old, setOld] = useState("");
  const [next, setNext] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [problem, setProblem] = useState<Key | null>(null);
  const show = (what: typeof open) => {
    setOpen(open === what ? null : what);
    setOld("");
    setNext("");
    setProblem(null);
  };
  const busy = useRef(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy.current) return; // a second press would send the old password again
    busy.current = true;
    setProblem(null);
    try {
      if (open === "password") {
        await api.changePassword(old, next);
        tell(t("passwordChanged"));
        show(null);
      } else if (open === "recovery") {
        setCode(await api.recovery(old));
        show(null);
      } else {
        await api.deleteProfile(old);
        await refresh();
        tell(t("removed"));
        go();
      }
    } catch (error) {
      setProblem(problemKey(error));
    }
    busy.current = false;
  }
  if (code) return <Recovery code={code} done={() => setCode(null)} />;
  return (
    <section className="section stack">
      <h2>{t("account")}</h2>
      <div className="row">
        <button className="toggle" aria-expanded={open === "password"} onClick={() => show("password")}>{t("changePassword")}</button>
        <button className="toggle" aria-expanded={open === "recovery"} onClick={() => show("recovery")}>{t("newRecovery")}</button>
        <a className="toggle" href="/api/me/data" download="viva-my-data.json">{t("takeData")}</a>
        <button className="toggle fix" aria-expanded={open === "delete"} onClick={() => show("delete")}>{t("deleteProfile")}</button>
      </div>
      {open && (
        <motion.form className="auth-card stack" onSubmit={(e) => void submit(e)} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
          {open === "delete" && <p role="alert">{t("deleteProfileNote")}</p>}
          <PasswordField label={t(open === "password" ? "oldPassword" : "password")} value={old} change={setOld} />
          {open === "password" && <PasswordField label={t("newPassword")} value={next} change={setNext} fresh />}
          <Problem text={problem} />
          <div className="row"><button className={open === "delete" ? "toggle fix" : "cta"}>{t(open === "password" ? "setPassword" : open === "recovery" ? "makeCode" : "deleteForGood")}</button><button type="button" className="toggle" onClick={() => show(null)}>{t("cancel")}</button></div>
        </motion.form>
      )}
    </section>
  );
}
