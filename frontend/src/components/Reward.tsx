import { motion } from "motion/react";
import { useEffect } from "react";
import { type Key, useText } from "../i18n";
import { useApp } from "../lib/app";
import { effect } from "../lib/effects";
import type { Reward as Earned } from "../types";
import { Avatar } from "./Avatar";
import { Burst, CountUp, soft } from "./Fun";
import { Icon } from "./Icon";

const WHY: Record<NonNullable<Earned["why"]>, Key> = {
  guest: "xpGuest",
  blank: "xpBlank",
  rushed: "xpRushed",
  low_score: "xpLow",
  repeat: "xpRepeat",
  daily_limit: "xpLimit",
};

/** What a finished piece of work earned, or in plain words why it earned nothing. */
export function Reward({ reward }: { reward: Earned }) {
  const { t, pick } = useText();
  const { progress } = useApp();
  useEffect(() => {
    if (reward.level_up) effect("level");
  }, [reward]);
  const rank = progress?.ranks.find((r) => r.level === reward.level);
  return (
    <motion.section className={`reward ${reward.level_up ? "up" : ""}`} aria-label={t("earned")} initial={{ opacity: 0, y: 24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ ...soft, delay: 0.3 }}>
      {reward.level_up && (
        <div className="level-up">
          <Burst />
          {progress && <Avatar name={rank ? rank.icon : progress.prefs.avatar} size={84} rank={progress.prefs.title} />}
          <div>
            <b>{t("levelUp", { n: reward.level ?? 1 })}</b>
            {rank && <p>{t("newRank", { rank: pick(rank.name) })}</p>}
          </div>
        </div>
      )}
      <p className="xp">
        <Icon name="sparkle" />
        {reward.xp > 0 ? <b>+<CountUp to={reward.xp} delay={0.4} /> XP</b> : <b>{t("noXp")}</b>}
        {reward.why && <span className="quiet">{t(WHY[reward.why])}</span>}
        {reward.why === "guest" && <a className="link" href="#/sign-up">{t("signUp")}</a>}
      </p>
      {reward.new.length > 0 && (
        <ul>
          {reward.new.map((n, i) => (
            <motion.li key={n.id} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ ...soft, delay: 0.5 + i * 0.12 }}>
              <Icon name={n.kind === "streak" ? "flame" : n.kind === "goal" ? "target" : "medal"} size={20} />
              {pick(n.name)} <span className="quiet">+{n.xp} XP</span>
            </motion.li>
          ))}
        </ul>
      )}
    </motion.section>
  );
}
