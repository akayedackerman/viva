/** Line icons, drawn on a 24 by 24 grid. */
const PATHS = {
  home: "M4 11 12 4l8 7M6 10v9h4v-5h4v5h4v-9",
  mock: "M3 5h18v11H3zM9 20h6M12 16v4M7 9h6M7 12h10",
  speaking: "M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6",
  lips: "M3 11c2.5-3 5-5 6.5-5 1 0 1.7.8 2.5.8S13.5 6 14.5 6C16 6 18.5 8 21 11c-2.5 4.500-5.5 7-9 7s-6.5-2.5-9-7zM3 11c3 .5 5.5 1.2 9 1.2s6-.7 9-1.2",
  listening: "M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z",
  reading: "M12 6c-2-1.6-5-2-8-2v14c3 0 6 .4 8 2 2-1.6 5-2 8-2V4c-3 0-6 .4-8 2zM12 6v14",
  writing: "M4 20l1-5L16 4l4 4L9 19zM13 7l4 4M14 20h6",
  interviews: "M4 8h16v11H4zM9 8V5h6v3M4 13h16M12 12v2",
  hello: "M4 5h16v11H11l-5 4v-4H4zM8 9h8M8 12h5",
  notebook: "M6 3h13v18H6zM6 7H4M6 12H4M6 17H4M10 8h5M10 12h5",
  progress: "M4 20V4M4 20h16M8 16l4-5 3 3 5-7",
  results: "M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h5",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.4 9.4a2.7 2.7 0 1 1 3.9 2.5c-.9.5-1.3 1-1.3 2M12 17.2v.1",
  profile: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5",
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6 6 18",
  flag: "M6 21V4h11l-2 4 2 4H6",
  next: "M9 5l7 7-7 7",
  back: "M15 5l-7 7 7 7",
  play: "M8 5l11 7-11 7z",
  pause: "M8 5v14M16 5v14",
  sound: "M4 10v4h4l5 4V6L8 10zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11",
  mute: "M4 10v4h4l5 4V6L8 10zM17 10l4 4M21 10l-4 4",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  flame: "M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 1-3-1-5 1-9z",
  shield: "M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z",
  lock: "M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3",
  check: "M5 13l4 4L19 7",
  plus: "M12 5v14M5 12h14",
  shuffle: "M4 7h3l9 10h4M4 17h3l2.5-3M14 9l2-2h4M18 5l2 2-2 2M18 15l2 2-2 2",
  repeat: "M5 11a7 7 0 0 1 12-4l2 2M19 5v4h-4M19 13a7 7 0 0 1-12 4l-2-2M5 19v-4h4",
  bin: "M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5",
  star: "M12 4l2.5 5 5.5.8-4 3.9 1 5.5-5-2.6-5 2.6 1-5.5-4-3.9 5.5-.8z",
  target: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01",
  sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4",
  moon: "M19 14a8 8 0 0 1-9-9 8 8 0 1 0 9 9z",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
  sparkle: "M12 4l1.8 6.2L20 12l-6.2 1.8L12 20l-1.8-6.2L4 12l6.2-1.8z",
  text: "M4 19 9 5l5 14M6 14h6M15 19l3-8 3 8M16 16.5h4",
  briefcase: "M4 8h16v11H4zM9 8V5h6v3M4 13h16",
  brackets: "M9 7l-5 5 5 5M15 7l5 5-5 5",
  cap: "M3 9l9-5 9 5-9 5zM7 11v5c3 2 7 2 10 0v-5M21 9v6",
  medal: "M12 15a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM9 14l-2 7 5-2.5L17 21l-2-7",
  passport: "M6 3h12v18H6zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM9 17h6",
  bell: "M5 17h14l-2-3v-4a5 5 0 0 0-10 0v4zM10 20h4M12 3v2",
  people: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c.5-3.5 3-5 6-5s5.5 1.5 6 5M16 5a3 3 0 0 1 0 6M18 15c2 .6 3 2.4 3 5",
  podium: "M5 9h14l-2 11H7zM12 9V5a2 2 0 0 1 3-1.7M9 13h6",
  badge: "M6 6h12v15H6zM10 3h4v5h-4zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9 18c.5-1.5 1.500-2 3-2s2.5.5 3 2",
  chip: "M7 7h10v10H7zM10 10h4v4h-4zM9 7V4M15 7V4M9 20v-3M15 20v-3M7 9H4M7 15H4M20 9h-3M20 15h-3",
} as const;

export type IconName = keyof typeof PATHS;
export const isIcon = (name: string): name is IconName => name in PATHS;

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
