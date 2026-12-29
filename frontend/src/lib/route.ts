import { useSyncExternalStore } from "react";

/** The page address, kept after the #, so that Back and Forward work without a server. */
const read = () => location.hash.replace(/^#\/?/, "").replace(/\/+$/, "");
const watch = (changed: () => void) => {
  addEventListener("hashchange", changed);
  return () => removeEventListener("hashchange", changed);
};

/** ["mock", "16", "2"] for #/mock/16/2. The home page is []. */
export function useRoute(): string[] {
  const path = useSyncExternalStore(watch, read);
  return path ? path.split("/").map(decodeURIComponent) : [];
}

export const href = (...parts: (string | number)[]) => `#/${parts.map((p) => encodeURIComponent(p)).join("/")}`;

export function go(...parts: (string | number)[]): void {
  location.hash = href(...parts);
}

/** Leaves no step in the history, for pages that nobody should come Back to. */
export function swap(...parts: (string | number)[]): void {
  location.replace(href(...parts));
}
