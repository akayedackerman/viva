import { useEffect, useMemo, useRef } from "react";
import { effect } from "../lib/effects";
import { drawnSpeech, ribbon } from "../lib/ribbon";
import type { Level } from "../lib/sound";

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A finished recording. */
export function StillLine({ levels, height }: { levels: number[]; height: number }) {
  const path = useMemo(() => ribbon(levels, 1200, height), [levels, height]);
  return (
    <svg className="voice" viewBox={`0 0 1200 ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

const POINTS = 130;
const EVERY_MS = 60;

/** Sound as it happens, moving from right to left. */
export function LiveLine({ level, tone, height = 120 }: { level: Level; tone: "me" | "other" | "idle"; height?: number }) {
  const path = useRef<SVGPathElement>(null);
  useEffect(() => {
    const line = new Array<number>(POINTS).fill(0);
    const still = calm();
    const step = 1200 / (POINTS - 2);
    let last = performance.now();
    let frame = requestAnimationFrame(function draw(now) {
      const due = Math.min(POINTS, Math.floor((now - last) / EVERY_MS));
      if (due > 0) {
        last += due * EVERY_MS;
        if (now - last > EVERY_MS) last = now;
        for (let i = 0; i < due; i++) {
          line.shift();
          line.push((line[line.length - 1] ?? 0) * 0.35 + level.current * 0.65);
        }
        path.current?.setAttribute("d", ribbon(line, 1200 + step, height));
      }
      if (!still) path.current?.setAttribute("transform", `translate(${(-step * Math.min(1, (now - last) / EVERY_MS)).toFixed(1)} 0)`);
      frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, [level, height]);
  return (
    <svg className={`voice ${tone}`} viewBox={`0 0 1200 ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <path ref={path} d={ribbon([0, 0], 1200, height)} />
    </svg>
  );
}

const HERO = drawnSpeech(150, 7, [[0.2, 0.235], [0.52, 0.58], [0.81, 0.83]]);

/** The home page line. It ripples by itself, swells under the pointer, and rings like a string when clicked. */
export function HeroLine() {
  const path = useRef<SVGPathElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (calm()) return;
    let frame = 0;
    let at = 0.5;
    let wanted = 0;
    let swell = 0;
    let plucks: { at: number; time: number }[] = [];
    const draw = (now: number) => {
      swell += (wanted - swell) * 0.09;
      plucks = plucks.filter((p) => now - p.time < 1800);
      const line = HERO.map((v, i) => {
        const near = Math.exp(-(((i / HERO.length - at) / 0.07) ** 2)) * swell;
        let ring = 0;
        for (const p of plucks) {
          const age = (now - p.time) / 1000;
          const gap = Math.abs(i / HERO.length - p.at) - age * 0.7; // a wave running outwards
          ring += Math.exp(-((gap / 0.05) ** 2)) * Math.max(0, 1 - age / 1.8);
        }
        const ripple = v < 0.05 ? 0 : 0.13 * Math.sin(now * 0.0022 + i * 0.21) + 0.05 * Math.sin(now * 0.006 - i * 0.5);
        return Math.max(0.03, v * (1 + ripple) + near * (0.35 + 0.3 * Math.sin(now * 0.012 + i * 0.9)) * (1 - v) + ring * 0.7);
      });
      path.current?.setAttribute("d", ribbon(line, 1200, 150));
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    const move = (e: PointerEvent) => {
      const box = svg.current?.getBoundingClientRect();
      if (!box) return;
      at = (e.clientX - box.left) / box.width;
      wanted = e.clientY > box.top - 60 && e.clientY < box.bottom + 60 ? 1 : 0;
    };
    const pluck = (e: PointerEvent) => {
      const box = svg.current?.getBoundingClientRect();
      if (!box || e.clientY < box.top || e.clientY > box.bottom) return;
      plucks.push({ at: (e.clientX - box.left) / box.width, time: performance.now() });
      effect("pluck");
    };
    addEventListener("pointermove", move, { passive: true });
    addEventListener("pointerdown", pluck);
    return () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerdown", pluck);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <svg ref={svg} className="voice" viewBox="0 0 1200 150" preserveAspectRatio="none" aria-hidden="true">
      <path ref={path} d={ribbon(HERO, 1200, 150)} />
    </svg>
  );
}
