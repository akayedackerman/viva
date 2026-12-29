import { useState } from "react";
import { useText } from "../i18n";
import { socketUrl } from "../lib/api";
import type { Status } from "../types";

export const canStart = (s: Status | null) => s?.engines.recogniser === "ready" && s.engines.llm === "ready" && s.engines.speaker !== "loading";

/** Says what is missing and offers the one button that fixes it. */
export function Readiness({ status, failed, refresh }: { status: Status | null; failed: boolean; refresh: () => void }) {
  const { t } = useText();
  const [progress, setProgress] = useState<number | null>(null);
  const [stopped, setStopped] = useState(false);

  function setUp() {
    setStopped(false);
    setProgress(0);
    const ws = new WebSocket(socketUrl("/ws/setup"));
    let done = false;
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.type === "progress") setProgress(m.progress);
      else {
        done = m.type === "done";
        if (!done) setStopped(true);
        refresh();
      }
    };
    ws.onclose = () => {
      setProgress(null);
      if (!done) setStopped(true);
    };
  }

  if (failed) return <div className="notice" role="alert">{t("offline")}</div>;
  if (!status) return null;
  const { engines } = status;
  if (progress !== null)
    return <div className="notice plain" role="status">{progress > 0 ? t("getting", { n: Math.round(progress * 100) }) : t("loading")}</div>;
  if (engines.recogniser !== "ready" && engines.recogniser !== "loading") return <div className="notice" role="alert">{t("soundMissing")}</div>;
  if (engines.llm === "llm_missing") return <div className="notice" role="alert">{t("llmMissing")}</div>;
  if (engines.llm === "model_missing")
    return (
      <div className="notice" role="alert">
        <span>{t(stopped ? "getFailed" : "modelMissing")}</span>
        <button className="toggle" onClick={setUp}>{t("getModel")}</button>
      </div>
    );
  if (engines.llm !== "ready" && engines.llm !== "loading")
    return (
      <div className="notice" role="alert">
        <span>{t("llmStopped")}</span>
        <button className="toggle" onClick={setUp}>{t("tryAgain")}</button>
      </div>
    );
  if (Object.values(engines).includes("loading")) return <div className="notice plain" role="status">{t("loading")}</div>;
  if (engines.speaker !== "ready") return <div className="notice">{t("noVoice")}</div>;
  if (engines.pronouncer !== "ready") return <div className="notice">{t("noPron")}</div>;
  return null;
}
