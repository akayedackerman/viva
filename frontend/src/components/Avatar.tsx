import { type ReactNode, useId } from "react";

/** Profile pictures, drawn on a 64 by 64 grid. The second value is the background. */
const eyes = (y: number, gap = 10, colour = "#26323a") => (
  <>
    <circle cx={32 - gap} cy={y} r="2.8" fill={colour} />
    <circle cx={32 + gap} cy={y} r="2.8" fill={colour} />
  </>
);
const smile = (y: number, colour = "#26323a") => <path d={`M27 ${y}q5 5 10 0`} fill="none" stroke={colour} strokeWidth="2.2" strokeLinecap="round" />;

const PICTURES: Record<string, [ReactNode, string]> = {
  fox: [<><path d="M12 12l12 9h16l12-9-2 24L32 54 14 36z" fill="#e8743b" /><path d="M14 36l12-2 6 8 6-8 12 2-18 18z" fill="#fff3e6" />{eyes(31)}<path d="M29 42h6l-3 4z" fill="#26323a" /></>, "#ffd9b8"],
  panda: [<><circle cx="16" cy="17" r="8" fill="#26323a" /><circle cx="48" cy="17" r="8" fill="#26323a" /><circle cx="32" cy="34" r="20" fill="#fff" /><ellipse cx="23" cy="32" rx="5.5" ry="7" fill="#26323a" transform="rotate(20 23 32)" /><ellipse cx="41" cy="32" rx="5.5" ry="7" fill="#26323a" transform="rotate(-20 41 32)" />{eyes(32, 9, "#fff")}<ellipse cx="32" cy="41" rx="3.5" ry="2.5" fill="#26323a" />{smile(45)}</>, "#bfe3cf"],
  cat: [<><path d="M13 10l12 10h14l12-10v26a19 19 0 0 1-38 0z" fill="#7f8ea3" /><path d="M17 17l6 6-6 4zM47 17l-6 6 6 4z" fill="#f2b8c0" />{eyes(33)}<path d="M30 40h4l-2 3z" fill="#f2b8c0" /><path d="M12 38h9M12 43l9-2M52 38h-9M52 43l-9-2" stroke="#fff" strokeWidth="1.6" />{smile(45)}</>, "#dfe5f0"],
  whale: [<><path d="M8 34c0-12 11-18 24-18 14 0 20 9 20 19 5 0 6-5 5-9 4 6 4 18-8 19-4 4-10 5-17 5C16 50 8 44 8 34z" fill="#3f7fb8" /><path d="M10 40c6 3 24 5 38 3-4 6-10 7-16 7-11 0-19-4-22-10z" fill="#d6ecfb" /><circle cx="19" cy="33" r="2.6" fill="#10222e" /><path d="M30 14c0-4-3-6-6-6M30 14c0-4 3-6 6-6" stroke="#3f7fb8" strokeWidth="2.5" fill="none" strokeLinecap="round" /></>, "#c4e4f7"],
  tiger: [<><circle cx="16" cy="18" r="7" fill="#f0a030" /><circle cx="48" cy="18" r="7" fill="#f0a030" /><circle cx="32" cy="34" r="20" fill="#f0a030" /><ellipse cx="32" cy="43" rx="11" ry="8" fill="#fff6e6" /><path d="M32 14v8M26 15l2 6M38 15l-2 6M12 31l7 2M12 38l7 0M52 31l-7 2M52 38l-7 0" stroke="#26323a" strokeWidth="2.6" strokeLinecap="round" />{eyes(32)}<path d="M29 38h6l-3 4z" fill="#26323a" />{smile(45)}</>, "#ffe6b0"],
  rabbit: [<><ellipse cx="24" cy="16" rx="5" ry="14" fill="#fff" /><ellipse cx="40" cy="16" rx="5" ry="14" fill="#fff" /><ellipse cx="24" cy="17" rx="2.2" ry="9" fill="#f6b6c4" /><ellipse cx="40" cy="17" rx="2.2" ry="9" fill="#f6b6c4" /><circle cx="32" cy="40" r="17" fill="#fff" />{eyes(37, 8)}<circle cx="22" cy="44" r="3" fill="#fbd3dc" /><circle cx="42" cy="44" r="3" fill="#fbd3dc" /><path d="M30 42h4l-2 2.500z" fill="#e58a9c" />{smile(46)}</>, "#e6d5f5"],
  penguin: [<><path d="M32 8c13 0 19 11 19 25s-7 23-19 23-19-9-19-23S19 8 32 8z" fill="#2c3e57" /><path d="M32 20c4-5 13-3 13 6 0 5-2 7-2 13 0 9-5 14-11 14s-11-5-11-14c0-6-2-8-2-13 0-9 9-11 13-6z" fill="#fff" />{eyes(29, 7)}<path d="M27 34h10l-5 6z" fill="#f0a030" /></>, "#cfe9f5"],
  koala: [<><circle cx="13" cy="24" r="10" fill="#93a1ad" /><circle cx="51" cy="24" r="10" fill="#93a1ad" /><circle cx="13" cy="24" r="5" fill="#dfe5ea" /><circle cx="51" cy="24" r="5" fill="#dfe5ea" /><circle cx="32" cy="34" r="19" fill="#a9b6c1" />{eyes(31, 11)}<ellipse cx="32" cy="37" rx="5" ry="7.5" fill="#33404b" />{smile(47)}</>, "#d7ecd0"],
  robot: [<><path d="M32 6v8" stroke="#52606d" strokeWidth="3" /><circle cx="32" cy="7" r="3.5" fill="#e8574a" /><rect x="12" y="14" width="40" height="34" rx="9" fill="#6fb7c9" /><rect x="17" y="21" width="30" height="15" rx="7" fill="#16323c" /><circle cx="25" cy="28.5" r="3.3" fill="#8ff0dc" /><circle cx="39" cy="28.5" r="3.3" fill="#8ff0dc" /><path d="M25 42h14" stroke="#16323c" strokeWidth="3" strokeLinecap="round" strokeDasharray="1 5" /><path d="M8 26v10M56 26v10" stroke="#52606d" strokeWidth="4" strokeLinecap="round" /></>, "#e4eef2"],
  rocket: [<><path d="M32 6c9 7 12 17 12 27l-4 9H24l-4-9C20 23 23 13 32 6z" fill="#fff" /><path d="M32 6c4 3 7 7 9 12H23c2-5 5-9 9-12z" fill="#e8574a" /><circle cx="32" cy="27" r="5" fill="#4f9ec4" /><path d="M20 32l-8 9 1 7 9-6zM44 32l8 9-1 7-9-6z" fill="#e8574a" /><path d="M26 44h12l-6 14z" fill="#f7b633" /></>, "#3c4f86"],
  leaf: [<><path d="M12 50C8 24 26 10 54 10c2 28-12 44-38 40" fill="#4f9d5d" /><path d="M10 56c6-14 16-24 32-32M26 38V26M33 32h11" stroke="#e5f4dd" strokeWidth="2.6" fill="none" strokeLinecap="round" /></>, "#e3f2cf"],
  star: [<><path d="M32 7l7.5 15.5 17 2.4-12.3 12 3 17L32 45.8 16.8 54l3-17L7.5 25l17-2.400z" fill="#f7b633" />{eyes(30, 6)}{smile(35)}</>, "#4a3f7a"],
  // for ranks
  seed: [<><path d="M10 48h44" stroke="#8a6642" strokeWidth="5" strokeLinecap="round" /><path d="M32 47V28" stroke="#4f9d5d" strokeWidth="4" strokeLinecap="round" /><path d="M32 32C20 34 14 26 14 17c11 0 18 5 18 15zM32 28c0-9 6-14 17-14 0 9-6 15-17 14z" fill="#6cbf72" /></>, "#f3e8d2"],
  compass: [<><circle cx="32" cy="32" r="22" fill="#fff" stroke="#8c6a3a" strokeWidth="5" /><path d="M42 20l-6 16-14 8 6-16z" fill="#e8574a" /><path d="M36 36l-14 8 6-16z" fill="#37506b" /><circle cx="32" cy="32" r="2.5" fill="#fff" /></>, "#f6dfb4"],
  wave: [<><path d="M6 42c8 0 9-22 22-22 10 0 13 8 10 13-2-4-8-5-10 0-3 7 6 12 14 12 8 0 12-3 16-3v12H6z" fill="#2f86b5" /><path d="M6 48c10 0 14 4 24 4s16-4 28-4v8H6z" fill="#8fd0e8" /></>, "#e0f3fa"],
  quill: [<><path d="M14 54c4-20 14-38 38-44-1 20-10 32-28 33" fill="#8b6fc0" /><path d="M12 56c6-16 14-26 28-36" stroke="#fff" strokeWidth="2.5" fill="none" strokeLinecap="round" /><path d="M10 56h26" stroke="#37304a" strokeWidth="3" strokeLinecap="round" /></>, "#ebe2f8"],
  bridge: [<><path d="M4 42h56" stroke="#b4553e" strokeWidth="5" /><path d="M18 14v38M46 14v38" stroke="#b4553e" strokeWidth="5" strokeLinecap="round" /><path d="M4 36C10 34 16 26 18 16c4 14 24 14 28 0 2 10 8 18 14 20M26 28v14M32 27v15M38 28v14" stroke="#b4553e" strokeWidth="2.4" fill="none" /><path d="M4 54h56" stroke="#79c0dc" strokeWidth="5" strokeDasharray="8 4" /></>, "#fbe4da"],
  spark: [<><path d="M36 5L14 36h14l-4 23 26-33H35z" fill="#f7b633" stroke="#c07b06" strokeWidth="2.4" strokeLinejoin="round" /></>, "#3a3f55"],
  torch: [<><path d="M26 32h12l-3 26h-6z" fill="#8a6642" /><path d="M22 28h20l-3 7H25z" fill="#d9a13d" /><path d="M32 4c3 8 11 10 11 18a11 11 0 0 1-22 0c0-4 2-6 4-9 1 3 3 4 4 4 1-4 0-8 3-13z" fill="#ef6a35" /><path d="M32 16c2 4 5 5 5 9a5 5 0 0 1-10 0c0-3 3-4 5-9z" fill="#ffd35c" /></>, "#2f3354"],
  owl: [<><path d="M12 12c6 4 10 4 20 4s14 0 20-4v24a20 20 0 0 1-40 0z" fill="#8d6a4a" /><circle cx="23" cy="29" r="9" fill="#fff" /><circle cx="41" cy="29" r="9" fill="#fff" /><circle cx="23" cy="29" r="4" fill="#26323a" /><circle cx="41" cy="29" r="4" fill="#26323a" /><path d="M29 35h6l-3 6z" fill="#f0a030" /><path d="M24 46q8 6 16 0" stroke="#f3dfc4" strokeWidth="3" fill="none" /></>, "#dbe7c9"],
  globe: [<><circle cx="32" cy="32" r="23" fill="#4f9ec4" /><path d="M20 14c8 2 10 8 4 12s-2 9-8 9c-5 0-7-3-7-3 0-8 5-15 11-18zM38 12c8 2 14 8 16 15-6 3-13-1-15-6s-3-6-1-9zM33 36c7-3 14 0 15 5s-6 11-13 13c-4-6-7-15-2-18z" fill="#7ccf8a" /></>, "#12304a"],
  crown: [<><path d="M10 48l-3-28 13 11L32 12l12 19 13-11-3 28z" fill="#f7b633" stroke="#b97a0b" strokeWidth="2.4" strokeLinejoin="round" /><path d="M12 53h40" stroke="#b97a0b" strokeWidth="5" strokeLinecap="round" /><circle cx="32" cy="38" r="4" fill="#d6455d" /><circle cx="19" cy="40" r="2.8" fill="#4f9ec4" /><circle cx="45" cy="40" r="2.8" fill="#4f9ec4" /></>, "#5b2745"],
  dragon: [<><path d="M10 12l12 9h20l12-9-3 14c3 14-6 28-19 32C19 54 10 40 13 26z" fill="#c9372c" /><path d="M22 21l3-11 5 11M34 21l5-11 3 11" fill="#f7b633" /><path d="M20 30l8 4M44 30l-8 4" stroke="#7b1712" strokeWidth="3" strokeLinecap="round" /><circle cx="25" cy="36" r="3" fill="#ffd35c" /><circle cx="39" cy="36" r="3" fill="#ffd35c" /><path d="M25 46h14l-3 6h-8z" fill="#f3dfc4" /><circle cx="29" cy="43" r="1.5" fill="#5b0e0a" /><circle cx="35" cy="43" r="1.5" fill="#5b0e0a" /></>, "#f8dc9a"],
};

/** `rank` is the level of the title in use: every ten levels the frame gains two more points. */
export function Avatar({ name, size = 44, rank = 1 }: { name: string; size?: number; rank?: number }) {
  const id = useId();
  const [picture, ground] = PICTURES[name] ?? PICTURES.fox!;
  const step = Math.floor(rank / 10);
  const points = step * 2 + 6;
  return (
    <span className={`avatar rank-${step}`} style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="-10 -10 84 84" width={size} height={size}>
        {step > 0 && (
          <g className="frame">
            <circle cx="32" cy="32" r="36" fill="none" strokeWidth="3" stroke="currentColor" />
            {Array.from({ length: points }, (_, i) => (
              <path key={i} d={step >= 5 ? "M32-10l4 7-4 4-4-4z" : "M32-8l3 5h-6z"} fill="currentColor" transform={`rotate(${(360 / points) * i} 32 32)`} />
            ))}
          </g>
        )}
        <clipPath id={id}><circle cx="32" cy="32" r="32" /></clipPath>
        <circle cx="32" cy="32" r="32" fill={ground} />
        <g clipPath={`url(#${id})`} transform="translate(5.8 5.8) scale(0.82)">{picture}</g>
      </svg>
    </span>
  );
}
