import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Broken } from "./components/Broken";
import { Coach } from "./components/Coach";
import { Drift } from "./components/Drift";
import { Gate } from "./components/Gate";
import { canStart, Readiness } from "./components/Readiness";
import { type Settings, Shell } from "./components/Shell";
import { LangContext, translate } from "./i18n";
import { AppContext, justMade, type Shared } from "./lib/app";
import { api, type Me } from "./lib/api";
import { setSounds } from "./lib/effects";
import { go, swap, useRoute } from "./lib/route";
import type { Mic } from "./lib/sound";
import { onRefused, talkName, type Why } from "./lib/trial";
import type { Status, Summary, Talk } from "./types";
import { Home } from "./screens/Home";

const load = {
  mock: () => import("./screens/Mock"),
  practice: () => import("./screens/Practice"),
  speaking: () => import("./screens/Speaking"),
  interviews: () => import("./screens/Interviews"),
  pronunciation: () => import("./screens/Pronunciation"),
  ownAi: () => import("./screens/OwnAi"),
  notebook: () => import("./screens/Notebook"),
  progress: () => import("./screens/Progress"),
  results: () => import("./screens/Results"),
  profile: () => import("./screens/Profile"),
  auth: () => import("./screens/Auth"),
  test: () => import("./test/Test"),
  paper: () => import("./screens/Paper"),
  report: () => import("./screens/Report"),
  check: () => import("./screens/Check"),
  exam: () => import("./screens/Exam"),
  recording: () => import("./screens/Listening"),
  help: () => import("./screens/Help"),
};
const Mock = lazy(() => load.mock().then((m) => ({ default: m.Mock })));
const Practice = lazy(() => load.practice().then((m) => ({ default: m.Practice })));
const Speaking = lazy(() => load.speaking().then((m) => ({ default: m.Speaking })));
const Interviews = lazy(() => load.interviews().then((m) => ({ default: m.Interviews })));
const Introductions = lazy(() => load.interviews().then((m) => ({ default: m.Introductions })));
const OwnAi = lazy(() => load.ownAi().then((m) => ({ default: m.OwnAi })));
const Pronunciation = lazy(() => load.pronunciation().then((m) => ({ default: m.Pronunciation })));
const Notebook = lazy(() => load.notebook().then((m) => ({ default: m.Notebook })));
const Progress = lazy(() => load.progress().then((m) => ({ default: m.Progress })));
const Results = lazy(() => load.results().then((m) => ({ default: m.Results })));
const Profile = lazy(() => load.profile().then((m) => ({ default: m.Profile })));
const Auth = lazy(() => load.auth().then((m) => ({ default: m.Auth })));
const Test = lazy(() => load.test().then((m) => ({ default: m.Test })));
const Paper = lazy(() => load.paper().then((m) => ({ default: m.Paper })));
const SavedReport = lazy(() => load.report().then((m) => ({ default: m.SavedReport })));
const Check = lazy(() => load.check().then((m) => ({ default: m.Check })));
const Exam = lazy(() => load.exam().then((m) => ({ default: m.Exam })));
const Help = lazy(() => load.help().then((m) => ({ default: m.Help })));
const Recordings = lazy(() => load.recording().then((m) => ({ default: m.Listening })));

function firstSettings(): Settings {
  const usual: Settings = {
    lang: navigator.language.startsWith("zh") ? "zh" : "en",
    variety: "uk",
    theme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
    sounds: true,
  };
  try {
    return { ...usual, ...JSON.parse(localStorage.getItem("viva") ?? "{}") };
  } catch {
    return usual;
  }
}

export function App() {
  const [settings, setSettings] = useState(firstSettings);
  const [status, setStatus] = useState<Status | null>(null);
  const [failed, setFailed] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [progress, setProgress] = useState<Summary | null>(null);
  const [minutes, setMinutes] = useState(-1);
  const [quiet, setQuiet] = useState(false);
  const [plan, setPlan] = useState<Talk | null>(null);
  const [message, setMessage] = useState<{ text: string } | null>(null);
  const [gate, setGate] = useState<{ why: Why; take?: string } | null>(null);
  const t = translate(settings.lang);
  const route = useRoute();
  const [page = "", ...rest] = route;

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = settings.theme;
    root.lang = settings.lang === "zh" ? "zh-CN" : "en";
    setSounds(settings.sounds);
    localStorage.setItem("viva", JSON.stringify(settings));
  }, [settings]);
  useEffect(() => void (document.documentElement.dataset.buddy = progress?.prefs.buddy ?? "coral"), [progress?.prefs.buddy]);

  // The other pages are fetched while the first one is being read, so that a click opens them at once.
  useEffect(() => {
    const timer = setTimeout(() => Object.values(load).forEach((fetch) => void fetch()), 600);
    return () => clearTimeout(timer);
  }, []);

  const look = useCallback(() => {
    api.status().then(
      (s) => {
        setStatus(s);
        setFailed(false);
      },
      () => setFailed(true),
    );
  }, []);
  const waiting = failed || !status || Object.values(status.engines).includes("loading");
  useEffect(() => {
    look();
    const timer = setInterval(look, waiting ? 1500 : 15000);
    return () => clearInterval(timer);
  }, [look, waiting]);

  const asked = useRef(0);
  const refresh = useCallback(async () => {
    const mine = ++asked.current;
    const [who, now] = await Promise.all([api.me(), api.progress()]).catch(() => [null, null]);
    if (!who || !now || mine !== asked.current) return; // an older answer must not undo a newer one
    setMe(who);
    setProgress(now);
    setMinutes(now.minutes.today);
  }, []);
  useEffect(() => void refresh(), [refresh, failed]);

  // Every page starts at the top, and shows what the last piece of work changed.
  const place = route.join("/");
  const first = useRef(true);
  useEffect(() => {
    scrollTo(0, 0);
    setGate(null);
    if (!first.current) void refresh();
    first.current = false;
  }, [place, refresh]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 3500);
    return () => clearTimeout(timer);
  }, [message]);

  const ready = !failed && canStart(status);
  const change = useCallback((next: Partial<Settings>) => setSettings((s) => ({ ...s, ...next })), []);
  const ask = useCallback((why: Why, take?: string) => setGate({ why, take }), []);
  useEffect(() => onRefused((why) => setGate((open) => open ?? { why })), []);
  const tried = me && !me.profile ? me.trials : null;
  const talk = useCallback((next: Talk) => {
    if (tried?.[talkName(next)] === 0) return ask("trial_over");
    setPlan(next);
    go("talk");
  }, [tried, ask]);
  const tell = useCallback((text: string) => setMessage({ text }), []);
  const shared = useMemo<Shared>(
    () => ({ settings, change, status, ready, me, progress, refresh, talk, tell, ask, practised: setMinutes, hush: setQuiet }),
    [settings, change, status, ready, me, progress, refresh, talk, tell, ask],
  );

  const screen = () => {
    switch (page) {
      case "":
        return <Home />;
      case "mock":
        return <Mock book={Number(rest[0]) || null} test={Number(rest[1]) || null} />;
      case "speaking":
        return <Speaking />;
      case "listening":
        return rest[0] === "recordings" ? <Recordings variety={settings.variety} /> : <Practice skill="listening" />;
      case "reading":
      case "writing":
        return <Practice key={page} skill={page} />;
      case "pronunciation":
        return <Pronunciation at={rest[0]} sound={rest[1]} />;
      case "interviews":
        return <Interviews about={rest[0]} />;
      case "introductions":
        return <Introductions about={rest[0]} />;
      case "notebook":
        return <Notebook />;
      case "progress":
        return <Progress tab={rest[0] ?? "overview"} />;
      case "results":
        return <Results />;
      case "profile":
        return <Profile />;
      case "own-ai":
        return <OwnAi />;
      case "help":
        return <Help />;
      case "sign-in":
      case "sign-up":
      case "reset":
        return <Auth key={page} page={page} />;
      case "paper":
        return <Paper key={rest[0]} id={rest[0] ?? ""} />;
      case "report":
        return <SavedReport key={rest[0]} id={rest[0] ?? ""} />;
      case "sample":
        return <SavedReport key="sample" id={null} />;
      default:
        return <Lost />;
    }
  };

  const whole = page === "test" || page === "talk";
  const tabs = page === "progress";
  return (
    <LangContext value={settings.lang}>
      <AppContext value={shared}>
        <MotionConfig reducedMotion="user">
          {status?.simulated && <div className="simulated" role="note">{t("simulated")}</div>}
          {whole ? (
            <Broken key={place}>
              <Suspense fallback={null}>
                {page === "test" ? <Test key={rest[0]} id={rest[0] ?? ""} /> : <TalkRoom plan={plan} />}
              </Suspense>
            </Broken>
          ) : (
            <>
              <Drift />
              <Shell notices={<Readiness status={status} failed={failed} refresh={look} />}>
                <AnimatePresence mode="wait">
                  <motion.main
                    id="main"
                    tabIndex={-1}
                    key={tabs ? page : place}
                    initial={{ opacity: 0, y: 26 }}
                    animate={{ opacity: 1, y: 0, transition: { type: "spring", stiffness: 280, damping: 26 } }}
                    exit={{ opacity: 0, transition: { duration: 0.07 } }} // short, so a click answers at once
                  >
                    <Broken key={place}><Suspense fallback={null}>{screen()}</Suspense></Broken>
                  </motion.main>
                </AnimatePresence>
              </Shell>
            </>
          )}
          <Coach minutes={minutes} quiet={quiet} progress={progress} name={me?.profile?.username ?? (settings.lang === "zh" ? "朋友" : "friend")} />
          {gate && <Gate why={gate.why} take={gate.take} close={() => setGate(null)} />}
          <div className="toasts" role="status">
            <AnimatePresence>
              {message && <motion.p key={message.text} initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}>{message.text}</motion.p>}
            </AnimatePresence>
          </div>
        </MotionConfig>
      </AppContext>
    </LangContext>
  );
}

function Lost() {
  useEffect(() => swap(), []);
  return null;
}

/** A spoken session: the microphone check, then the talk itself. */
function TalkRoom({ plan }: { plan: Talk | null }) {
  const [open, setOpen] = useState<{ mic: Mic; level: { current: number } } | null>(null);
  const mic = useRef<Mic | null>(null);
  useEffect(() => () => mic.current?.close(), []);
  useEffect(() => {
    if (!plan) swap("speaking");
  }, [plan]);
  if (!plan) return null;
  const leave = () => swap(...plan.back.split("/"));
  return (
    <main className="talk-room">
      {open ? (
        <Exam plan={plan} mic={open.mic} level={open.level} done={(report) => {
            justMade.set(report.id, report);
            swap("report", report.id);
          }} leave={leave} />
      ) : (
        <Check
          begin={(opened, level) => {
            mic.current = opened;
            setOpen({ mic: opened, level });
          }}
          back={leave}
          sample={() => go("sample")}
        />
      )}
    </main>
  );
}
