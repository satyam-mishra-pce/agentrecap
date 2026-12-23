"use client";

import gsap from "gsap";
import { useRef } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { scale } from "@/lib/sound";
import { INK, hear, useScene, type SceneProps } from "../kit";
import type { Take, Takes } from "../variants";
import { intake1 } from "./Intake1";
import { intake2 } from "./Intake2";

/** Five sixteenths at 125 BPM, so every bite lands on the beat. */
const PACE = 0.6;

/** Your year arrives from the terminal and gets eaten, one number at a time. */
export function Intake({ data, lead }: SceneProps) {
  const actor = useRef<ActorHandle>(null);

  const root = useScene((tl, el, clock) => {
    const w = el.clientWidth;
    const h = el.clientHeight;
    const eater = el.querySelector(".eater")!.getBoundingClientRect();
    const mouth = { x: eater.left + eater.width / 2, y: eater.top + eater.height * 0.7 };
    const foods = gsap.utils.toArray<HTMLElement>(".food");
    gsap.set(".eater", { transformOrigin: "50% 100%" });
    gsap.set(".mouth", { transformOrigin: "50% 50%", scaleY: 0.12, scaleX: 0.8 });
    gsap.set(".food", { autoAlpha: 0 });
    if (clock.reduced) return;

    tl.fromTo(".eater", { yPercent: 130, scaleY: 1.3 }, { yPercent: 0, scaleY: 1, duration: 0.9, ease: "elastic.out(1, 0.6)" }, 0);
    foods.forEach((food, i) => {
      const at = 0.75 + i * PACE;
      const last = i === foods.length - 1;
      const side = i % 2 ? 1 : -1;
      const rest = { x: side * w * (w > h ? 0.2 : 0.05), y: -h * 0.02 + (i % 3) * h * 0.035 };
      const r = food.getBoundingClientRect();
      const home = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      const size = 1 + i * 0.035;
      tl.set(food, { autoAlpha: 1 }, at).fromTo(
        food,
        { x: side * w, y: rest.y - h * 0.1, rotate: side * 24, scale: 1 },
        { x: rest.x, y: rest.y, rotate: side * 5, duration: 0.42, ease: "back.out(1.3)" },
        at,
      )
        .call(() => {
          actor.current?.look({ x: home.x + rest.x, y: home.y + rest.y });
          if (last) actor.current?.mood("wide");
        }, [], at + 0.02)
        .to(".mouth", { scaleY: 1.15, scaleX: 1.1, duration: 0.2, ease: "power2.out" }, at + 0.32)
        .to(".eater", { scaleY: size * 1.07, scaleX: size * 0.96, duration: 0.2, ease: "power2.out" }, at + 0.32)
        .to(food, { x: mouth.x - home.x, y: mouth.y - home.y, scaleX: 0.06, scaleY: 0.22, rotate: 0, duration: 0.26, ease: "power3.in" }, at + 0.42)
        .set(food, { autoAlpha: 0 }, at + 0.68)
        .to(".mouth", { scaleY: 0.12, scaleX: 0.8, duration: 0.09, ease: "power2.in" }, at + 0.66)
        .to(".eater", { scaleY: size * (last ? 0.8 : 0.9), scaleX: size * (last ? 1.24 : 1.1), duration: 0.1, ease: "power2.out" }, at + 0.68)
        .to(".eater", { scaleY: size + 0.03, scaleX: size + 0.05, duration: last ? 1.1 : 0.5, ease: "elastic.out(1, 0.35)" }, at + 0.78)
        .call(() => actor.current?.blink(), [], at + 0.7);
    });
    const end = 0.75 + foods.length * PACE;
    hear(tl, "boing", 0.12);
    foods.forEach((_, i) => {
      const at = 0.75 + i * PACE;
      const last = i === foods.length - 1;
      hear(tl, "swish", at, { gain: 0.7, pan: i % 2 ? 0.6 : -0.6 });
      hear(tl, "chomp", at + 0.69, { semi: i, gain: last ? 1 : 0.8 });
      hear(tl, "drop", at + 0.69, { semi: scale(i - 3), gain: 0.6 });
    });
    hear(tl, "gulp", end + 0.4);
    hear(tl, "bubble", end + 1.05);
    tl.call(() => {
      actor.current?.look(null);
      actor.current?.mood("shut");
    }, [], end + 0.35)
      .call(() => actor.current?.mood("sly"), [], end + 1.05)
      .fromTo(".intake__bubble", { scale: 0, rotate: -24 }, { scale: 1, rotate: -4, duration: 0.8, ease: "elastic.out(1, 0.5)" }, end + 1.05);
  });

  return (
    <section ref={root} className="scene intake">
      <div className="eater">
        <Actor ref={actor} member={lead} />
        <svg className="eater__mouth" viewBox="0 0 240 240" aria-hidden="true">
          <g className="mouth">
            <ellipse cx="120" cy="170" rx="32" ry="30" fill="#ff5a5a" />
            <ellipse cx="120" cy="186" rx="19" ry="12" fill="#ffb1b1" />
          </g>
        </svg>
      </div>
      {data.meal.map((item) => (
        <p key={item} className="food">
          {item}
        </p>
      ))}
      <p className="title__bubble intake__bubble">{data.intake.bubble}</p>
      <p className="intake__foot">{data.intake.foot}</p>
    </section>
  );
}

const intake0: Take = {
  color: () => "#ffd21f",
  ink: () => INK,
  hold: ({ data }) => data.meal.length * PACE + 3.4,
  said: ({ data }) => `Your year: ${data.meal.join(", ")}.`,
  View: Intake,
};

export const intakeTakes: Takes = [intake0, intake1, intake2];
