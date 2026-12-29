import { motion, useAnimationControls } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { effect } from "../lib/effects";
import type { Level } from "../lib/sound";
import { spring } from "./Fun";
import { calm } from "./VoiceLine";

export type Mood = "hello" | "speaking" | "listening" | "thinking" | "happy" | "sorry";

const EYES: Record<Mood, { ry: number; y: number }> = {
  hello: { ry: 9, y: 0 },
  speaking: { ry: 9, y: -2 },
  listening: { ry: 11, y: 0 },
  thinking: { ry: 7, y: -7 },
  happy: { ry: 3, y: -2 },
  sorry: { ry: 6, y: 4 },
};
const MOUTH: Record<Mood, string> = {
  hello: "M58 92 Q80 112 102 92",
  speaking: "M62 94 Q80 108 98 94",
  listening: "M70 98 Q80 102 90 98",
  thinking: "M70 99 Q82 104 93 95",
  happy: "M54 88 Q80 122 106 88",
  sorry: "M64 104 Q80 92 96 104",
};

const TRICKS = [
  { y: [0, -46, 0, -14, 0], rotate: [0, 0, 0, 0, 0], scaleY: [1, 1.12, 0.82, 1.05, 1] },
  { rotate: [0, 360], y: [0, -30, 0] },
  { x: [0, -14, 14, -10, 10, 0], rotate: [0, -9, 9, -6, 6, 0] },
];

/** The examiner: a speech bubble with a face. Its mouth and headphones follow the sound,
    its eyes follow the pointer, and it does a trick when it is touched. */
export function Buddy({ mood, level, size = 150 }: { mood: Mood; level?: Level; size?: number }) {
  const mouth = useRef<SVGEllipseElement>(null);
  const waves = useRef<SVGGElement>(null);
  const gaze = useRef<SVGGElement>(null);
  const trick = useAnimationControls();
  const turn = useRef(0);
  const [tickled, setTickled] = useState(false);
  useEffect(() => {
    if (calm()) return;
    const look = (e: PointerEvent) => {
      const box = gaze.current?.ownerSVGElement?.getBoundingClientRect();
      if (!box || !gaze.current) return;
      const dx = e.clientX - (box.left + box.width / 2);
      const dy = e.clientY - (box.top + box.height / 2);
      const far = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, far / 220);
      gaze.current.style.transform = `translate(${((dx / far) * 9 * reach).toFixed(1)}px, ${((dy / far) * 8 * reach).toFixed(1)}px)`;
    };
    addEventListener("pointermove", look, { passive: true });
    return () => removeEventListener("pointermove", look);
  }, []);
  async function tickle() {
    effect("boing");
    if (calm() || tickled) return;
    setTickled(true);
    await trick.start({ ...TRICKS[turn.current++ % TRICKS.length], transition: { duration: 0.8, ease: "easeInOut" } });
    trick.set({ x: 0, y: 0, rotate: 0, scaleY: 1 });
    setTickled(false);
  }
  useEffect(() => {
    if (!level || (mood !== "speaking" && mood !== "listening")) return;
    let shown = 0;
    let frame = requestAnimationFrame(function draw() {
      shown += (level.current - shown) * 0.35;
      mouth.current?.setAttribute("ry", mood === "speaking" ? (2 + shown * 15).toFixed(1) : "0");
      waves.current?.setAttribute("opacity", mood === "listening" ? Math.min(1, shown * 2.4).toFixed(2) : "0");
      frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, [level, mood]);
  const face = tickled ? "happy" : mood;
  const eyes = EYES[face];
  const move = calm()
    ? {}
    : {
        hello: { rotate: [0, -7, 7, -5, 0], y: [0, -8, 0] },
        speaking: { y: [0, -5, 0], rotate: [0, 1.5, 0, -1.5, 0] },
        listening: { rotate: 6, y: 0 },
        thinking: { rotate: [-4, 4, -4], y: 0 },
        happy: { y: [0, -24, 0, -12, 0], rotate: [0, -6, 6, 0] },
        sorry: { rotate: -5, y: 5 },
      }[mood];
  const loop = mood === "speaking" || mood === "thinking" ? { duration: mood === "speaking" ? 1.6 : 2.6, repeat: Infinity, ease: "easeInOut" as const } : { duration: 0.9 };
  return (
    <motion.span className="buddy-box" aria-hidden="true" animate={trick} onPointerDown={() => void tickle()}>
    <motion.svg className={`buddy ${mood === "hello" || mood === "listening" ? "float" : ""}`} width={size} height={size} viewBox="0 0 160 160" animate={move} transition={loop}>
      <path d="M80 16C118 16 146 40 146 76S118 136 80 136C72 136 64 135 57 133L32 150 36 122C22 111 14 95 14 76 14 40 42 16 80 16Z" fill="var(--buddy)" />
      <g ref={waves} opacity="0" stroke="var(--time)" strokeWidth="5" strokeLinecap="round" fill="none">
        <path d="M151 62Q158 76 151 90M9 62Q2 76 9 90" />
      </g>
      <g className="gaze" ref={gaze}><g className="blink">{[58, 102].map((x) => (
        <motion.ellipse key={x} cx={x} rx="7.5" fill="var(--buddy-ink)" initial={false} animate={{ ry: eyes.ry, cy: 70 + eyes.y }} transition={spring} />
      ))}</g></g>
      <motion.path fill="none" stroke="var(--buddy-ink)" strokeWidth="6" strokeLinecap="round" initial={false} animate={{ d: MOUTH[face], opacity: mood === "speaking" ? 0 : 1 }} transition={spring} />
      <ellipse ref={mouth} cx="80" cy="99" rx="14" ry="0" fill="var(--buddy-ink)" opacity={mood === "speaking" ? 1 : 0} />
    </motion.svg>
    </motion.span>
  );
}
