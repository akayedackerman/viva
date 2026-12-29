import { animate, motion, type HTMLMotionProps, useMotionValue, useSpring } from "motion/react";
import { type PointerEvent, useEffect, useMemo, useRef } from "react";
import { effect } from "../lib/effects";
import { calm } from "./VoiceLine";

export const spring = { type: "spring", stiffness: 420, damping: 26 } as const;
export const soft = { type: "spring", stiffness: 170, damping: 20 } as const;

/** Children marked with `item` arrive one after another. */
export const group = { hidden: {}, shown: { transition: { staggerChildren: 0.055 } } };
export const item = { hidden: { opacity: 0, y: 34, scale: 0.94, rotate: -1.2 }, shown: { opacity: 1, y: 0, scale: 1, rotate: 0, transition: { type: "spring", stiffness: 260, damping: 19 } as const } };

/** A ring that spreads from where the button was touched. */
function ripple(e: PointerEvent<HTMLElement>): void {
  effect("tap");
  if (calm() || !e.currentTarget.animate) return;
  const box = e.currentTarget.getBoundingClientRect();
  const ring = document.createElement("i");
  ring.className = "ripple";
  ring.style.left = `${e.clientX - box.left}px`;
  ring.style.top = `${e.clientY - box.top}px`;
  e.currentTarget.append(ring);
  const grow = ring.animate([{ transform: "scale(0)", opacity: 0.45 }, { transform: `scale(${box.width / 10})`, opacity: 0 }], { duration: 600, easing: "ease-out" });
  grow.onfinish = () => ring.remove();
}

/** A button with a springy press. */
export function Press({ className = "", ...props }: HTMLMotionProps<"button">) {
  return (
    <motion.button
      className={`press ${className}`}
      whileHover={{ y: -4, rotate: -1.2, scale: 1.04 }}
      whileTap={{ scale: 0.9, y: 0, rotate: 0 }}
      transition={{ type: "spring", stiffness: 480, damping: 14 }}
      onPointerDown={ripple}
      {...props}
    />
  );
}

/** Leans a card toward the pointer. Spread the result on a motion element. */
export function useTilt(most = 7) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotateX = useSpring(x, { stiffness: 260, damping: 18 });
  const rotateY = useSpring(y, { stiffness: 260, damping: 18 });
  return {
    style: { rotateX, rotateY, transformPerspective: 900 },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const box = e.currentTarget.getBoundingClientRect();
      y.set(((e.clientX - box.left) / box.width - 0.5) * 2 * most);
      x.set((0.5 - (e.clientY - box.top) / box.height) * 2 * most);
    },
    onPointerLeave: () => {
      x.set(0);
      y.set(0);
    },
  };
}

/** The main button: it also breathes gently so the eye finds it. */
export function Cta({ className = "", ...props }: HTMLMotionProps<"button">) {
  return <Press className={`cta ${className}`} {...props} />;
}

/** A number that runs up to its value once. */
export function CountUp({ to, digits = 0, delay = 0 }: { to: number; digits?: number; delay?: number }) {
  const place = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const show = (v: number) => place.current && (place.current.textContent = v.toFixed(digits));
    if (calm()) {
      show(to);
      return;
    }
    const run = animate(0, to, { duration: 1.3, delay, ease: [0.16, 1, 0.3, 1], onUpdate: show });
    return () => run.stop();
  }, [to, digits, delay]);
  return (
    <>
      <span ref={place} aria-hidden="true">{to.toFixed(digits)}</span>
      <span className="sr">{to.toFixed(digits)}</span>
    </>
  );
}

const COLOURS = ["var(--voice)", "var(--time)", "var(--pen)", "var(--ink)"];

/** Little pieces of voice line, thrown once when a result arrives. */
export function Burst({ pieces = 34 }: { pieces?: number }) {
  const parts = useMemo(
    () =>
      Array.from({ length: pieces }, (_, i) => {
        const angle = (i / pieces) * Math.PI * 2 + Math.random() * 0.3;
        const far = 130 + Math.random() * 250;
        return { x: Math.cos(angle) * far, y: Math.sin(angle) * far * 0.8, turn: Math.random() * 720 - 360, long: 14 + Math.random() * 22, colour: COLOURS[i % 4] };
      }),
    [pieces],
  );
  useEffect(() => {
    const timer = setTimeout(() => effect("win"), 700);
    return () => clearTimeout(timer);
  }, []);
  if (calm()) return null;
  return (
    <span className="burst" aria-hidden="true">
      {parts.map((p, i) => (
        <motion.i
          key={i}
          style={{ height: p.long, background: p.colour }}
          initial={{ x: 0, y: 0, scale: 0, rotate: 0, opacity: 1 }}
          animate={{ x: p.x, y: [0, p.y, p.y + 190], scale: [0, 1, 0.7], rotate: p.turn, opacity: [1, 1, 0] }}
          transition={{ duration: 1.9, delay: 0.75, ease: [0.16, 0.8, 0.4, 1] }}
        />
      ))}
    </span>
  );
}

/** A headline whose words bounce in one by one. Chinese has no spaces, so it goes by character. */
export function Bouncy({ text }: { text: string }) {
  const chinese = /[\u4e00-\u9fff]/.test(text);
  return (
    <>
      <span className="sr">{text}</span>
      <motion.span aria-hidden="true" key={text} initial="hidden" animate="shown" variants={{ shown: { transition: { staggerChildren: chinese ? 0.04 : 0.07 } } }}>
        {(chinese ? [...text] : text.split(/(?<= )/)).map((part, i) => (
          <motion.span
            key={i}
            className="word"
            variants={{ hidden: { opacity: 0, y: "0.7em", rotate: 8 }, shown: { opacity: 1, y: 0, rotate: 0, transition: { type: "spring", stiffness: 380, damping: 15 } } }}
          >
            {part}
          </motion.span>
        ))}
      </motion.span>
    </>
  );
}
