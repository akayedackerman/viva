import { useCallback, useEffect, useRef, useState } from "react";
import type { Key } from "../i18n";
import type { Variety } from "../types";
import { api } from "./api";
import { setListening } from "./effects";
import { type Level, Mic, myTurn, play, silence } from "./sound";

const LONGEST_MS = 9500; // the server takes up to ten seconds

const KEPT = 40;
const said = new Map<string, Promise<ArrayBuffer>>();
/** The voice for a text. The last few are kept, so that hearing one again starts at once. */
function voiceOf(text: string, variety: Variety): Promise<ArrayBuffer> {
  const key = `${variety} ${text}`;
  let sound = said.get(key);
  if (!sound) {
    sound = api.say(text, variety);
    said.set(key, sound);
    sound.catch(() => said.delete(key)); // so that it can be tried again
    if (said.size > KEPT) said.delete(said.keys().next().value!);
  }
  return sound;
}

/** Plays a sound once it has arrived, unless another voice was started in the meantime. */
export async function playWhen(sound: Promise<ArrayBuffer>, level?: Level): Promise<boolean> {
  const mine = silence();
  try {
    const data = await sound;
    return await play(data.slice(0), level, mine).done; // decoding empties the buffer it is given
  } catch (error) {
    if (myTurn(mine)) throw error;
    return false;
  }
}

/** Reads a longer text aloud, one sentence at a time, so that it starts at once.
    Asking again starts it from the beginning. */
export async function readAloud(text: string, variety: Variety, level?: Level): Promise<void> {
  const mine = silence();
  const sentences = (text.match(/[^.!?…]+[.!?…]*["”’]?\s*/g) ?? [text]).map((s) => s.trim()).filter(Boolean);
  try {
    for (let i = 0; i < sentences.length; i++) {
      const sound = await voiceOf(sentences[i]!, variety);
      if (!myTurn(mine)) return;
      const next = sentences[i + 1];
      if (next) voiceOf(next, variety).catch(() => {});
      if (!(await play(sound.slice(0), level, mine).done)) return;
    }
  } catch (error) {
    if (myTurn(mine)) throw error;
  }
}

/** Records a short answer and turns it into text. */
export function useSpoken() {
  const [state, setState] = useState<"off" | "recording" | "working">("off");
  const [problem, setProblem] = useState<Key | null>(null);
  const level = useRef(0);
  const mic = useRef<Mic | null>(null);
  const end = useRef(() => {});
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      end.current();
      mic.current?.close();
      setListening(false);
    };
  }, []);
  const opening = useRef(false);
  const listen = useCallback(async (): Promise<string | null> => {
    if (opening.current) return null; // pressed twice while the browser asks for the microphone
    opening.current = true;
    setProblem(null);
    silence(); // or the microphone hears it
    try {
      mic.current ??= await Mic.open(level);
    } catch (error) {
      setProblem(error instanceof DOMException && error.name === "NotFoundError" ? "micNone" : "micDenied");
      return null;
    } finally {
      opening.current = false;
    }
    if (gone.current) {
      mic.current.close();
      return null;
    }
    const pieces: ArrayBuffer[] = [];
    setListening(true);
    setState("recording");
    mic.current.onPcm = (pcm) => pieces.push(pcm);
    await new Promise<void>((done) => {
      const timer = setTimeout(done, LONGEST_MS);
      end.current = () => {
        clearTimeout(timer);
        done();
      };
    });
    if (mic.current) mic.current.onPcm = null;
    setListening(false);
    if (gone.current) return null;
    setState("working");
    try {
      const text = await api.spoken(new Blob(pieces));
      if (!text) setProblem("heardNothing");
      return text || null;
    } catch {
      setProblem("engine_failed");
      return null;
    } finally {
      setState("off");
    }
  }, []);
  return { state, problem, level, listen, stop: () => end.current() };
}

const bare = (word: string) => word.toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}']/gu, "");

/** Which words of a sentence were heard, in order. The longest run that both share decides. */
export function compare(wanted: string, heard: string): { word: string; ok: boolean }[] {
  const words = wanted.split(/\s+/).filter(bare);
  const a = words.map(bare);
  const b = heard.split(/\s+/).map(bare).filter(Boolean);
  const best = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) best[i]![j] = a[i] === b[j] ? best[i + 1]![j + 1]! + 1 : Math.max(best[i + 1]![j]!, best[i]![j + 1]!);
  const out = words.map((word) => ({ word, ok: false }));
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) {
      out[i++]!.ok = true;
      j++;
    } else if (best[i + 1]![j]! >= best[i]![j + 1]!) i++;
    else j++;
  }
  return out;
}
