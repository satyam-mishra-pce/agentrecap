"use client";

import gsap from "gsap";
import { useRef, type CSSProperties } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { scale } from "@/lib/sound";
import { Fit, INK, hear, loop, usePointer, useScene, type SceneProps } from "../kit";
import type { Take } from "../variants";

const PACE = 0.48;
const SLABS: Array<[string, string]> = [
  ["#ffffff", INK],
  ["#ffd21f", INK],
  ["#3350ff", "#ffffff"],
  ["#ffb4da", INK],
  ["#0c7a66", "#ffffff"],
  ["#8fe3ff", INK],
  ["#ffe9c4", INK],
];

/** Your year gets put down on somebody's head, and stays there. */
function Intake2({ data, lead }: SceneProps) {
  const actor = useRef<ActorHandle>(null);
  const pointer = usePointer();
  const count = data.meal.length;

  const root = useScene((tl, el, clock) => {
    const H = el.clientHeight;
    const W = el.clientWidth;
    const body = el.querySelector<HTMLElement>(".load__agent")!;
    const slabs = gsap.utils.toArray<HTMLElement>(".slab");
    const size = body.offsetHeight;
    // The artwork starts a little below the top of its box.
    const crown = 1 - lead.crown / 240;
    const flat = 0.36;
    const squash = (i: number) => 1 - (1 - flat) * Math.pow(i / Math.max(1, count), 0.7);
    const run = { squash: 1 };
    gsap.set(body, { transformOrigin: "50% 88%" });
    const sink = () => {
      const s = run.squash;
      gsap.set(body, { scaleY: s, scaleX: 1 + (1 - s) * 0.72 });
      gsap.set(".load__stack", { y: size * (crown - 0.12) * (1 - s) });
    };
    sink();

    tl.fromTo(".load__lift", { y: H * 0.6 }, { y: 0, duration: 0.8, ease: "elastic.out(1, 0.6)" }, 0);
    slabs.forEach((slab, i) => {
      const at = 0.5 + i * PACE;
      const last = i === count - 1;
      tl.call(() => actor.current?.look({ x: W / 2, y: -H }), [], at - 0.1)
        .fromTo(slab, { y: -H * 1.1, rotate: i % 2 ? 7 : -7 }, { y: 0, rotate: 0, duration: 0.34, ease: "power2.in" }, at)
        .to(run, { squash: squash(i + 1) * (last ? 0.6 : 0.82), duration: 0.09, ease: "power2.out", onUpdate: sink }, at + 0.33)
        .to(run, { squash: squash(i + 1), duration: last ? 1.1 : 0.5, ease: "elastic.out(1, 0.32)", onUpdate: sink }, at + 0.42)
        .call(() => actor.current?.mood(i % 2 ? "wide" : "shut"), [], at + 0.34);
      // The ones already there jump a little when company arrives.
      if (i > 0) tl.to(slabs.slice(0, i), { keyframes: { y: [0, -H * 0.012, 0] }, duration: 0.22, ease: "power1.out", stagger: { each: 0.02, from: "end" } }, at + 0.36);
    });
    const end = 0.5 + count * PACE;
    tl.call(() => {
      actor.current?.look(null);
      actor.current?.mood("sad");
    }, [], end + 0.5)
      .fromTo(".load__say", { scale: 0, rotate: 20 }, { scale: 1, rotate: -3, duration: 0.8, ease: "elastic.out(1, 0.5)" }, end + 0.85);
    hear(tl, "boing", 0.1);
    slabs.forEach((_, i) => {
      const at = 0.5 + i * PACE + 0.34;
      hear(tl, "thud", at, { semi: -i * 0.7, gain: 0.8, duck: 0.15 });
      hear(tl, "wood", at, { semi: scale(4 - i), gain: 0.8 });
    });
    hear(tl, "squeak", end + 0.3, { semi: -7 });
    hear(tl, "bubble", end + 0.85);
    if (clock.reduced) return;

    // A tower this tall never quite stands still.
    let lean = 0;
    let speed = 0;
    const sways = Array.from(el.querySelectorAll<HTMLElement>(".slab__sway"));
    return loop(clock, (dt, time) => {
      const p = pointer.current;
      const push = p && performance.now() - p.at < 900 ? (p.x / W - 0.5) * 2.4 : 0;
      speed += ((push + Math.sin(time * 1.3) * 0.5 - lean) * 46 - speed * 3.6) * dt;
      lean += speed * dt;
      sways.forEach((node, i) => {
        const up = (i + 1) / count;
        node.style.transform = `translateX(${lean * up * up * W * 0.012}px) rotate(${lean * up * 0.75}deg)`;
      });
    });
  });

  return (
    <section ref={root} className="scene load" style={{ "--rows": count } as CSSProperties}>
      <div className="load__lift">
        <div className="load__stack">
          {data.meal.map((item, i) => (
            <div key={item} className="slab" style={{ bottom: `calc(var(--slab) * ${i})`, background: "transparent" }}>
              <div className="slab__sway" style={{ background: SLABS[i % SLABS.length]![0], color: SLABS[i % SLABS.length]![1], marginInline: `${((i * 37) % 5) * 0.9}%  ${((i * 23) % 4) * 1.1}%` }}>
                <Fit sizer={item}>{item}</Fit>
              </div>
            </div>
          ))}
        </div>
        <div className="load__agent">
          <Actor ref={actor} member={lead} />
        </div>
      </div>
      <p className="load__say">{data.intake.bubble}</p>
      <p className="intake__foot">{data.intake.foot}</p>
    </section>
  );
}

export const intake2: Take = {
  color: () => "#ff6a45",
  ink: () => INK,
  hold: ({ data }) => data.meal.length * PACE + 4.2,
  said: ({ data }) => `Stacked up: ${data.meal.join(", ")}. ${data.intake.bubble}`,
  View: Intake2,
};
