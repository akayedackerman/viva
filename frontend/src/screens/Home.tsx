import { motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { Buddy } from "../components/Buddy";
import { Bouncy, group, item, spring } from "../components/Fun";
import { Icon } from "../components/Icon";
import { Meter } from "../components/Pieces";
import { HeroLine } from "../components/VoiceLine";
import { type Key, useText } from "../i18n";
import { api } from "../lib/api";
import { useApp } from "../lib/app";
import { daysBetween, suggest } from "../lib/suggest";
import { SKILLS, type Summary, type Waiting } from "../types";

/** Morning until 11, afternoon until 17, then evening. */
export const greeting = (hour: number): Key => (hour >= 5 && hour < 11 ? "goodMorning" : hour >= 11 && hour < 17 ? "goodAfternoon" : "goodEvening");

/** One line that fits what this learner last did. */
export function welcome(s: Summary): { text: Key; values?: Record<string, number> } {
  const last = s.minutes.days.filter((d) => Object.keys(d).length > 1).at(-1);
  if (!last) return { text: "welcomeNew" };
  const away = daysBetween(last.day, s.today);
  if (away >= 7) return { text: "welcomeLong", values: { n: away } };
  if (away >= 2) return { text: "welcomeBack" };
  if (s.minutes.today >= s.prefs.daily_minutes) return { text: "welcomeDone" };
  if (s.minutes.today > 0) return { text: "welcomeMore", values: { n: s.prefs.daily_minutes - s.minutes.today } };
  return { text: "welcomeDay" };
}

export function Home() {
  const { t, pick } = useText();
  const { me, progress } = useApp();
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  useEffect(() => {
    api.waiting().then(setWaiting, () => {});
  }, []);
  const ideas = useMemo(() => (progress ? suggest(progress, waiting) : []), [progress, waiting]);
  if (!progress || !me) return <div className="hero" aria-busy="true"><HeroLine /></div>;
  const hello = welcome(progress);
  const name = me.profile?.username;
  const today = progress.goals.filter((g) => g.span === "day");
  return (
    <motion.div variants={group} initial="hidden" animate="shown">
      <section className="hero">
        <div className="hero-top">
          <div>
            <h1 className="wordmark"><Bouncy text="Viva 开口" /></h1>
            <motion.p className="greeting" variants={item}>{name ? t("withName", { hello: t(greeting(new Date().getHours())), name }) : t(greeting(new Date().getHours()))}</motion.p>
            <motion.p className="lead" variants={item}>{t(hello.text, hello.values)}</motion.p>
          </div>
          <motion.div variants={item}><Buddy mood="hello" size={168} /></motion.div>
        </div>
        <HeroLine />
      </section>

      <div className="home-grid">
        <motion.section variants={item}>
          <h2>{t("upNext")}</h2>
          <ul className="ideas">
            {ideas.map((idea, i) => (
              <li key={idea.id}>
                <motion.a className={i === 0 ? "idea first" : "idea"} href={`#/${idea.to.join("/")}`} whileHover={{ x: 8 }} whileTap={{ scale: 0.98 }} transition={spring}>
                  <Icon name={idea.skill ?? (idea.id === "streak" ? "flame" : idea.id === "cards" ? "notebook" : idea.id === "exam" ? "mock" : idea.id === "meet" ? "hello" : "target")} size={i === 0 ? 34 : 24} />
                  <span>
                    <b>{t(idea.text, { ...idea.values, skill: idea.skill ? t(idea.skill) : "" })}</b>
                    <span className="quiet">{t(idea.note, { ...idea.values, skill: idea.skill ? t(idea.skill) : "" })}</span>
                  </span>
                  <Icon name="next" />
                </motion.a>
              </li>
            ))}
          </ul>
        </motion.section>

        <motion.section variants={item} className="today">
          <h2>{t("today")}</h2>
          <p className="today-minutes"><b className="num">{progress.minutes.today}</b> {t("ofMinutes", { n: progress.prefs.daily_minutes })}</p>
          <Meter share={progress.minutes.today / progress.prefs.daily_minutes} />
          {progress.guest ? (
            <div className="join stack">
              <p>{t("guestNote")}</p>
              <div className="row"><a className="cta" href="#/sign-up">{t("signUp")}</a><a className="link" href="#/sign-in">{t("signIn")}</a></div>
            </div>
          ) : (
            <ul className="goals">
              {today.map((g) => (
                <li key={g.ref} className={g.done ? "done" : ""}>
                  <span className="tick">{g.done && <Icon name="check" size={16} />}</span>
                  <span>{pick(g.what)}</span>
                  <span className="quiet small">{g.done ? t("goalDone") : `${g.have}/${g.need}`} +{g.xp}</span>
                </li>
              ))}
            </ul>
          )}
        </motion.section>
      </div>

      <motion.section variants={item} className="section">
        <h2>{t("allSections")}</h2>
        <ul className="doors">
          <li className="wide">
            <motion.a href="#/mock" whileHover={{ y: -6 }} whileTap={{ scale: 0.97 }} transition={spring}>
              <Icon name="mock" size={34} /><b>{t("navMock")}</b><span className="quiet">{t("mockNote")}</span>
            </motion.a>
          </li>
          {SKILLS.map((s) => {
            const scores = progress.skills[s].scores;
            return (
              <li key={s}>
                <motion.a href={`#/${s}`} whileHover={{ y: -6 }} whileTap={{ scale: 0.97 }} transition={spring}>
                  <Icon name={s} size={30} /><b>{t(s)}</b>
                  <span className="quiet">{scores.length ? t("lastScore", { n: Math.round(scores.at(-1)!.quality * 100) }) : t("notTried")}</span>
                </motion.a>
              </li>
            );
          })}
          <li className="wide">
            <motion.a href="#/interviews" whileHover={{ y: -6 }} whileTap={{ scale: 0.97 }} transition={spring}>
              <Icon name="interviews" size={34} /><b>{t("navInterviews")}</b><span className="quiet">{t("interviewsShort")}</span>
            </motion.a>
          </li>
        </ul>
      </motion.section>
      <motion.p variants={item} className="quiet small section">{t("about")} <a className="link" href="#/sample">{t("sample")}</a></motion.p>
    </motion.div>
  );
}
