import { motion } from "motion/react";
import { useState } from "react";
import { Avatar } from "../components/Avatar";
import { ScoreLine, Weeks } from "../components/Charts";
import { CountUp, group, item, spring } from "../components/Fun";
import { Icon, type IconName } from "../components/Icon";
import { Meter, PageHead } from "../components/Pieces";
import { type Key, useText } from "../i18n";
import { useApp } from "../lib/app";
import { SKILLS, type Summary } from "../types";

const TABS = [["overview", "tabOverview"], ["achievements", "tabAchievements"], ["ranks", "tabRanks"]] as const;

export function Progress({ tab }: { tab: string }) {
  const { t } = useText();
  const { progress } = useApp();
  if (!progress) return null;
  return (
    <>
      <PageHead title={t("navProgress")} />
      <nav className="tabs" aria-label={t("navProgress")}>
        {TABS.map(([id, name]) => (
          <a key={id} href={id === "overview" ? "#/progress" : `#/progress/${id}`} aria-current={tab === id ? "page" : undefined}>
            {t(name)}
            {tab === id && <motion.i layoutId="tab" className="underline" transition={spring} />}
          </a>
        ))}
      </nav>
      {!progress.whole && <p className="notice inline" role="alert">{t("notWhole")}</p>}
      {progress.guest && <p className="notice inline"><span>{t("guestProgress")}</span><a className="link" href="#/sign-up">{t("signUp")}</a></p>}
      <motion.div key={tab} variants={group} initial="hidden" animate="shown">
        {tab === "achievements" ? <Achievements s={progress} /> : tab === "ranks" ? <Ranks s={progress} /> : <Overview s={progress} />}
      </motion.div>
    </>
  );
}

function Overview({ s }: { s: Summary }) {
  const { t, pick } = useText();
  const span = s.level_to - s.level_from;
  const most = Math.max(1, ...SKILLS.map((k) => s.skills[k].minutes));
  return (
    <>
      <div className="stats">
        <motion.section variants={item} className="level-card">
          <Avatar name={s.prefs.avatar} rank={s.prefs.title} size={92} />
          <div>
            <h2>{t("levelN", { n: s.level })}</h2>
            <p>{pick(s.rank.name)}</p>
            <Meter share={span ? (s.xp - s.level_from) / span : 1} />
            <p className="quiet small">{s.level >= 100 ? t("topLevel") : s.held ? t("heldAt", { n: s.level + 1 }) : t("xpToGo", { n: (s.level_to - s.xp).toLocaleString(), level: s.level + 1 })}</p>
          </div>
        </motion.section>
        <motion.section variants={item}>
          <h2><Icon name="flame" /> {t("streak")}</h2>
          <p className="stat"><b className="num"><CountUp to={s.streak.days} /></b> {t("daysWord")}</p>
          <p className="quiet small">{t("bestStreak", { n: s.streak.best })}{t("comma")}<Icon name="shield" size={14} /> {t("shieldsN", { n: s.streak.shields })}</p>
          <p className="quiet small">{t(s.streak.today ? "streakSafe" : "streakOpen")}</p>
        </motion.section>
        <motion.section variants={item}>
          <h2><Icon name="clock" /> {t("timeSpent")}</h2>
          <p className="stat"><b className="num"><CountUp to={s.minutes.today} /></b> {t("minutesToday")}</p>
          <p className="quiet small">{t("minutesWeek", { n: s.minutes.week })}</p>
          <p className="quiet small">{t("hoursAll", { n: (s.minutes.all / 60).toFixed(1) })}</p>
        </motion.section>
      </div>

      {s.goals.length > 0 && (
        <motion.section variants={item} className="section goals-two">
          {(["day", "week"] as const).map((when) => (
            <div key={when}>
              <h2>{t(when === "day" ? "goalsToday" : "goalsWeek")}</h2>
              <ul className="goals">
                {s.goals.filter((g) => g.span === when).map((g) => (
                  <li key={g.ref} className={g.done ? "done" : ""}>
                    <span className="tick">{g.done && <Icon name="check" size={16} />}</span>
                    <span>{pick(g.what)}<Meter share={g.have / g.need} /></span>
                    <span className="quiet small">{g.done ? t("goalDone") : `${g.have}/${g.need}`} +{g.xp} XP</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </motion.section>
      )}

      {s.gate && s.level >= s.gate.level - 10 && (
        <motion.section variants={item} className="section">
          <h2>{t("gateTitle", { n: s.gate.level })}</h2>
          <p className="quiet lead">{t("gateNote", { n: s.gate.need, q: Math.round(s.gate.quality * 100) })}</p>
          <ul className="needs">{SKILLS.map((k) => <li key={k}><Icon name={k} size={20} /> {t(k)} <Meter share={s.gate!.done[k] / s.gate!.need} /> <b>{s.gate!.done[k]}/{s.gate!.need}</b></li>)}</ul>
        </motion.section>
      )}

      <motion.section variants={item} className="section">
        <h2>{t("resultsBySkill")}</h2>
        <p className="quiet">{t("resultsBySkillNote")}</p>
        <div className="multiples">
          {SKILLS.map((k) => (
            <div key={k}>
              <h3><Icon name={k} size={20} /> {t(k)}</h3>
              {s.skills[k].scores.length ? <ScoreLine scores={s.skills[k].scores} label={t(k)} /> : <p className="quiet small">{t("noScores")} <a className="link" href={`#/${k}`}>{t("startIt")}</a></p>}
            </div>
          ))}
        </div>
      </motion.section>

      <div className="two-up section">
        <motion.section variants={item}><h2>{t("lastWeeks")}</h2><Weeks days={s.minutes.days} target={s.prefs.daily_minutes} /></motion.section>
        <motion.section variants={item}>
          <h2>{t("timeBySkill")}</h2>
          <ul className="needs wide">{SKILLS.map((k) => <li key={k}><Icon name={k} size={20} /> {t(k)} <Meter share={s.skills[k].minutes / most} /> <b>{t("minutes", { n: s.skills[k].minutes })}</b></li>)}</ul>
        </motion.section>
      </div>
      <motion.p variants={item} className="quiet small section">{t("xpRules")}</motion.p>
    </>
  );
}

const GROUP_ICON: Record<string, IconName> = { start: "star", streak: "flame", time: "clock", listening: "listening", reading: "reading", writing: "writing", speaking: "speaking", mock: "mock", score: "target", notebook: "notebook" };

function Achievements({ s }: { s: Summary }) {
  const { t, pick } = useText();
  const [only, setOnly] = useState(false);
  const got = s.achievements.filter((a) => a.day).length;
  const shown = [...s.achievements].filter((a) => !only || !a.day).sort((a, b) => Number(!!b.day) - Number(!!a.day) || b.have / b.need - a.have / a.need);
  return (
    <>
      <div className="row between"><p className="lead">{t("gotOf", { n: got, total: s.achievements.length })}</p><button className="toggle" aria-pressed={only} onClick={() => setOnly(!only)}>{t("onlyOpen")}</button></div>
      <ul className="medals">
        {shown.map((a) => (
          <motion.li key={a.id} variants={item} className={a.day ? "got" : ""}>
            <span className="medal"><Icon name={GROUP_ICON[a.group] ?? "medal"} size={26} /></span>
            <div>
              <b>{pick(a.name)}</b>
              <p className="small">{pick(a.what)}</p>
              {a.day ? <p className="quiet small">{t("gotOn", { day: a.day })}</p> : <><Meter share={a.have / a.need} /><p className="quiet small">{a.have}/{a.need}</p></>}
            </div>
            <span className="small">+{a.xp} XP</span>
          </motion.li>
        ))}
      </ul>
    </>
  );
}

const PERKS: Record<string, Key> = { start: "perkStart", shield: "perkShield", quest: "perkQuest" };

function Ranks({ s }: { s: Summary }) {
  const { t, pick } = useText();
  return (
    <>
      <p className="quiet lead">{t("ranksNote")}</p>
      <ol className="ranks">
        {s.ranks.map((r) => (
          <motion.li key={r.level} variants={item} className={`${r.open ? "open" : "shut"} ${r.level === s.rank.level ? "now" : ""}`} aria-current={r.level === s.rank.level ? "true" : undefined}>
            <Avatar name={r.icon} rank={r.level} size={72} />
            <div>
              <b>{pick(r.name)}</b>
              <p className="small">{t("levelN", { n: r.level })}{t("comma")}{r.xp.toLocaleString()} XP</p>
              <p className="quiet small">{r.perk.startsWith("buddy_") ? t("perkBuddy", { colour: t(r.perk as Key) }) : t(PERKS[r.perk] ?? "perkStart")}</p>
            </div>
            {!r.open && <Icon name="lock" size={18} />}
          </motion.li>
        ))}
      </ol>
    </>
  );
}
