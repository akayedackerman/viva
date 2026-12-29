import { memo } from "react";
import { drawnSpeech, ribbon } from "../lib/ribbon";

const WAVES = [3, 19, 41].map((seed) => {
  const half = drawnSpeech(26, seed, []);
  return ribbon([...half, ...half, half[0]!], 2400, 260); // two equal halves, so the loop has no seam
});

/** Slow voice lines behind every page. They only slide, which the graphics card does by itself. */
export const Drift = memo(function Drift() {
  return (
    <div className="drift" aria-hidden="true">
      {WAVES.map((d, i) => (
        <svg key={i} viewBox="0 0 2400 260" preserveAspectRatio="none"><path d={d} /></svg>
      ))}
    </div>
  );
});
