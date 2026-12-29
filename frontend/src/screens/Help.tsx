import { motion } from "motion/react";
import { group, item } from "../components/Fun";
import { Icon, type IconName } from "../components/Icon";
import { PageHead } from "../components/Pieces";
import { type Key, useText } from "../i18n";

const TOPICS: [id: string, icon: IconName, questions: number][] = [
  ["Start", "hello", 5],
  ["Scores", "results", 5],
  ["Levels", "medal", 4],
  ["Private", "shield", 4],
  ["Soon", "clock", 3],
];

/** How the scores, the levels and the privacy work, in plain words. */
export function Help() {
  const { t } = useText();
  return (
    <motion.div variants={group} initial="hidden" animate="shown">
      <PageHead title={t("navHelp")} note={t("helpNote")} />
      <div className="help">
        {TOPICS.map(([id, icon, count]) => (
          <motion.section key={id} variants={item} className="stack">
            <h2><Icon name={icon} /> {t(`help${id}` as Key)}</h2>
            {Array.from({ length: count }, (_, i) => (
              <details key={i}>
                <summary>{t(`help${id}Q${i + 1}` as Key)}</summary>
                <p>{t(`help${id}A${i + 1}` as Key)}</p>
              </details>
            ))}
          </motion.section>
        ))}
      </div>
      <p className="quiet small section">{t("about")}</p>
    </motion.div>
  );
}
