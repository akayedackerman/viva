import { motion } from "motion/react";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { Cta, soft } from "../components/Fun";
import { Icon } from "../components/Icon";
import { Choice, codeKey, PageHead, Problem, problemKey, Sure, Switch } from "../components/Pieces";
import { type Key, useText } from "../i18n";
import { api } from "../lib/api";
import { useApp } from "../lib/app";
import { effect } from "../lib/effects";
import type { OwnAiSetting, Service } from "../types";

/** A learner's own AI service: choose it, enter a key, test it, switch it on. */
export function OwnAi() {
  const { t } = useText();
  const { me, ask } = useApp();
  const [setting, setSetting] = useState<OwnAiSetting | null>(null);
  const [problem, setProblem] = useState<Key | null>(null);
  const member = !!me?.profile;
  const load = () => api.ownAi().then(setSetting, (error) => setProblem(problemKey(error)));
  useEffect(() => {
    if (member) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member]);
  return (
    <>
      <PageHead title={t("ownAi")} note={t("ownAiNote")} up={[["#/profile", t("navProfile")]]} />
      <dl className="own-facts">
        <div><dt><Icon name="shield" /> {t("ownSent")}</dt><dd>{t("ownSentNote")}</dd></div>
        <div><dt><Icon name="medal" /> {t("ownMarks")}</dt><dd>{t("ownMarksNote")}</dd></div>
        <div><dt><Icon name="results" /> {t("ownCost")}</dt><dd>{t("ownCostNote")}</dd></div>
      </dl>
      <Problem text={problem} />
      {me && !member && <Cta onClick={() => ask("profile_needed")}>{t("signUpOrIn")}</Cta>}
      {setting && <Form key={`${setting.now?.service}`} setting={setting} load={load} />}
    </>
  );
}

function Form({ setting, load }: { setting: OwnAiSetting; load: () => Promise<void> }) {
  const { t } = useText();
  const { tell } = useApp();
  const { services, now } = setting;
  const [service, setService] = useState<Service>(now?.service ?? "gemini");
  const [key, setKey] = useState("");
  const [model, setModel] = useState(now?.model ?? "");
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [worked, setWorked] = useState<{ seconds: number; meaning: string; zh: string } | null>(null);
  const [problem, setProblem] = useState<Key | null>(null);
  const turn = useRef(0);
  const list = useId();
  const kept = now?.service === service;
  const { name, site } = services.find((s) => s.id === service)!;
  const changed = () => {
    turn.current++; // an answer about an older setting means nothing any more
    setBusy(false);
    setWorked(null);
    setProblem(null);
  };
  useEffect(() => () => void turn.current++, []);

  async function test(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!key.trim() && !kept) return setProblem("keyNeeded");
    changed();
    const mine = turn.current;
    setBusy(true);
    try {
      const found = await api.ownModels(service, key.trim());
      if (mine !== turn.current) return;
      setModels(found.models);
      const use = model.trim() || found.best;
      setModel(use);
      const answer = await api.testOwn(service, key.trim(), use);
      if (mine !== turn.current) return;
      setWorked(answer);
      effect("right");
    } catch (error) {
      if (mine === turn.current) setProblem(problemKey(error));
    }
    if (mine === turn.current) setBusy(false);
  }
  const act = (work: Promise<void>, said: Key) =>
    work.then(load).then(() => tell(t(said)), (error) => setProblem(problemKey(error)));
  const save = () => act(api.keepOwn(service, key.trim(), model.trim(), true).then(() => setKey("")), "ownSaved");

  return (
    <>
      {now && (
        <motion.section className={now.on ? "own-now on" : "own-now"} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={soft}>
          <h2>{now.on ? t("ownOnNow", { name: services.find((s) => s.id === now.service)!.name }) : t("ownOffNow")}</h2>
          <p lang="en">{now.model}</p>
          {now.on && now.problem && <p role="status"><Icon name="flag" size={18} /> {t("ownProblem")} {t(codeKey(now.problem))}</p>}
          <Switch label={t("ownOn")} note={t("ownOnNote")} on={now.on} change={(on) => void act(api.keepOwn(now.service, "", now.model, on), on ? "ownSaved" : "ownOffNow")} />
          <Sure ask={t("removeKeySure")} yes={t("removeKey")} no={t("cancel")} act={() => void act(api.forgetOwn(), "keyRemoved")}>
            {(open) => <button className="toggle fix" onClick={open}>{t("removeKey")}</button>}
          </Sure>
        </motion.section>
      )}
      <form className="setup section" onSubmit={(e) => void test(e)}>
        <Choice legend={t("whichService")} options={services.map((s) => ({ value: s.id, label: s.name }))} value={service} change={(next) => { changed(); setService(next); setKey(""); setModels([]); setModel(next === now?.service ? now.model : ""); }} />
        <div className="field">
          <label>
            <b>{t("yourKey")}</b>
            <small className="quiet">{t(kept ? "keyKept" : "yourKeyNote")}</small>
            <input type="password" autoComplete="off" spellCheck={false} maxLength={400} value={key} onChange={(e) => { changed(); setKey(e.target.value); }} />
          </label>
          <a className="link small" href={site} target="_blank" rel="noreferrer">{t("makeKey", { name })}</a>
        </div>
        {(models.length > 0 || model) && (
          <label className="field">
            <b>{t("whichModel")}</b>
            <small className="quiet">{t("whichModelNote")}</small>
            <input list={list} lang="en" spellCheck={false} maxLength={120} value={model} onChange={(e) => { changed(); setModel(e.target.value); }} />
            <datalist id={list}>{models.map((m) => <option key={m} value={m} />)}</datalist>
          </label>
        )}
        <div role="status">
          {busy && <p className="quiet">{t("testingKey", { name })}</p>}
          {worked && (
            <motion.div className="own-worked" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={soft}>
              <p><Icon name="check" size={20} /> <b>{t("keyWorks", { name, s: worked.seconds })}</b></p>
              <p>{t("keyAnswer", { text: `${worked.meaning} ${worked.zh}` })}</p>
            </motion.div>
          )}
        </div>
        <Problem text={problem} />
        <div className="row">
          {worked ? <Cta onClick={() => void save()}><Icon name="check" /> {t("saveOwn")}</Cta> : null}
          <button className={worked ? "toggle" : "cta"} disabled={busy}>{t("testKey")}</button>
        </div>
      </form>
    </>
  );
}
