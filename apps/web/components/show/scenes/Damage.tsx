"use client";

import { useRef } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { Fit, INK, Words, climbing, hear, fitCanvas, loop, note, say, usePointer, useScene, type SceneProps } from "../kit";
import { groundFor } from "@/lib/cast";
import { Pile } from "../pile";
import type { Take, Takes } from "../variants";
import { damage1 } from "./Damage1";
import { damage2 } from "./Damage2";

/** It rains tokens. Every ball is a real number of them, in the colour of whoever burned them. */
export function Damage({ data, lead }: SceneProps) {
  const { damage } = data;
  const canvas = useRef<HTMLCanvasElement>(null);
  const actor = useRef<ActorHandle>(null);
  const count = useRef<HTMLSpanElement>(null);
  const pointer = usePointer();

  const root = useScene((tl, el, clock) => {
    const surface = canvas.current!;
    const ctx = surface.getContext("2d")!;
    const { w, h, dpr } = fitCanvas(surface);
    const seat = el.querySelector(".damage__lead")!.getBoundingClientRect();
    const pile = new Pile(ctx, w, h, dpr, damage.balls, { x: seat.left + seat.width / 2, y: seat.top + seat.height * 0.56, r: seat.width * 0.43 }, h < 480 && w > h ? 0.2 : 0.3);
    const patter = climbing("drop", 44, { gain: 0.8 });
    const show = () => {
      if (!clock.reduced) patter(pile.released / pile.total);
      if (count.current) count.current.textContent = damage.at(Math.floor(pile.released));
    };

    if (clock.reduced) {
      pile.settle();
      pile.draw();
      pile.released = pile.total;
    }
    const stop = clock.reduced
      ? () => {}
      : loop(clock, (dt) => {
          const p = pointer.current;
          const near = p && performance.now() - p.at < 400 ? p : null;
          pile.step(dt, near);
          pile.draw();
          const lowest = pile.balls[pile.balls.length - 1];
          if (pile.balls.length < pile.total && lowest) actor.current?.look({ x: lowest.x, y: 0 });
        });

    tl.call(() => actor.current?.mood("wide"), [], 0.1)
      .fromTo(".damage__lead", { yPercent: 90 }, { yPercent: 0, duration: 0.8, ease: "back.out(1.6)" }, 0)
      .fromTo(".damage__value", { scaleY: 0.2, autoAlpha: 0 }, { scaleY: 1, autoAlpha: 1, duration: 0.8, ease: "elastic.out(1, 0.6)" }, 0.15)
      .to(pile, { released: pile.total, duration: 3, ease: "power1.in", onUpdate: show, onComplete: show }, 0.35)
      .fromTo(".damage__value", { scaleX: 1.05, scaleY: 0.9 }, { scaleX: 1, scaleY: 1, duration: 0.7, ease: "elastic.out(1, 0.35)", immediateRender: false }, 3.35)
      .call(() => {
        actor.current?.look(null);
        actor.current?.mood("sad");
      }, [], 3.7);
    hear(tl, "boing", 0.05);
    hear(tl, "bang", 3.36, { duck: 0.3 });
    note(tl, ".damage__each", 0.9);
    say(tl, ".damage__line", 3.6);
    note(tl, ".damage__note", 4.2);
    return stop;
  });

  return (
    <section ref={root} className="scene damage">
      <div className="damage__lead">
        <Actor ref={actor} member={lead} />
      </div>
      <canvas ref={canvas} className="scene__canvas" aria-hidden="true" />
      <div className="scene__copy damage__copy">
        <p className="damage__top">
          <Fit sizer={damage.value} className="damage__value">
            <span ref={count}>{damage.value}</span>
          </Fit>
          <span className="damage__each">
            {damage.unit}. {damage.each}
          </span>
        </p>
        <h2 className="line damage__line">
          <Words>{damage.line}</Words>
        </h2>
        <p className="note damage__note">{damage.note}</p>
      </div>
    </section>
  );
}

const damage0: Take = {
  color: ({ lead }) => groundFor(lead, [INK, "#1c1ad8"]),
  ink: () => "#ffffff",
  hold: () => 8,
  said: ({ data: { damage } }) => `${damage.value} ${damage.unit}. ${damage.line} ${damage.note}`,
  View: Damage,
};

export const damageTakes: Takes = [damage0, damage1, damage2];
