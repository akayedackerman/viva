import type { Talk } from "../types";

/** Why the sign-up window opens: a free minute is over, or this needs a profile. */
export type Why = "trial_over" | "profile_needed";

/** The server's name for a spoken test, as made by talk_name in app/trial.py. */
export function talkName({ mode, about, book, test }: Pick<Talk, "mode" | "about" | "book" | "test">): string {
  if (mode === "mock") return `mock-${book}-${test}-speaking`;
  return about ? `${mode}-${about}` : `speaking-${mode}`;
}

const NAME = "viva-gate";

/** Called where the server says no. The app answers by opening the sign-up window. */
export const refused = (why: Why): boolean => dispatchEvent(new CustomEvent<Why>(NAME, { detail: why }));
export function onRefused(act: (why: Why) => void): () => void {
  const hear = (e: Event) => act((e as CustomEvent<Why>).detail);
  addEventListener(NAME, hear);
  return () => removeEventListener(NAME, hear);
}
