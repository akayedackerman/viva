import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { play, type Playing } from "../lib/sound";
import type { Part, Variety } from "../types";

export type Playback = "off" | "waiting" | "playing" | "paused" | "ended" | "failed";
const BETWEEN_PARTS_MS = 2500;

/** Moves a file that is about to be opened to a place in it. */
function goTo(file: HTMLAudioElement, second: number) {
  if (second) file.addEventListener("loadedmetadata", () => (file.currentTime = second), { once: true });
}

/** The recording of a mock test: one file for each part, played once from start to end. */
export function useTape(parts: Part[] | undefined, from: { part: number; second: number }, level: { current: number }) {
  const [state, setState] = useState<Playback>("off");
  const [part, setPart] = useState(from.part);
  const [volume, setVolume] = useState(1);
  const files = useRef<HTMLAudioElement[]>([]);
  const at = useRef(from.part);
  const pause = useRef(0);
  const second = useRef(from.second); // where the current part is. A file forgets it when it is closed.
  const now = useCallback(() => {
    const file = files.current[at.current];
    if (file?.readyState) second.current = file.currentTime;
    return second.current;
  }, []);
  const sources = parts?.map((p, i) => `${p.src ?? ""}l${i + 1}.mp3`).join("|") ?? "";

  useEffect(() => {
    if (!sources) return;
    const made = sources.split("|").map((src) => {
      const file = new Audio();
      file.preload = "metadata";
      file.src = src;
      return file;
    });
    if (made[at.current]) goTo(made[at.current]!, second.current); // exactly where the learner left
    files.current = made;
    return () => {
      now();
      clearTimeout(pause.current);
      made.forEach((file) => {
        file.onended = file.onerror = null;
        file.pause();
        file.removeAttribute("src");
        file.load();
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sources]);
  useEffect(() => files.current.forEach((file) => (file.volume = volume)), [volume, sources]);

  const start = useCallback(() => {
    const file = files.current[at.current];
    if (!file) return;
    setState("waiting");
    setPart(at.current);
    file.onplaying = () => {
      level.current = 0.5;
      setState("playing");
    };
    file.onwaiting = () => setState("waiting");
    file.onerror = () => setState("failed");
    file.onended = () => {
      level.current = 0;
      if (at.current + 1 >= files.current.length) return setState("ended");
      pause.current = window.setTimeout(() => {
        pause.current = 0;
        at.current++;
        second.current = 0;
        start();
      }, BETWEEN_PARTS_MS);
    };
    if (file.error) {
      goTo(file, now());
      file.load();
    }
    file.play().catch((error) => error?.name !== "AbortError" && setState("failed")); // stopped while it was loading
  }, [level, now]);

  /** Silent, for example while the paper is being marked. Only the learner starts it again. */
  const halt = useCallback(() => {
    const file = files.current[at.current];
    if (pause.current || (file && !file.paused && !file.ended)) setState("paused");
    if (pause.current) {
      clearTimeout(pause.current);
      pause.current = 0;
      at.current++; // between two parts
      second.current = 0;
    } else file?.pause();
    level.current = 0;
  }, [level]);

  /** Seconds of recording that are still to come, or null while the files are being opened. */
  const remaining = useCallback(() => {
    if (!files.current.length) return null;
    let sum = 0;
    for (let i = at.current; i < files.current.length; i++) {
      const file = files.current[i]!;
      if (!Number.isFinite(file.duration)) return null;
      sum += file.duration - (i === at.current ? file.currentTime : 0);
    }
    return sum;
  }, []);
  const place = useCallback(() => ({ part: at.current, second: Math.floor(now()) }), [now]);
  return { state, part, volume, setVolume, begin: start, halt, remaining, place };
}

const GAP_MS = 350;

/** The recording of an exercise: sentences spoken by the app's own voices, made while the learner listens. */
export function useLines(exercise: string | undefined, count: number, variety: Variety, from: number, level: { current: number }) {
  const [state, setState] = useState<Playback>(from >= count && count ? "ended" : "off");
  const at = useRef(Math.min(from, count));
  const made = useRef<(Promise<ArrayBuffer> | undefined)[]>([]);
  const playing = useRef<Playing | null>(null);
  const turn = useRef(0);

  const line = useCallback(
    (i: number) => {
      const asked = made.current[i] ?? api.exerciseLine(exercise!, i, variety);
      made.current[i] = asked;
      asked.catch(() => (made.current[i] = undefined)); // so that it can be tried again
      return asked;
    },
    [exercise, variety],
  );
  useEffect(() => {
    if (!exercise) return;
    let gone = false;
    made.current = [];
    void (async () => {
      for (let i = at.current; i < count && !gone; i++) await line(i).catch(() => {});
    })();
    return () => {
      gone = true;
      turn.current++;
      playing.current?.stop();
    };
  }, [exercise, count, line]);

  const begin = useCallback(async () => {
    const mine = ++turn.current;
    playing.current?.stop();
    if (at.current >= count) at.current = 0;
    try {
      for (; at.current < count; at.current++) {
        setState("waiting");
        const sound = await line(at.current);
        if (turn.current !== mine) return;
        setState("playing");
        playing.current = play(sound.slice(0), level); // decoding empties the buffer it is given
        const whole = await playing.current.done;
        if (!whole || turn.current !== mine) return;
        await new Promise((next) => setTimeout(next, GAP_MS));
        if (turn.current !== mine) return;
      }
      setState("ended");
    } catch {
      if (turn.current === mine) setState("failed");
    }
  }, [count, level, line]);
  const pause = useCallback(() => {
    turn.current++;
    playing.current?.stop();
    setState("paused");
  }, []);
  const again = useCallback(() => {
    at.current = 0;
    void begin();
  }, [begin]);
  return { state, begin, pause, again, place: () => at.current };
}
