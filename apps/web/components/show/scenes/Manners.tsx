"use client";

import { formatNumber } from "@agentrecap/shared";
import gsap from "gsap";
import { useMemo, useRef, type CSSProperties } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { niceUnit } from "@/lib/show";
import { groundFor } from "@/lib/cast";
import { INK, clamp, hear, loop, note, useScene, type SceneProps } from "../kit";
import type { Take, Takes } from "../variants";
import { manners1 } from "./Manners1";
import { manners2 } from "./Manners2";

/** Where ball `i` of a tidy heap sits, in ball widths, with the origin at the middle of the base. */
function heap(count: number): Array<{ x: number; y: number }> {
  let base = 1;
  while ((base * (base + 1)) / 2 < count) base++;
  const spots: Array<{ x: number; y: number }> = [];
  for (let row = 0; row < base; row++) {
    const across = base - row;
    for (let i = 0; i < across; i++) spots.push({ x: i - (across - 1) / 2, y: row * 0.88 + 0.5 });
  }
  return spots.slice(0, count);
}

/** Kind words on one side, the other kind on the other. Then the ruling. */
export function Manners({ data, lead }: SceneProps) {
  const manners = data.manners!;
  const actor = useRef<ActorHandle>(null);
  const kind = useRef<HTMLSpanElement>(null);
  const rude = useRef<HTMLSpanElement>(null);

  const { left, right, all } = useMemo(() => {
    const unit = niceUnit(Math.max(manners.polite, manners.curses), 28);
    const n = (v: number) => (v > 0 ? Math.max(1, Math.round(v / unit)) : 0);
    const [l, r] = [heap(n(manners.polite)), heap(n(manners.curses))];
    return { left: l, right: r, all: Math.max(l.length, r.length) };
  }, [manners]);

  const root = useScene((tl, el, clock) => {
    const plank = el.querySelector<HTMLElement>(".saw__plank")!;
    const run = { t: 0, jolt: 0 };
    let angle = 0;
    let speed = 0;
    const weigh = () => {
      const l = Math.min(left.length, run.t * all);
      const r = Math.min(right.length, run.t * all);
      return clamp(((r - l) / Math.max(1, all)) * 20, -7.5, 7.5);
    };
    const tip = (dt: number) => {
      speed += ((weigh() + run.jolt - angle) * 70 - speed * 5.5) * dt;
      angle += speed * dt;
      plank.style.transform = `rotate(${angle}deg)`;
      el.style.setProperty("--upright", `${-angle * 0.8}deg`);
    };
    const show = () => {
      const share = (heapSize: number) => (heapSize ? Math.min(1, (run.t * all) / heapSize) : 1);
      if (kind.current) kind.current.textContent = formatNumber(Math.round(manners.polite * share(left.length)));
      if (rude.current) rude.current.textContent = formatNumber(Math.round(manners.curses * share(right.length)));
    };
    if (clock.reduced) {
      run.t = 1;
      for (let i = 0; i < 400; i++) tip(1 / 60);
    }
    const stop = clock.reduced ? () => {} : loop(clock, tip);

    const each = 2.3 / Math.max(1, all);
    tl.fromTo(".saw", { yPercent: 60, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 0.7, ease: "back.out(1.5)" }, 0)
      .fromTo(".saw__ball--kind", { y: () => -el.clientHeight }, { y: 0, duration: 0.55, ease: "bounce.out", stagger: each }, 0.5)
      .fromTo(".saw__ball--rude", { y: () => -el.clientHeight }, { y: 0, duration: 0.55, ease: "bounce.out", stagger: each }, 0.56)
      .to(run, { t: 1, duration: 2.35, ease: "none", onUpdate: show, onComplete: show }, 0.75);
    note(tl, ".manners__cue", 2.5);
    tl.call(() => {
      actor.current?.look({ x: el.clientWidth / 2, y: 0 });
      actor.current?.mood("wide");
    }, [], 3)
      .fromTo(".stamp", { scale: 3.4, autoAlpha: 0, rotate: 9 }, { scale: 1, autoAlpha: 1, rotate: -3, duration: 0.2, ease: "power3.in" }, 3.64)
      .call(() => {
        speed += manners.curses > manners.polite ? 110 : -110;
        actor.current?.look(null);
        actor.current?.mood(manners.curses > manners.polite * 0.4 ? "sad" : "happy");
      }, [], 3.84)
      .fromTo(".manners__shake", { x: 0 }, { keyframes: { x: [0, -16, 13, -9, 6, -3, 0], y: [0, 9, -7, 5, -3, 1, 0] }, duration: 0.5, ease: "none" }, 3.84)
      .to(".saw__ball", { y: () => gsap.utils.random(-46, -10), duration: 0.16, ease: "power2.out", stagger: { amount: 0.05, from: "random" } }, 3.84)
      .to(".saw__ball", { y: 0, duration: 0.55, ease: "bounce.out" }, 4.05);
    // A few of each is plenty: the eye fills in the rest.
    const some = (n: number, most: number) => Array.from({ length: Math.min(n, most) }, (_, i) => Math.round((i * n) / Math.min(n, most)));
    for (const i of some(left.length, 5)) hear(tl, "ball", 0.7 + i * each, { pan: -0.45 });
    for (const i of some(right.length, 4)) hear(tl, "honk", 0.76 + i * each, { pan: 0.45, gain: 0.8 });
    hear(tl, "stamp", 3.84, { duck: 0.35 });
    hear(tl, manners.curses > manners.polite ? "aww" : "ooh", 4.08, { gain: 0.8 });
    note(tl, ".manners__note", 4.35);
    return stop;
  });

  const ball = (side: "kind" | "rude", spot: { x: number; y: number }, i: number) => (
    <i key={i} style={{ left: `calc(var(--ball) * ${spot.x - 0.5})`, bottom: `calc(var(--ball) * ${spot.y - 0.5})` }}>
      <b className={`saw__ball saw__ball--${side}`} />
    </i>
  );

  return (
    <section ref={root} className="scene manners">
      <div className="manners__shake">
        <div className="scene__copy manners__copy">
          <p className="line line--small manners__cue">{manners.cue}</p>
          <h2 className="stamp" style={{ "--squeeze": Math.min(1, 21 / manners.verdict.length) } as CSSProperties}>
            {manners.verdict}
          </h2>
          <p className="note manners__note">{manners.note}</p>
        </div>
        <div className="saw">
          <div className="saw__plank">
            <div className="saw__pan" aria-hidden="true">{left.map((s, i) => ball("kind", s, i))}</div>
            <div className="saw__lead">
              <Actor ref={actor} member={lead} legs />
            </div>
            <div className="saw__pan" aria-hidden="true">{right.map((s, i) => ball("rude", s, i))}</div>
          </div>
          <div className="saw__foot" />
          <p className="saw__label">
            <span ref={kind}>{formatNumber(manners.polite)}</span> {manners.kind}
          </p>
          <p className="saw__label saw__label--rude">
            <span ref={rude}>{formatNumber(manners.curses)}</span> {manners.rude}
          </p>
        </div>
      </div>
    </section>
  );
}

const manners0: Take = {
  color: ({ lead }) => groundFor(lead, ["#cdbdff", "#b8f0c8"]),
  ink: () => INK,
  hold: () => 8,
  said: ({ data }) => {
    const { verdict, polite, curses, note: ruling } = data.manners!;
    return `The machines have voted. ${verdict}. ${polite} kind words, ${curses} curses. ${ruling}`;
  },
  View: Manners,
};

export const mannersTakes: Takes = [manners0, manners1, manners2];
