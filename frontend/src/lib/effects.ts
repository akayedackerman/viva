/** Short sounds, made on the spot, so there are no files to load and no delay. */

type Name = "tap" | "card" | "tick" | "go" | "done" | "mark" | "boing" | "pluck" | "win" | "level" | "right" | "wrong" | "flip" | "drop";
type Note = [hz: number, at: number, length: number, shape?: OscillatorType, slideTo?: number];

const NOTES: Record<Name, Note[]> = {
  tap: [[520, 0, 0.07, "triangle", 760]],
  card: [[300, 0, 0.12, "sine", 620], [880, 0.09, 0.12]],
  tick: [[1100, 0, 0.05, "triangle"]],
  go: [[523, 0, 0.1], [784, 0.1, 0.18]],
  done: [[659, 0, 0.09], [523, 0.08, 0.14]],
  mark: [[740, 0, 0.09, "triangle", 880]],
  boing: [[220, 0, 0.32, "sine", 560], [560, 0.12, 0.22, "sine", 300]],
  pluck: [[330, 0, 0.5, "triangle"], [495, 0.03, 0.4, "triangle"]],
  level: [[392, 0, 0.14, "triangle"], [523, 0.11, 0.14, "triangle"], [659, 0.22, 0.14, "triangle"], [784, 0.33, 0.2, "triangle"], [1047, 0.46, 0.7], [1319, 0.5, 0.65], [1568, 0.54, 0.6]],
  right: [[784, 0, 0.09], [1175, 0.08, 0.2]],
  wrong: [[262, 0, 0.16, "triangle", 220]],
  flip: [[420, 0, 0.08, "sine", 700]],
  drop: [[640, 0, 0.06, "triangle", 420]],
  win: [[523, 0, 0.16], [659, 0.12, 0.16], [784, 0.24, 0.16], [1047, 0.36, 0.5], [1319, 0.42, 0.45]],
};
const LOUDNESS = 0.07;

let context: AudioContext | null = null;
let out: GainNode | null = null;
let on = true;
let listening = false;

export function setSounds(wanted: boolean): void {
  on = wanted;
}

/** While the microphone is recording, every effect is silent, so none can reach the learner's answer. */
export function setListening(now: boolean): void {
  listening = now;
  if (now) out?.disconnect(); // cuts anything still ringing
  out = null;
}

export function effect(name: Name): void {
  if (!on || listening || typeof AudioContext === "undefined") return;
  context ??= new AudioContext();
  if (context.state === "suspended") void context.resume();
  if (!out) {
    out = context.createGain();
    out.connect(context.destination);
  }
  const start = context.currentTime + 0.005;
  for (const [hz, at, length, shape = "sine", slideTo] of NOTES[name]) {
    const tone = context.createOscillator();
    const volume = context.createGain();
    const from = start + at;
    tone.type = shape;
    tone.frequency.setValueAtTime(hz, from);
    if (slideTo) tone.frequency.exponentialRampToValueAtTime(slideTo, from + length);
    volume.gain.setValueAtTime(0.0001, from);
    volume.gain.exponentialRampToValueAtTime(LOUDNESS, from + 0.008);
    volume.gain.exponentialRampToValueAtTime(0.0001, from + length);
    tone.connect(volume).connect(out);
    tone.start(from);
    tone.stop(from + length + 0.02);
  }
}
