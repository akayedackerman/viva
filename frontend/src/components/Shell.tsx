import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useEffect, useState } from "react";
import { useText } from "../i18n";
import { useApp } from "../lib/app";
import { useRoute } from "../lib/route";
import type { Lang, Variety } from "../types";
import { Press, spring } from "./Fun";
import { Icon } from "./Icon";
import { Side } from "./Side";

export interface Settings {
  lang: Lang;
  variety: Variety;
  theme: "light" | "dark";
  sounds: boolean;
}

/** The frame around every page: sections on the left, the learner's day and the settings on top. */
export function Shell({ children, notices }: { children: ReactNode; notices: ReactNode }) {
  const { t } = useText();
  const { settings, change, progress } = useApp();
  const [page = ""] = useRoute();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [page]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [open]);
  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>{t("skip")}</a>
      <aside className="side"><Side page={page} place="menu" /></aside>
      <AnimatePresence>
        {open && (
          <motion.div className="drawer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)}>
            <motion.aside className="side" role="dialog" aria-modal="true" aria-label={t("sections")} initial={{ x: -320 }} animate={{ x: 0 }} exit={{ x: -320 }} transition={spring} onClick={(e) => e.stopPropagation()}><Side page={page} place="drawer" /></motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="body">
        <header className="top">
          <button className="icon-button burger" aria-label={t("menu")} aria-expanded={open} onClick={() => setOpen(true)}><Icon name="menu" /></button>
          {progress && !progress.guest && (
            <div className="day">
              <a href="#/progress" className={progress.streak.today ? "lit" : ""} title={t(progress.streak.today ? "streakSafe" : "streakOpen")}>
                <Icon name="flame" /> <b>{progress.streak.days}</b><span className="sr">{t("streakDays", { n: progress.streak.days })}</span>
              </a>
              <a href="#/progress" title={t("todayXp")}><Icon name="sparkle" /> <b>{progress.today_xp}</b> XP</a>
            </div>
          )}
          <div className="pair" role="group" aria-label={t("english")}>
            {(["us", "uk"] as const).map((v) => (
              <button key={v} aria-pressed={settings.variety === v} onClick={() => change({ variety: v })}>
                {settings.variety === v && <motion.i layoutId="variety" className="pill" transition={spring} />}
                {t(v)}
              </button>
            ))}
          </div>
          <Press className="toggle" lang={settings.lang === "en" ? "zh-CN" : "en"} aria-label={t("switchLang")} onClick={() => change({ lang: settings.lang === "en" ? "zh" : "en" })}>
            {settings.lang === "en" ? "中文" : "English"}
          </Press>
          <Press className="icon-button" aria-pressed={settings.sounds} aria-label={t("sounds")} title={t(settings.sounds ? "soundsOn" : "soundsOff")} onClick={() => change({ sounds: !settings.sounds })}>
            <Icon name={settings.sounds ? "sound" : "mute"} />
          </Press>
          <Press className="icon-button" aria-label={t(settings.theme === "dark" ? "toLight" : "toDark")} title={t(settings.theme === "dark" ? "toLight" : "toDark")} onClick={() => change({ theme: settings.theme === "dark" ? "light" : "dark" })}>
            <Icon name={settings.theme === "dark" ? "sun" : "moon"} />
          </Press>
        </header>
        {notices}
        {children}
      </div>
    </div>
  );
}
