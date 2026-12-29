import { memo } from "react";
import type { Part, Task } from "../types";
import { useText } from "../i18n";
import { TaskChart } from "./TaskChart";
import { Words } from "./Words";

const named = (title?: string) => (title && /[a-z]/i.test(title) ? title : null);

export const Passage = memo(function Passage({ part, proof }: { part: Pick<Part, "n" | "title" | "lead" | "paras">; proof?: string }) {
  const title = named(part.title);
  return (
    <article className="passage" lang="en">
      {title && <h2><Words b={`p${part.n}.title`} text={title} /></h2>}
      {part.lead && <p className="lead"><Words b={`p${part.n}.lead`} text={part.lead} /></p>}
      {part.paras?.map((p, i) => {
        const at = proof ? p.text.indexOf(proof) : -1;
        return (
          <p key={i} className={p.letter ? "lettered" : ""}>
            {p.letter && <b>{p.letter}</b>}
            {at >= 0 ? <>{p.text.slice(0, at)}<mark className="proof">{proof}</mark>{p.text.slice(at + proof!.length)}</> : <Words b={`p${part.n}.${i}`} text={p.text} />}
          </p>
        );
      })}
    </article>
  );
});

export const TaskText = memo(function TaskText({ task, n, count, src }: { task: Task; n: number; count: number; src?: string }) {
  const { t } = useText();
  return (
    <article className="passage" lang="en">
      <p className="ask">{count > 1 ? `You should spend about ${task.minutes} minutes on this task. ` : ""}Write at least {task.words} words.</p>
      {task.text.map((line, i) => <p key={i} className={i === 0 ? "strong" : ""}><Words b={`t${n}.${i}`} text={line} /></p>)}
      {task.pictures.map((name) => <img key={name} className="exam-picture" src={`${src ?? ""}${name}`} alt={t("taskPicture")} />)}
      {task.chart && <TaskChart data={task.chart} />}
    </article>
  );
});
