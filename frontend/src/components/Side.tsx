import { motion } from "motion/react";
import { useEffect, useId, useRef } from "react";
import { type Key, useText } from "../i18n";
import { useApp } from "../lib/app";
import { curve, edge, REACH, type Ring, RING_S } from "../lib/edge";
import { effect } from "../lib/effects";
import { Avatar } from "./Avatar";
import { Buddy } from "./Buddy";
import { spring } from "./Fun";
import { Icon, type IconName } from "./Icon";
import { Meter } from "./Pieces";
import { calm } from "./VoiceLine";

type Item = [path: string, name: Key, icon: IconName];
/** Every section has its own colour, in the menu and along the edge. */
type Hue = "coral" | "teal" | "sky" | "gold";
const GROUPS: [Key | null, Hue, Item[]][] = [
  [null, "coral", [["", "navHome", "home"], ["mock", "navMock", "mock"]]],
  ["navPractice", "teal", [["speaking", "speaking", "speaking"], ["pronunciation", "navPronunciation", "lips"], ["listening", "listening", "listening"], ["reading", "reading", "reading"], ["writing", "writing", "writing"]]],
  ["navWork", "sky", [["interviews", "navInterviews", "interviews"], ["introductions", "navIntroductions", "hello"]]],
  ["navLearning", "gold", [["notebook", "navNotebook", "notebook"], ["progress", "navProgress", "progress"], ["results", "navResults", "results"]]],
];
const MARK = "M8 32C13 32 13 24 18 24S23 12 29 12 33 27 38 27 42 20 46 20 51 32 56 32C51 32 50 44 46 44S42 37 38 37 35 52 29 52 23 40 18 40 13 32 8 32Z";

/** The edge between the menu and the page. It swells at the open page, follows the pointer, and rings when a link is clicked. */
function Edge({ page }: { page: string }) {
  const id = useId();
  const svg = useRef<SVGSVGElement>(null);
  const measure = useRef(() => {});
  useEffect(() => {
    const box = svg.current;
    const side = box?.parentElement;
    if (!box || !side) return;
    const line = box.querySelector("path")!;
    const colours = box.querySelector("linearGradient")!;
    const still = calm();
    let height = 0;
    let on = { y: 0, wanted: 0, speed: 0, loud: 0 };
    let hand = { y: 0, loud: 0, wanted: 0 };
    let rings: (Ring & { from: number })[] = [];
    let frame = 0;
    let last = performance.now();

    const draw = (now: number) => {
      const passed = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (height) {
        on.speed += ((on.wanted - on.y) * 190 - on.speed * 17) * passed; // a spring
        on.y += on.speed * passed;
        hand.loud += (hand.wanted - hand.loud) * Math.min(1, passed * 9);
        rings = rings.map((r) => ({ ...r, age: (now - r.from) / 1000 })).filter((r) => r.age < RING_S);
        line.setAttribute("d", `${curve(edge(height, still ? 0 : now / 1000, on, hand, rings))}V${height}H0V0Z`);
      }
      if (!still) frame = requestAnimationFrame(draw);
    };
    measure.current = () => {
      const top = side.getBoundingClientRect().top;
      const middle = (e: Element) => {
        const r = e.getBoundingClientRect();
        return r.top + r.height / 2 - top;
      };
      const first = !height;
      height = side.clientHeight;
      const open = side.querySelector("[aria-current=page]");
      on.loud = open ? 1 : 0;
      if (open) on.wanted = middle(open);
      if (first || still) on = { ...on, y: on.wanted, speed: 0 };
      colours.setAttribute("y2", String(height || 1));
      side.querySelectorAll(".nav-group").forEach((g, i) => colours.children[i]?.setAttribute("offset", String(Math.min(1, Math.max(0, middle(g) / (height || 1))))));
      if (still) draw(performance.now());
    };
    const move = (e: PointerEvent) => {
      hand = { ...hand, y: e.clientY - side.getBoundingClientRect().top, wanted: 1 };
    };
    const leave = () => void (hand.wanted = 0);
    const press = (e: PointerEvent) => {
      if (!(e.target as Element).closest("nav a, .help-link")) return;
      effect("pluck");
      if (!still) rings.push({ y: e.clientY - side.getBoundingClientRect().top, age: 0, from: performance.now() });
    };
    const again = () => measure.current();
    const sizes = new ResizeObserver(again);
    const list = side.querySelector("nav");
    sizes.observe(side);
    if (list) sizes.observe(list);
    list?.addEventListener("scroll", again, { passive: true });
    side.addEventListener("pointerdown", press);
    if (!still) {
      side.addEventListener("pointermove", move, { passive: true });
      side.addEventListener("pointerleave", leave);
      frame = requestAnimationFrame(draw);
    }
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      list?.removeEventListener("scroll", again);
      side.removeEventListener("pointerdown", press);
      side.removeEventListener("pointermove", move);
      side.removeEventListener("pointerleave", leave);
    };
  }, []);
  useEffect(() => measure.current(), [page]);
  return (
    <svg ref={svg} className="edge" width={REACH + 4} aria-hidden="true">
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="1">
        {GROUPS.map(([, hue]) => <stop key={hue} style={{ stopColor: `var(--${hue})` }} />)}
      </linearGradient>
      <path fill={`url(#${id})`} />
    </svg>
  );
}

function Links({ page, place }: { page: string; place: string }) {
  const { t } = useText();
  const { progress } = useApp();
  let nth = 0;
  return (
    <nav aria-label={t("sections")}>
      {GROUPS.map(([title, hue, items]) => (
        <div key={title ?? "top"} className={`nav-group ${hue}`}>
          {title && <p>{t(title)}</p>}
          <ul>
            {items.map(([path, name, icon]) => (
              <motion.li key={path} initial={calm() ? false : { x: -46, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ ...spring, stiffness: 260, delay: nth++ * 0.035 }}>
                <a href={`#/${path}`} data-icon={icon} aria-current={page === path ? "page" : undefined}>
                  {page === path && <motion.i layoutId={`nav-${place}`} className="nav-on" transition={{ ...spring, damping: 22 }} />}
                  <span className="nav-icon"><Icon name={icon} /></span>
                  <span className="nav-name">{t(name)}</span>
                  {path === "notebook" && !!progress?.cards_due && <em aria-label={t("cardsDue", { n: progress.cards_due })}>{progress.cards_due}</em>}
                </a>
              </motion.li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Who({ page }: { page: string }) {
  const { t, pick } = useText();
  const { me, progress } = useApp();
  if (!me || !progress) return null;
  if (!me.profile)
    return (
      <div className="who guest">
        <Buddy mood="hello" size={66} />
        <p><b>{t("guest")}</b><small>{t("guestCard")}</small></p>
        <div>
          <a className="cta" href="#/sign-up">{t("signUp")}</a>
          <a className="link" href="#/sign-in">{t("signIn")}</a>
        </div>
      </div>
    );
  const title = progress.ranks.find((r) => r.level === progress.prefs.title) ?? progress.rank;
  const span = progress.level_to - progress.level_from;
  return (
    <a className="who" href="#/profile" aria-current={page === "profile" ? "page" : undefined}>
      <Avatar name={progress.prefs.avatar} rank={progress.prefs.title} size={52} />
      <span>
        <b>{me.profile.username}</b>
        <small>{pick(title.name)}{t("comma")}{t("levelN", { n: progress.level })}</small>
        <Meter share={span ? (progress.xp - progress.level_from) / span : 1} />
      </span>
    </a>
  );
}

/** What the side menu holds. `place` keeps the menu and the phone drawer apart. Help stays in view
    at the bottom, because people look for it when they are stuck. */
export function Side({ page, place }: { page: string; place: "menu" | "drawer" }) {
  const { t } = useText();
  return (
    <>
      <a className="brand" href="#/">
        <svg className="logo" viewBox="0 0 64 64" width="38" height="38" aria-hidden="true"><path d={MARK} /></svg>
        Viva 开口
      </a>
      <Links page={page} place={place} />
      <a className="help-link" href="#/help" data-icon="help" aria-current={page === "help" ? "page" : undefined}>
        <span className="nav-icon"><Icon name="help" /></span> {t("navHelp")}
      </a>
      <Who page={page} />
      <Edge page={page} />
    </>
  );
}
