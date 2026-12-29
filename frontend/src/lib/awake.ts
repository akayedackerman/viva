import { useEffect, useRef } from "react";

const TICK_MS = 1000;
/** A page in the background still gets a turn every minute, so a longer gap means that the computer slept. */
export const SLEPT_MS = 90_000;

/** Calls back when the computer has woken up, so that nothing speaks or counts before the learner is ready. */
export function useWake(woke: () => void) {
  const call = useRef(woke);
  call.current = woke;
  useEffect(() => {
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      if (now - last > SLEPT_MS) call.current();
      last = now;
    }, TICK_MS);
    return () => clearInterval(timer);
  }, []);
}
