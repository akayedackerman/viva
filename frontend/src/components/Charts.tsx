import { useState } from "react";
import { useText } from "../i18n";
import { type Score, SKILLS, type Summary } from "../types";

/** Scores of one skill in order, from 0 to 100%. One line, so its title names it. */
export function ScoreLine({ scores, label }: { scores: Score[]; label: string }) {
  const { t, lang } = useText();
  const [at, setAt] = useState<number | null>(null);
  const shown = scores.slice(-20);
  const W = 320;
  const H = 130;
  const x = (i: number) => (shown.length === 1 ? W / 2 : 12 + ((W - 24) * i) / (shown.length - 1));
  const y = (q: number) => 10 + (H - 20) * (1 - q);
  const date = (s: Score) => new Date(s.at).toLocaleDateString(lang === "zh" ? "zh-CN" : "en-GB", { day: "numeric", month: "short" });
  const now = at === null ? null : shown[at];
  const move = (e: { clientX: number; currentTarget: Element }) => {
    const box = e.currentTarget.getBoundingClientRect();
    const place = ((e.clientX - box.left) / box.width) * W;
    setAt(shown.reduce((best, _, i) => (Math.abs(x(i) - place) < Math.abs(x(best) - place) ? i : best), 0));
  };
  return (
    <div className="score-line">
      <p className="tip" aria-hidden="true">{now ? `${date(now)}${t("colon")}${Math.round(now.quality * 100)}%` : `${t("latest")} ${Math.round(shown.at(-1)!.quality * 100)}%`}</p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${label}: ${shown.map((s) => `${date(s)} ${Math.round(s.quality * 100)}%`).join(", ")}`}
        onPointerMove={move}
        onPointerLeave={() => setAt(null)}
      >
        {[0, 0.5, 1].map((q) => <path key={q} d={`M0 ${y(q)}H${W}`} className={q ? "grid" : "base"} />)}
        <path className="line" d={`M${shown.map((s, i) => `${x(i)} ${y(s.quality)}`).join("L")}`} />
        {at !== null && <path d={`M${x(at)} 0V${H}`} className="grid" />}
        {shown.map((s, i) => (i === at || i === shown.length - 1) && <circle key={i} cx={x(i)} cy={y(s.quality)} r="5" />)}
      </svg>
      <p className="axis"><span>{date(shown[0]!)}</span><span>{shown.length > 1 ? date(shown.at(-1)!) : ""}</span></p>
    </div>
  );
}

export const total = (d: Summary["minutes"]["days"][number]) => SKILLS.reduce((n, s) => n + (d[s] ?? 0), 0);
/** 0 for nothing, then four shades by how much of the daily target was done. */
export const shade = (minutes: number, target: number) => (minutes < 1 ? 0 : minutes < target / 2 ? 1 : minutes < target ? 2 : minutes < target * 2 ? 3 : 4);

/** Twelve weeks of practice, one square for each day. */
export function Weeks({ days, target }: { days: Summary["minutes"]["days"]; target: number }) {
  const { t, lang } = useText();
  const [at, setAt] = useState<number | null>(null);
  const first = (new Date(`${days[0]!.day}T12:00`).getDay() + 6) % 7;
  const day = (d: string) => new Date(`${d}T12:00`).toLocaleDateString(lang === "zh" ? "zh-CN" : "en-GB", { weekday: "short", day: "numeric", month: "short" });
  const now = at === null ? null : days[at]!;
  const active = days.filter((d) => total(d) >= 1).length;
  return (
    <figure className="weeks">
      <figcaption>{now ? `${day(now.day)}${t("colon")}${t("minutes", { n: Math.round(total(now)) })}` : t("activeDays", { n: active, total: days.length })}</figcaption>
      <div className="squares" onPointerLeave={() => setAt(null)} role="img" aria-label={t("activeDays", { n: active, total: days.length })}>
        {Array.from({ length: first }, (_, i) => <span key={`x${i}`} />)}
        {days.map((d, i) => <i key={d.day} className={`shade-${shade(total(d), target)}`} onPointerEnter={() => setAt(i)} />)}
      </div>
      <p className="axis small quiet"><span>{day(days[0]!.day)}</span><span className="key">{t("less")} {[0, 1, 2, 3, 4].map((n) => <i key={n} className={`shade-${n}`} />)} {t("more")}</span><span>{t("today")}</span></p>
    </figure>
  );
}
