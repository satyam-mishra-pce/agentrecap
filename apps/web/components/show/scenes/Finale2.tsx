"use client";

import gsap from "gsap";
import { Actor } from "@/components/Actor";
import { AGENT, CAST } from "@/lib/cast";
import { INK, hear } from "../kit";
import type { Take } from "../variants";
import { FinaleStage, type FinaleExtra, type Staging } from "./FinaleStage";
import { scatter } from "./scatter";

const PIT = "#8ff0c4";
const GROUND = "#e2d6ff";

/** Where toy `i` of the heap lies: across as a share of the pit, up as a share of a toy, and how it fell. */
const lie = (i: number) => {
  const row = i < 5 ? 0 : i < 9 ? 1 : 2;
  const [first, across] = [[0, 5], [5, 4], [9, 3]][row]!;
  return { row, x: ((i - first! + 0.5) / across!) * (1 - row * 0.12) + row * 0.06, up: [0.02, 0.4, 0.74][row]!, turn: scatter(i, 4) * 38 };
};

/** Everybody is in the machine. It picks somebody up, thinks better of it, and goes back for you. */
const claw: Staging = {
  className: "scene finale finale--2",
  Curtain: ({ data, cue }) => {
    const others = CAST.filter((m) => m !== AGENT && m !== data.character);
    const heap = others.slice(1);
    const toy = (member: (typeof heap)[number], i: number) => {
      const { x, up, turn } = lie(i);
      return (
        <div key={member.id} className="claw__toy" style={{ left: `${x * 100}%`, bottom: `calc(var(--toy) * ${up - 0.16})`, rotate: `${turn}deg` }}>
          <Actor member={member} />
        </div>
      );
    };
    // The top of the heap is at the back, so the claw goes in behind the front row.
    return (
      <div className="claw" aria-hidden="true">
        <div className="claw__pit" style={{ background: PIT }}>
          <p className="claw__cue">{cue}</p>
          <div className="claw__heap">{heap.map((m, i) => (i >= 5 ? toy(m, i) : null))}</div>
        </div>
        <div className="claw__arm">
          <div className="claw__swing">
            <i className="claw__cable" />
            <div className="claw__catch claw__catch--no">
              <Actor member={others[0]!} mood="happy" />
            </div>
            <div className="claw__catch claw__catch--you">
              <Actor member={data.character} mood="wide" />
            </div>
            <svg className="claw__hand" viewBox="0 0 200 200" overflow="visible">
              {[1, -1].map((s) => (
                <g key={s} transform={`translate(100 40) scale(${s} 1)`}>
                  <path className="claw__finger" fill="none" stroke={INK} strokeWidth="19" strokeLinecap="round" strokeLinejoin="round" d="M6 4C74 18 104 62 96 112L62 146" />
                </g>
              ))}
              <path fill="#ff3b30" d="M58 0h84v34a42 30 0 0 1-84 0z" />
              <circle cx="100" cy="26" r="11" fill="#fff" />
            </svg>
          </div>
        </div>
        <div className="claw__front">
          <div className="claw__heap">{heap.map((m, i) => (i < 5 ? toy(m, i) : null))}</div>
        </div>
      </div>
    );
  },
  unmask(tl, el) {
    const w = el.clientWidth;
    const h = el.clientHeight;
    const arm = el.querySelector<HTMLElement>(".claw__arm")!;
    const hand = arm.querySelector<SVGElement>(".claw__hand")!.getBoundingClientRect();
    const toy = el.querySelector<HTMLElement>(".claw__toy")!.offsetWidth;
    const down = h - toy * 1.12 - hand.height;
    // Holds things up just under the lettering, so both can be read.
    const cue = el.querySelector<HTMLElement>(".claw__cue")!;
    const up = Math.min(cue.offsetTop + cue.offsetHeight + 6, down - toy * 0.35);
    const away = -hand.height - toy * 1.9;
    const jolt = (at: number, by: number) =>
      tl.to(".claw__toy svg", { y: () => gsap.utils.random(-by, -by * 0.2), rotate: () => gsap.utils.random(-9, 9), duration: 0.13, ease: "power2.out", stagger: { amount: 0.05, from: "center" } }, at)
        .to(".claw__toy svg", { y: 0, rotate: 0, duration: 0.6, ease: "bounce.out" }, at + 0.15);
    const fingers = (at: number, open: number, duration = 0.16) => tl.to(".claw__finger", { rotate: open, svgOrigin: "0 0", duration, ease: "power2.inOut" }, at);
    const sway = (at: number, a: number) => tl.fromTo(".claw__swing", { rotate: 0 }, { keyframes: { rotate: [0, a, -a * 0.7, a * 0.4, -a * 0.2, 0] }, duration: 1.15, ease: "sine.inOut" }, at);

    tl.fromTo(".claw__toy", { y: -h }, { y: 0, duration: 0.62, ease: "bounce.out", stagger: { each: 0.028, from: "random" } }, 0)
      .fromTo(".claw__cue", { yPercent: 80, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 0.6, ease: "elastic.out(1, 0.6)" }, 0.15)
      .set(".claw__catch", { autoAlpha: 0 }, 0)
      .fromTo(arm, { x: w * 0.24, y: away }, { y: up, duration: 0.3, ease: "power2.out" }, 0.45)
      .to(arm, { x: 0, duration: 0.4, ease: "power2.inOut" }, 0.62);
    fingers(0.75, -26, 0.2);
    // First try.
    tl.to(arm, { y: down, duration: 0.36, ease: "power2.in" }, 1.02);
    jolt(1.36, 34);
    fingers(1.42, 0);
    tl.set(".claw__catch--no", { autoAlpha: 1 }, 1.5).to(arm, { y: up, duration: 0.45, ease: "back.out(1.3)" }, 1.58);
    sway(1.7, 7);
    // Looks at it. No.
    fingers(2.3, -34, 0.1);
    tl.to(".claw__catch--no", { y: h, rotate: 140, duration: 0.42, ease: "power2.in" }, 2.34)
      .to(arm, { y: down, duration: 0.3, ease: "power3.in" }, 2.66);
    jolt(2.94, 52);
    fingers(3, 0, 0.12);
    tl.set(".claw__catch--you", { autoAlpha: 1 }, 3.06)
      .to(arm, { keyframes: { x: [0, -7, 7, -6, 5, 0] }, duration: 0.26, ease: "none" }, 3.08)
      .to(".claw__cue", { yPercent: -160, autoAlpha: 0, duration: 0.3, ease: "power2.in" }, 3.2)
      .to(arm, { y: h * 0.2, duration: 0.55, ease: "back.out(1.6)" }, 3.34)
      .to(".claw__catch--you", { scale: 1.28, transformOrigin: "50% 0%", duration: 0.55, ease: "back.out(1.6)" }, 3.34);
    sway(3.5, 10);
    // The floor goes, and the claw leaves with its prize to fetch the poster.
    tl.to([".claw__pit", ".claw__front"], { yPercent: 108, duration: 0.5, ease: "power3.in" }, 4.18)
      .to(arm, { y: away * 1.35, duration: 0.42, ease: "power3.in" }, 4.32);
    hear(tl, "toys", 0.24);
    hear(tl, "toys", 0.42, { semi: 3, gain: 0.7 });
    hear(tl, "lift", 0.6, { gain: 0.7 });
    hear(tl, "lower", 1);
    hear(tl, "toys", 1.38);
    hear(tl, "clamp", 1.5);
    hear(tl, "lift", 1.58);
    hear(tl, "clamp", 2.32, { semi: 4 });
    hear(tl, "aww", 2.4, { gain: 0.7 });
    hear(tl, "lower", 2.62, { semi: 3 });
    hear(tl, "toys", 2.96, { semi: 2 });
    hear(tl, "clamp", 3.06);
    hear(tl, "lift", 3.34, { semi: -2 });
    hear(tl, "good", 3.6);
    hear(tl, "whoosh", 4.3);
    return 4.76;
  },
  arrive(tl, el, at, star, reveal) {
    const card = el.querySelector<HTMLElement>(".finale__card")!;
    const drop = window.innerHeight * 1.15;
    const pivot = { transformOrigin: `50% ${-window.innerHeight * 0.5}px` };
    tl.fromTo(card, { y: -drop }, { y: 0, duration: 0.75, ease: "power3.out" }, at)
      .fromTo(card, { rotate: 0, ...pivot }, { keyframes: { rotate: [0, 6, -4.4, 3, -1.8, 0.8, 0] }, duration: 2.1, ease: "sine.inOut", ...pivot }, at + 0.2);
    if (reveal) {
      const arm = el.querySelector<HTMLElement>(".claw__arm")!;
      const box = card.getBoundingClientRect();
      const hand = arm.querySelector<SVGElement>(".claw__hand")!.getBoundingClientRect();
      const x = box.left + box.width / 2 - el.clientWidth / 2;
      const y = box.top - hand.height * 0.62;
      tl.set(".claw__catch", { autoAlpha: 0 }, at - 0.02)
        .fromTo(arm, { x, y: y - drop }, { x, y, duration: 0.75, ease: "power3.out", immediateRender: false }, at)
        .to(".claw__finger", { rotate: -34, svgOrigin: "0 0", duration: 0.14, ease: "power2.out" }, at + 0.86)
        .to(arm, { y: y - drop, duration: 0.5, ease: "power3.in" }, at + 0.96)
        .set(".claw", { display: "none" }, at + 1.5);
    }
    tl.fromTo(".card__line", { scaleX: 0 }, { scaleX: 1, transformOrigin: "0% 50%", duration: 0.8, ease: "elastic.out(1, 0.7)", stagger: 0.12 }, at + 0.35)
      .fromTo(".card__star", { xPercent: 90 }, { xPercent: 0, duration: 0.9, ease: "elastic.out(1, 0.6)" }, at + 0.75)
      .call(() => star.current?.mood("wide"), [], at + 0.8)
      .call(() => star.current?.mood("rest"), [], at + 2)
      .fromTo(".card__roast", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 }, at + 1)
      .fromTo(".card__stats > div", { xPercent: 60, autoAlpha: 0 }, { xPercent: 0, autoAlpha: 1, duration: 0.5, ease: "back.out(1.6)", stagger: 0.07 }, at + 0.95)
      .fromTo(".finale__side", { autoAlpha: 0, scale: 0.86 }, { autoAlpha: 1, scale: 1, duration: 0.8, ease: "elastic.out(1, 0.7)" }, at + 1.05);
    hear(tl, "bang", at, { duck: 0.2 });
    if (reveal) hear(tl, "clamp", at + 0.86, { gain: 0.7 });
    hear(tl, "sparkle", at + 0.96);
  },
};

export const finale2: Take<FinaleExtra> = {
  color: ({ reveal, reduced }) => (reveal && !reduced ? PIT : GROUND),
  ink: () => INK,
  hold: () => Infinity,
  said: () => null,
  View: function Claw(props) {
    return <FinaleStage {...props} staging={claw} />;
  },
};
