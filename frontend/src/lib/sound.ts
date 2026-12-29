import { loudness } from "./ribbon";

export type Level = { current: number };

let shared: AudioContext | null = null;
/** One audio context for the page. Call from a click first, so the browser allows sound. */
function context(): AudioContext {
  shared ??= new AudioContext({ sampleRate: 16000 });
  void shared.resume();
  return shared;
}

export class Mic {
  onPcm: ((pcm: ArrayBuffer) => void) | null = null;
  private constructor(
    private stream: MediaStream,
    private source: MediaStreamAudioSourceNode,
    private node: AudioWorkletNode,
  ) {}

  /** Rejects with a DOMException: NotAllowedError, NotFoundError and so on. */
  static async open(level: Level): Promise<Mic> {
    const audio = { channelCount: 1, echoCancellation: true, noiseSuppression: false, autoGainControl: true };
    const stream = await navigator.mediaDevices.getUserMedia({ audio });
    const ctx = context();
    await ctx.audioWorklet.addModule("/pcm-worklet.js");
    const source = ctx.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(ctx, "pcm", { numberOfOutputs: 0 });
    source.connect(node);
    const mic = new Mic(stream, source, node);
    node.port.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
      level.current = loudness(new Int16Array(data));
      mic.onPcm?.(data);
    };
    return mic;
  }

  close(): void {
    this.onPcm = null;
    this.node.port.onmessage = null;
    this.source.disconnect();
    this.stream.getTracks().forEach((track) => track.stop());
  }
}

export interface Playing {
  /** True if it played to the end, false if it was stopped. */
  done: Promise<boolean>;
  stop: () => void;
}

let voice: Playing | null = null;
let turn = 0;

/** Stops whatever voice is playing or about to play, and returns the number of the new turn. */
export function silence(): number {
  voice?.stop();
  voice = null;
  return ++turn;
}
/** False as soon as something else has taken over. */
export const myTurn = (mine: number) => mine === turn;
// Leaving a page ends its voice, however it was started.
if (typeof addEventListener === "function") addEventListener("hashchange", silence);

/** Only one voice plays at a time: a new one ends the one before. Someone who had to wait for the
    sound passes the turn taken at the click, so that a late answer cannot cut off a newer voice. */
export function play(sound: ArrayBuffer | Int16Array<ArrayBuffer>, level?: Level, mine: number = silence()): Playing {
  if (!myTurn(mine)) return { done: Promise.resolve(false), stop: () => {} };
  voice?.stop();
  const ctx = context();
  let stop = () => {};
  let stopped = false;
  const done = (async () => {
    let buffer: AudioBuffer;
    if (sound instanceof Int16Array) {
      buffer = ctx.createBuffer(1, Math.max(1, sound.length), 16000);
      buffer.copyToChannel(Float32Array.from(sound, (v) => v / 32768), 0);
    } else buffer = await ctx.decodeAudioData(sound);
    if (stopped) return false;
    const source = ctx.createBufferSource();
    const ears = ctx.createAnalyser();
    ears.fftSize = 1024;
    source.buffer = buffer;
    source.connect(ears).connect(ctx.destination);
    const samples = new Float32Array(1024);
    const watch = setInterval(() => {
      ears.getFloatTimeDomainData(samples);
      if (level) level.current = loudness(Int16Array.from(samples, (v) => v * 32767));
    }, 50);
    return new Promise<boolean>((resolve) => {
      source.onended = () => {
        clearInterval(watch);
        if (level) level.current = 0;
        resolve(!stopped);
      };
      stop = () => source.stop();
      source.start();
    });
  })();
  const now: Playing = {
    done,
    stop: () => {
      stopped = true;
      stop();
    },
  };
  voice = now;
  return now;
}

export function fromBase64(text: string): ArrayBuffer {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer;
}
