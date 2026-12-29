import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useText } from "../i18n";
import { effect } from "../lib/effects";
import type { Why } from "../lib/trial";
import { Auth, type AuthPage } from "../screens/Auth";
import { soft } from "./Fun";
import { Icon } from "./Icon";

/** The sign-up window. It opens over the page, so whoever signs up goes on right where they stopped.
    take: the paper this visitor was trying. */
export function Gate({ why, take, close }: { why: Why; take?: string; close: () => void }) {
  const { t } = useText();
  const [page, setPage] = useState<AuthPage>("sign-up");
  const [locked, setLocked] = useState(false); // while the recovery code is shown, which happens only once
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = box.current!;
    dialog.showModal();
    dialog.querySelector("input")?.focus();
    effect("pluck");
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={box}
      className="gate"
      aria-label={t(why === "trial_over" ? "trialOver" : "needProfile")}
      onCancel={(e) => {
        e.preventDefault();
        if (!locked) close();
      }}
      onClose={() => (locked ? box.current?.showModal() : close())} // a browser may close it on a second Escape
    >
      <motion.div className="gate-in" initial={{ y: 60, scale: 0.88, rotate: -2 }} animate={{ y: 0, scale: 1, rotate: 0 }} transition={soft}>
        <Auth
          page={page}
          inside={{
            title: t(why === "trial_over" ? "trialOver" : "needProfile"),
            note: t(why === "trial_over" ? "trialOverNote" : "needProfileNote"),
            take,
            show: setPage,
            hold: () => setLocked(true),
            done: () => close(),
          }}
        />
        {!locked && (
          <>
            <button className="link gate-stay" onClick={close}>{t("keepLooking")}</button>
            <button className="icon-button gate-close" aria-label={t("close")} onClick={close}><Icon name="close" size={18} /></button>
          </>
        )}
      </motion.div>
    </dialog>
  );
}
