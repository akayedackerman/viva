import { useEffect, useRef, useState } from "react";
import { useText } from "../i18n";
import { effect } from "../lib/effects";
import { Icon } from "../components/Icon";

const WARN_AT = [600, 300, 60];

/** The countdown. It keeps its own time, so that a tick redraws nothing else. */
export function Clock({ left, running, done, quiet }: { left: () => number | null; running: boolean; done: () => void; quiet: boolean }) {
  const { t } = useText();
  const [now, setNow] = useState(left);
  const [hidden, setHidden] = useState(false);
  const end = useRef(done);
  end.current = done;
  const last = useRef(now);
  useEffect(() => {
    const look = () => {
      const seconds = left();
      setNow(seconds);
      if (seconds === null || !running) return;
      if (!quiet && last.current !== null && WARN_AT.some((w) => last.current! > w && seconds <= w)) effect("tick");
      last.current = seconds;
      if (seconds <= 0) end.current();
    };
    look();
    const timer = setInterval(look, 500);
    return () => clearInterval(timer);
  }, [left, running, quiet]);
  if (now === null) return <p className="exam-clock">{t("noLimit")}</p>;
  const seconds = Math.max(0, Math.ceil(now));
  const text = seconds > 300 ? t("minutesLeft", { n: Math.ceil(seconds / 60) }) : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <button className={`exam-clock ${seconds <= 300 ? "late" : ""}`} aria-pressed={hidden} title={t(hidden ? "showTime" : "hideTime")} onClick={() => setHidden(!hidden)}>
      <Icon name="clock" size={18} />
      <span role="timer">{hidden && seconds > 60 ? t("timeHidden") : text}</span>
    </button>
  );
}
