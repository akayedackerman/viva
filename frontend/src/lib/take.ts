import { useCallback, useEffect, useRef, useState } from "react";
import type { Key } from "../i18n";
import { setListening } from "./effects";
import { Mic, silence } from "./sound";

const QUIET_MS = { word: 900, sentence: 1500 };
const LONGEST_MS = { word: 6000, sentence: 25_000 };
const NOBODY_MS = 7000; // nothing was said at all

const power = (pcm: Int16Array) => Math.sqrt(pcm.reduce((sum, v) => sum + v * v, 0) / Math.max(1, pcm.length));

/** Tells from the loudness, piece by piece, when someone has begun and finished speaking. */
export function endOfSpeech(quietMs: number): (loud: number, ms: number) => "waiting" | "speaking" | "over" {
  let room = Infinity;
  let spoke = 0;
  let quiet = 0;
  return (loud, ms) => {
    room = Math.min(room, Math.max(loud, 30));
    if (loud > Math.max(260, room * 3)) {
      spoke += ms;
      quiet = 0;
    } else if (spoke >= 120) quiet += ms;
    return spoke < 120 ? "waiting" : quiet >= quietMs ? "over" : "speaking";
  };
}

/** Records one word or sentence. It stops by itself when the speaker has finished. */
export function useTake() {
  const [on, setOn] = useState(false);
  const [problem, setProblem] = useState<Key | null>(null);
  const level = useRef(0);
  const mic = useRef<Mic | null>(null);
  const end = useRef<(keep: boolean) => void>(() => {});
  const opening = useRef(false);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      end.current(false);
      mic.current?.close();
      setListening(false);
    };
  }, []);

  /** The recording, or null if there is none. */
  const take = useCallback(async (kind: "word" | "sentence"): Promise<Int16Array<ArrayBuffer> | null> => {
    if (opening.current) return null; // pressed twice
    opening.current = true;
    setProblem(null);
    silence(); // or the microphone hears it
    try {
      mic.current ??= await Mic.open(level);
      if (gone.current) {
        mic.current.close();
        return null;
      }
      setListening(true);
      setOn(true);
      const pieces: Int16Array[] = [];
      const listen = endOfSpeech(QUIET_MS[kind]);
      const kept = await new Promise<boolean>((done) => {
        let ms = 0;
        const longest = setTimeout(() => done(true), LONGEST_MS[kind] + NOBODY_MS);
        end.current = (keep) => {
          clearTimeout(longest);
          done(keep);
        };
        mic.current!.onPcm = (data) => {
          const pcm = new Int16Array(data);
          const piece = (pcm.length / 16000) * 1000;
          pieces.push(pcm);
          ms += piece;
          const now = listen(power(pcm), piece);
          if (now === "over" || (now === "waiting" ? ms > NOBODY_MS : ms > LONGEST_MS[kind])) end.current(true);
        };
      });
      if (mic.current) mic.current.onPcm = null;
      if (!kept || gone.current) return null;
      const whole = new Int16Array(pieces.reduce((n, p) => n + p.length, 0));
      let at = 0;
      for (const p of pieces) {
        whole.set(p, at);
        at += p.length;
      }
      return whole;
    } catch (error) {
      setProblem(error instanceof DOMException && error.name === "NotFoundError" ? "micNone" : "micDenied");
      return null;
    } finally {
      opening.current = false;
      setListening(false);
      level.current = 0;
      if (!gone.current) setOn(false);
    }
  }, []);
  return { on, problem, level, take, stop: useCallback(() => end.current(true), []), cancel: useCallback(() => end.current(false), []) };
}
