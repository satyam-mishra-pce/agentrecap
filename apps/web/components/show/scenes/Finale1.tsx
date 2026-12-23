"use client";

import gsap from "gsap";
import { Actor } from "@/components/Actor";
import { AGENT } from "@/lib/cast";
import { posterPaper } from "@/lib/poster";
import { INK, hear } from "../kit";
import type { Take } from "../variants";
import { FinaleStage, type FinaleExtra, type Staging } from "./FinaleStage";

const SUIT = "#ffd21f";
const GROUND = "#cfe9ff";
/** Points down each edge of the opening. */
const STEPS = 22;

/** The Agent who has been hosting all night was a suit. The zip runs the height of the screen. */
const zip: Staging = {
  className: "scene finale finale--1",
  Curtain: ({ data, cue }) => {
    const [bg, ink] = posterPaper(data.character, 1);
    return (
      <div className="zip" aria-hidden="true">
        <div className="zip__inside" style={{ background: bg, color: ink }}>
          <div className="zip__who">
            <Actor member={data.character} mood="wide" />
          </div>
        </div>
        {["left", "right"].map((half) => (
          <div key={half} className={`zip__half zip__half--${half}`}>
            <p className="zip__cue">{cue}</p>
            <div className="zip__suit">
              <Actor member={AGENT} />
            </div>
          </div>
        ))}
        <svg className="zip__teeth">
          <path data-edge="" />
          <path data-edge="" />
          <path data-tooth="" />
          <path data-tooth="" />
        </svg>
        <svg className="zip__tab" viewBox="0 0 60 120" overflow="visible">
          <path fill="#ff3b30" d="M12 0h36l-6 34H18z" />
          <path fill="none" stroke="#ff3b30" strokeWidth="11" d="M22 34h16l7 62a15 15 0 0 1-30 0z" />
        </svg>
      </div>
    );
  },
  unmask(tl, el) {
    const w = el.clientWidth;
    const h = el.clientHeight;
    const $ = <T extends Element>(name: string) => el.querySelector<T>(name)!;
    const [left, right, tab] = [$<HTMLElement>(".zip__half--left"), $<HTMLElement>(".zip__half--right"), $<SVGElement>(".zip__tab")];
    const lines = Array.from(el.querySelectorAll<SVGPathElement>(".zip__teeth path"));
    // `down` is where the slider is, `wide` is how far the top has fallen open.
    const run = { down: 0.02, wide: 0, shake: 0 };
    const draw = () => {
      const y = run.down * h;
      const edge = Array.from({ length: STEPS + 1 }, (_, i) => {
        const at = (i / STEPS) * h;
        const open = at < y ? (1 - at / y) ** 1.35 * run.wide * w : 0;
        return [open + Math.sin(i * 0.9 + run.down * 14) * Math.min(6, open * 0.05), at] as const;
      });
      const x = w / 2 + run.shake;
      const side = (s: 1 | -1) => edge.map(([o, at]) => `${(x + s * o).toFixed(1)}px ${at.toFixed(1)}px`).join(",");
      left.style.clipPath = `polygon(0 0,${side(-1)},0 100%)`;
      right.style.clipPath = `polygon(100% 0,${side(1)},100% 100%)`;
      ([-1, 1, -1, 1] as const).forEach((s, i) => lines[i]!.setAttribute("d", `M${edge.map(([o, at]) => `${(x + s * (o + (i > 1 ? 5 : 0))).toFixed(1)} ${at.toFixed(1)}`).join("L")}`));
      tab.style.transform = `translate3d(${x - 30}px, ${y - 8}px, 0) rotate(${Math.sin(run.down * 26) * 11}deg)`;
    };
    draw();
    const who = $<HTMLElement>(".zip__who");
    const inside = $<HTMLElement>(".zip__inside");

    tl.fromTo(".zip__suit > svg", { yPercent: 70 }, { yPercent: 0, duration: 0.75, ease: "elastic.out(1, 0.65)" }, 0)
      .fromTo(".zip__cue", { yPercent: 80, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 0.6, ease: "elastic.out(1, 0.6)" }, 0.2)
      .fromTo(who, { scale: 0.86 }, { scale: 0.86, duration: 0.01 }, 0)
      .fromTo(tab, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.1 }, 0.55)
      // It sticks once, on the way over the eyes, the way zips do.
      .to(run, { down: 0.42, wide: 0.055, duration: 0.55, ease: "power2.in", onUpdate: draw }, 0.85)
      .to(run, { keyframes: { shake: [0, -9, 8, -7, 6, 0] }, duration: 0.42, ease: "none", onUpdate: draw }, 1.42)
      .to(run, { down: 1.06, wide: 0.17, duration: 0.5, ease: "power3.in", onUpdate: draw }, 1.86)
      .to(who, { scale: 0.92, duration: 0.5, ease: "power2.out" }, 1.95)
      .to(run, { down: 5, wide: 0.78, duration: 0.6, ease: "power2.in", onUpdate: draw }, 2.5)
      .set([left, right, tab, ".zip__teeth"], { autoAlpha: 0 }, 3.12)
      // Out, and glad of the air.
      .to(who, { scaleX: 1.14, scaleY: 0.76, duration: 0.16, ease: "power2.out" }, 2.86)
      .to(who, { scaleX: 1, scaleY: 1, duration: 0.8, ease: "elastic.out(1, 0.38)" }, 3.02);

    // Their world shrinks until it is the poster.
    const frame = $<HTMLElement>(".finale__card").getBoundingClientRect();
    const star = $<HTMLElement>(".card__star").getBoundingClientRect();
    const from = who.getBoundingClientRect();
    const size = who.offsetWidth;
    const radius = frame.width * 0.06;
    tl.fromTo(inside, { clipPath: "inset(0px 0px 0px 0px round 0px)" }, { clipPath: `inset(${frame.top}px ${w - frame.right}px ${h - frame.bottom}px ${frame.left}px round ${radius}px)`, duration: 0.62, ease: "power4.inOut" }, 3.55)
      .to(who, { x: star.left + star.width / 2 - (from.left + from.width / 2), y: star.top + star.height - (who.offsetTop + who.offsetHeight), scale: star.width / size, duration: 0.62, ease: "power4.inOut" }, 3.55)
      .set(".zip", { display: "none" }, 4.2);
    hear(tl, "boing", 0.05);
    hear(tl, "zip1", 0.86);
    hear(tl, "stuck", 1.42);
    hear(tl, "zip2", 1.86);
    hear(tl, "whoosh", 2.5);
    hear(tl, "hop", 3);
    hear(tl, "swish", 3.7);
    return 4.18;
  },
  arrive(tl, _el, at, star, reveal) {
    if (reveal) tl.set(".finale__card", { autoAlpha: 0 }, 0).set(".finale__card", { autoAlpha: 1 }, at);
    else tl.fromTo(".finale__card", { scale: 0, rotate: 14 }, { scale: 1, rotate: 0, duration: 1.1, ease: "elastic.out(1, 0.65)" }, 0);
    const go = reveal ? at : 0.25;
    tl.fromTo(".finale__card", { scaleY: 1 }, { keyframes: { scaleY: [1, 0.95, 1.025, 1] }, transformOrigin: "50% 100%", duration: 0.5, ease: "none" }, go + 0.12)
      // The slab slams up from the bottom edge and the name comes with it.
      .fromTo(".card--1 .card__slab", { yPercent: 118 }, { yPercent: 0, duration: 0.42, ease: "power4.out" }, go)
      .fromTo(".card__line", { yPercent: 160, scaleX: 0.7 }, { yPercent: 0, scaleX: 1, transformOrigin: "0% 50%", duration: 0.75, ease: "elastic.out(1, 0.6)", stagger: 0.09 }, go + 0.1)
      .fromTo(".card__sign", { yPercent: -260 }, { yPercent: 0, duration: 0.55, ease: "back.out(1.9)" }, go + 0.3)
      .fromTo(".card__roast", { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: "power3.out" }, go + 0.42)
      .fromTo(".card__stats > div", { scale: 0 }, { scale: 1, transformOrigin: "0% 100%", duration: 0.55, ease: "back.out(2.2)", stagger: 0.07 }, go + 0.5)
      .call(() => star.current?.mood("sly"), [], go + 0.7)
      .call(() => star.current?.mood("rest"), [], go + 2)
      .fromTo(".finale__side", { autoAlpha: 0, x: -50 }, { autoAlpha: 1, x: 0, duration: 0.8, ease: "elastic.out(1, 0.75)" }, go + 0.65);
    hear(tl, "bang", go, { duck: 0.2 });
    hear(tl, "swish", go + 0.3);
    hear(tl, "sparkle", go + 0.5);
  },
};

export const finale1: Take<FinaleExtra> = {
  color: ({ reveal, reduced }) => (reveal && !reduced ? SUIT : GROUND),
  ink: () => INK,
  hold: () => Infinity,
  said: () => null,
  View: function Zip(props) {
    return <FinaleStage {...props} staging={zip} />;
  },
};
