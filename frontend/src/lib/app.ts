import { createContext, useContext, useEffect, useRef } from "react";
import type { Settings } from "../components/Shell";
import type { Report, Status, Summary, Talk } from "../types";
import { api, type Me } from "./api";
import type { Why } from "./trial";

export interface Shared {
  settings: Settings;
  change: (next: Partial<Settings>) => void;
  status: Status | null;
  /** True when a spoken session can start. */
  ready: boolean;
  me: Me | null;
  progress: Summary | null;
  /** Fetches the profile and its progress again. */
  refresh: () => Promise<void>;
  talk: (plan: Talk) => void;
  tell: (message: string) => void;
  /** Opens the sign-up window. take: the paper to go on with after signing in. */
  ask: (why: Why, take?: string) => void;
  /** Minutes practised today, as counted by the server. */
  practised: (minutes: number) => void;
  /** While true, the buddy keeps its messages for later. */
  hush: (quiet: boolean) => void;
}

/** Reports that were just made. One without enough speech is shown once, but never stored. */
export const justMade = new Map<string, Report>();

export const AppContext = createContext<Shared | null>(null);

export function useApp(): Shared {
  const shared = useContext(AppContext);
  if (!shared) throw new Error("outside the app");
  return shared;
}

const EVERY_MS = 30_000;
const AWAY_MS = 180_000;

/** Tells the server that someone is practising. It stops when nobody has touched the page for a while, unless sound is playing. */
export function useBeat(activity: string | null, busy = false): void {
  const { practised } = useApp();
  const now = useRef({ busy, practised });
  now.current = { busy, practised };
  useEffect(() => {
    if (!activity) return;
    let seen = Date.now();
    const see = () => void (seen = Date.now());
    const signs = ["pointerdown", "pointermove", "keydown", "wheel", "scroll"] as const;
    signs.forEach((name) => addEventListener(name, see, { passive: true, capture: true }));
    const beat = () => {
      if (now.current.busy || (!document.hidden && Date.now() - seen < AWAY_MS))
        api.beat(activity).then((r) => now.current.practised(r.today_minutes), () => {});
    };
    beat();
    const timer = setInterval(beat, EVERY_MS);
    return () => {
      clearInterval(timer);
      signs.forEach((name) => removeEventListener(name, see, { capture: true }));
    };
  }, [activity]);
}

export function useHush(quiet: boolean): void {
  const { hush } = useApp();
  useEffect(() => {
    if (!quiet) return;
    hush(true);
    return () => hush(false);
  }, [quiet, hush]);
}
