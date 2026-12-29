import { useText } from "../i18n";
import type { TaskData } from "../types";

const W = 640;
const H = 340;
const LEFT = 52;
const RIGHT = 128;
const TOP = 14;
const BOTTOM = 34;

/** A round step that gives four to six lines. */
export function steps(most: number): number[] {
  const rough = most / 5;
  const ten = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * ten).find((s) => s >= rough)!;
  return Array.from({ length: Math.ceil(most / step) + 1 }, (_, i) => +(i * step).toPrecision(6));
}

/** Labels at the ends of the lines, moved apart where they would overlap. */
export function apart(wanted: number[], gap: number, most: number): number[] {
  const order = wanted.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  order.forEach((o, k) => k && (o.y = Math.max(o.y, order[k - 1]!.y + gap)));
  for (let k = order.length - 1, limit = most; k >= 0; k--, limit = order[k + 1]!.y - gap) order[k]!.y = Math.min(order[k]!.y, limit);
  const out: number[] = [];
  order.forEach((o) => (out[o.i] = o.y));
  return out;
}

function Table({ data }: { data: TaskData }) {
  return (
    <table className="figures">
      <thead><tr><th scope="col">{data.unit}</th>{data.columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
      <tbody>{data.names.map((name, i) => <tr key={name}><th scope="row">{name}</th>{data.rows[i]!.map((v, k) => <td key={k}>{v}</td>)}</tr>)}</tbody>
    </table>
  );
}

/** The graph, chart or table of a report task, drawn from its figures. */
export function TaskChart({ data }: { data: TaskData }) {
  const { t } = useText();
  if (data.form === "table") return <figure className="task-chart"><Table data={data} /></figure>;
  const ticks = steps(Math.max(...data.rows.flat()));
  const top = ticks.at(-1)!;
  const y = (v: number) => TOP + (H - TOP - BOTTOM) * (1 - v / top);
  const wide = W - LEFT - (data.form === "line" ? RIGHT : 10);
  const band = wide / data.columns.length;
  const x = (i: number) => (data.form === "line" ? LEFT + (wide * i) / (data.columns.length - 1) : LEFT + band * (i + 0.5));
  const bar = Math.min(34, (band * 0.72) / data.names.length);
  const ends = apart(data.rows.map((row) => y(row.at(-1)!)), 17, H - BOTTOM);
  return (
    <figure className="task-chart">
      <ul className="legend">{data.names.map((name, i) => <li key={name}><i style={{ background: `var(--series-${i + 1})` }} />{name}</li>)}</ul>
      <p className="unit">{data.unit}</p>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={data.about}>
        {ticks.map((v) => (
          <g key={v}>
            <path d={`M${LEFT} ${y(v)}H${LEFT + wide}`} className={v ? "grid" : "base"} />
            <text x={LEFT - 8} y={y(v) + 4} textAnchor="end">{v}</text>
          </g>
        ))}
        {data.columns.map((c, i) => <text key={c} x={x(i)} y={H - 10} textAnchor="middle">{c}</text>)}
        {data.form === "line"
          ? data.rows.map((row, k) => (
              <g key={k} style={{ color: `var(--series-${k + 1})` }}>
                <path d={`M${row.map((v, i) => `${x(i)} ${y(v)}`).join("L")}`} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
                {row.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r="4.5" fill="currentColor" className="dot" />)}
                <text x={LEFT + wide + 12} y={ends[k]! + 4} className="name">{data.names[k]}</text>
              </g>
            ))
          : data.rows.map((row, k) =>
              row.map((v, i) => {
                const left = x(i) - (bar * data.names.length) / 2 + bar * k + 1;
                const width = bar - 2;
                const high = Math.max(0, y(0) - y(v));
                const r = Math.min(4, width / 2, high);
                return <path key={`${k}-${i}`} d={`M${left} ${y(0)}v${-(high - r)}q0 ${-r} ${r} ${-r}h${width - 2 * r}q${r} 0 ${r} ${r}v${high - r}z`} fill={`var(--series-${k + 1})`} />;
              }),
            )}
      </svg>
      <details><summary>{t("asTable")}</summary><Table data={data} /></details>
    </figure>
  );
}
