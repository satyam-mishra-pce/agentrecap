"use client";

import gsap from "gsap";
import { useRef, type CSSProperties } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { scale } from "@/lib/sound";
import { INK, hear, useScene, type SceneProps } from "../kit";
import type { Take } from "../variants";

const PACE = 0.6;
const SHELLS = ["#3350ff", "#ff5fa2", "#ffd21f", "#ffffff", "#8d6bff", "#ff8a3d"];
const DARK = new Set(["#3350ff", "#8d6bff"]);

/** What the machine finds between the clothes: a duck, a bug, a bent cable. */
const JUNK = [
  "M30 62c-14 0-22-8-22-18 8 4 14 2 18-2-6-14 2-28 14-28s18 8 18 16l12 4-12 5c8 6 8 23-10 23Z",
  "M40 18c12 0 18 10 18 24S50 66 40 66 22 56 22 42s6-24 18-24ZM40 18v48M22 32 8 24M22 44H6M24 54 10 64M58 32l14-8M58 44h16M56 54l14 10",
  "M6 50c16-34 26 22 38-6S66 22 74 34M2 44l8 12M70 26l10 14",
];

/** "820M loose tokens": the number is the bag, the rest is the tag. */
function Bag({ item, i, xray }: { item: string; i: number; xray?: boolean }) {
  const [count, ...what] = item.split(" ");
  const shell = SHELLS[i % SHELLS.length]!;
  return (
    <div className="bag" style={{ "--shell": shell, "--on-shell": DARK.has(shell) ? "#fff" : INK } as CSSProperties}>
      <div className="bag__body">
        <i className="bag__grip" />
        <b>{count}</b>
        <span>{what.join(" ")}</span>
        {xray ? (
          <svg viewBox="0 0 80 80" aria-hidden="true">
            <path d={JUNK[i % JUNK.length]} />
          </svg>
        ) : null}
      </div>
    </div>
  );
}

/** Your year goes through security, one bag at a time. The last one gets pulled aside. */
function Intake1({ data, lead }: SceneProps) {
  const actor = useRef<ActorHandle>(null);

  const root = useScene((tl, el, clock) => {
    const W = el.clientWidth;
    const pane = el.querySelector<HTMLElement>(".xray__window")!.getBoundingClientRect();
    const belts = gsap.utils.toArray<HTMLElement>(".xray__belt");
    const bags = Array.from(belts[0]!.querySelectorAll<HTMLElement>(".bag"));
    const stops = bags.map((bag) => W / 2 - (bag.offsetLeft + bag.offsetWidth / 2));
    // The belt behind the glass runs in step with the one outside it.
    gsap.set(belts[1]!, { marginLeft: -pane.left });
    gsap.set(".xray__agent", { transformOrigin: "50% 100%" });
    const end = 0.85 + bags.length * PACE;

    tl.fromTo(".xray__machine", { yPercent: 160 }, { yPercent: 0, duration: 0.8, ease: "elastic.out(1, 0.75)" }, 0)
      .fromTo(".xray__agent", { yPercent: 110, scaleY: 1.3 }, { yPercent: 0, scaleY: 1, duration: 0.8, ease: "elastic.out(1, 0.55)" }, 0.35)
      .fromTo(".xray__rail", { xPercent: 101 }, { xPercent: 0, duration: 0.6, ease: "expo.out" }, 0.1)
      .set(belts, { x: W * 1.1 }, 0);
    stops.forEach((x, i) => {
      const at = 0.6 + i * PACE;
      const last = i === stops.length - 1;
      tl.to(belts, { x, duration: last ? 0.62 : 0.46, ease: last ? "back.out(1.1)" : "power3.inOut" }, at)
        // Everything on the belt leans back when it starts and tips over when it stops.
        .to(".bag__body", { skewX: 9, duration: 0.18, ease: "power2.out" }, at + 0.06)
        .to(".bag__body", { skewX: 0, duration: last ? 1 : 0.38, ease: "elastic.out(1, 0.3)" }, at + 0.3)
        .fromTo(".xray__scan", { yPercent: 0, autoAlpha: 1 }, { yPercent: 100 * (pane.height / 6), duration: 0.24, ease: "none" }, at + 0.4)
        .call(() => {
          actor.current?.look({ x: W / 2 + 40, y: pane.top + pane.height });
          if (i % 2) actor.current?.blink();
        }, [], at + 0.2)
        .to(".xray__agent", { scaleY: 0.93, scaleX: 1.04, duration: 0.09 }, at + 0.42)
        .to(".xray__agent", { scaleY: 1, scaleX: 1, duration: 0.3, ease: "back.out(3)" }, at + 0.51);
    });
    tl.set(".xray__scan", { autoAlpha: 0 }, end + 0.2)
      .set(".xray__window", { "--glass": "#c4082f", "--ray": "#ffe3dc" }, end + 0.1)
      .fromTo(".xray__lamp", { scale: 1 }, { scale: 1.5, duration: 0.14, ease: "power2.out", repeat: 7, yoyo: true }, end + 0.1)
      .set(".xray__lamp", { background: "#ff2a12" }, end + 0.1)
      .fromTo(".xray__machine", { x: 0 }, { keyframes: { x: [0, -9, 8, -6, 4, 0] }, duration: 0.45, ease: "none" }, end + 0.1)
      .call(() => actor.current?.mood("wide"), [], end + 0.1)
      .call(() => {
        actor.current?.look(null);
        actor.current?.mood("sly");
      }, [], end + 1)
      .fromTo(".xray__say", { scale: 0, rotate: 18 }, { scale: 1, rotate: 3, duration: 0.8, ease: "elastic.out(1, 0.5)" }, end + 0.95);
    hear(tl, "thud", 0.12);
    hear(tl, "boing", 0.4, { gain: 0.6 });
    stops.forEach((_, i) => {
      const at = 0.6 + i * PACE;
      hear(tl, "slide", at, { gain: 0.5, semi: 4 });
      hear(tl, "scan", at + 0.36, { semi: scale(i - 2) });
    });
    for (const again of [0.1, 0.38, 0.66]) hear(tl, "bad", end + again, { gain: 0.8 });
    hear(tl, "bubble", end + 0.95);
    if (clock.reduced) return;
    // Waiting for an answer, the belt nudges the bag back and forth.
    const idle = gsap.timeline({ repeat: -1, paused: clock.paused, delay: end + 2.4 });
    idle
      .to(belts, { x: stops[stops.length - 1]! - W * 0.018, duration: 0.5, ease: "power2.inOut" })
      .to(belts, { x: stops[stops.length - 1]!, duration: 0.7, ease: "elastic.out(1, 0.5)" }, "+=0.9")
      .to({}, { duration: 0.9 });
    clock.timelines.add(idle);
    return () => {
      clock.timelines.delete(idle);
      idle.kill();
    };
  });

  return (
    <section ref={root} className="scene xray">
      <div className="xray__rail" aria-hidden="true" />
      <div className="xray__belt">
        {data.meal.map((item, i) => (
          <Bag key={item} item={item} i={i} />
        ))}
      </div>
      <div className="xray__agent">
        <Actor ref={actor} member={lead} />
      </div>
      <div className="xray__machine" aria-hidden="true">
        <i className="xray__lamp" />
        <div className="xray__window">
          <div className="xray__belt">
            {data.meal.map((item, i) => (
              <Bag key={item} item={item} i={i} xray />
            ))}
          </div>
          <i className="xray__scan" />
        </div>
      </div>
      <p className="xray__say">{data.intake.bubble}</p>
      <p className="intake__foot">{data.intake.foot}</p>
    </section>
  );
}

export const intake1: Take = {
  color: () => "#a6efc4",
  ink: () => INK,
  hold: ({ data }) => data.meal.length * PACE + 4.4,
  said: ({ data }) => `On the belt: ${data.meal.join(", ")}. ${data.intake.bubble}`,
  View: Intake1,
};
