"use client";

import { formatNumber } from "@agentrecap/shared";
import { useRef } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { Dots } from "../dots";
import { groundFor } from "@/lib/cast";
import { Fit, climbing, hear, loop, note, usePointer, useScene, type SceneProps } from "../kit";
import type { Take, Takes } from "../variants";
import { trust1 } from "./Trust1";
import { trust2 } from "./Trust2";

/** Halfway between the ground and white, so the field stays behind the number. */
function tint(ground: string): [number, number, number] {
  const n = parseInt(ground.trim().slice(1), 16) || 0;
  return [16, 8, 0].map((s) => 0.58 + (((n >> s) & 255) / 255) * 0.42) as [number, number, number];
}

/** A dot for every command you let a machine run. */
export function Trust({ data, lead }: SceneProps) {
  const trust = data.trust!;
  const actor = useRef<ActorHandle>(null);
  const count = useRef<HTMLSpanElement>(null);
  const pointer = usePointer();
  const value = formatNumber(trust.count);

  const root = useScene((tl, el, clock) => {
    const copy = el.querySelector(".trust__copy")!.getBoundingClientRect();
    const seat = el.querySelector(".trust__lead")!.getBoundingClientRect();
    let dots: Dots | null = null;
    try {
      dots = new Dots(
        el,
        trust.dots,
        { x: seat.left + seat.width / 2, y: seat.top + seat.height * 0.4 },
        { x: copy.left + copy.width / 2, y: copy.top + copy.height / 2, a: copy.width / 2 + Math.min(96, copy.width * 0.08), b: copy.height / 2 + 34 },
        tint(getComputedStyle(el).getPropertyValue("--ground")),
      );
    } catch {
      // No WebGL2: the number still says it.
    }
    const patter = climbing("drop", 40, { gain: 0.8 });
    const show = () => {
      if (!count.current) return;
      const share = dots ? dots.lit() / trust.dots : 1;
      if (!clock.reduced) patter(share);
      count.current.textContent = formatNumber(Math.round(trust.count * share));
    };
    const stop =
      dots && !clock.reduced
        ? loop(clock, (dt, time) => {
            const p = pointer.current;
            if (p) {
              dots.touch.x += (p.x - dots.touch.x) * (dots.touch.on < 0.02 ? 1 : 1 - Math.exp(-dt * 14));
              dots.touch.y += (p.y - dots.touch.y) * (dots.touch.on < 0.02 ? 1 : 1 - Math.exp(-dt * 14));
            }
            const on = p && performance.now() - p.at < 1400 ? 1 : 0;
            dots.touch.on += (on - dots.touch.on) * (1 - Math.exp(-dt * 7));
            dots.draw(time);
          })
        : () => {};

    tl.fromTo(".trust__lead", { yPercent: 100 }, { yPercent: 0, duration: 0.7, ease: "back.out(1.8)" }, 0)
      .call(() => actor.current?.mood("wide"), [], 0.5)
      .fromTo(".trust__value", { autoAlpha: 0, scale: 0.7 }, { autoAlpha: 1, scale: 1, duration: 0.6, ease: "elastic.out(1, 0.6)" }, 0.3);
    if (dots) {
      tl.to(".trust__lead", { scaleY: 0.8, scaleX: 1.1, duration: 0.16, ease: "power2.out", transformOrigin: "50% 100%" }, 0.55)
        .to(".trust__lead", { scaleY: 1, scaleX: 1, duration: 0.8, ease: "elastic.out(1, 0.35)" }, 0.71)
        .to(dots, { front: dots.reach, duration: 3.14, ease: "power2.in", onUpdate: show, onComplete: show }, 0.7);
      if (clock.reduced) {
        dots.front = dots.reach;
        dots.draw(0);
      }
    }
    tl.fromTo(".trust__value", { scaleX: 1.07, scaleY: 0.88 }, { scaleX: 1, scaleY: 1, duration: 0.7, ease: "elastic.out(1, 0.35)", immediateRender: false }, 3.84);
    hear(tl, "boing", 0.05, { gain: 0.8 });
    hear(tl, "ignite", 0.68, { gain: 0.6 });
    hear(tl, "bang", 3.84, { duck: 0.3 });
    note(tl, ".trust__line", 1);
    note(tl, ".trust__note", 4);
    return () => {
      stop();
      dots?.destroy();
    };
  });

  return (
    <section ref={root} className="scene trust">
      <div className="trust__copy">
        <h2>
          <Fit sizer={value} className="trust__value">
            <span ref={count}>{value}</span>
          </Fit>
          <span className="line line--small trust__line">{trust.line}</span>
        </h2>
        <p className="note trust__note">{trust.note}</p>
      </div>
      <div className="trust__lead">
        <Actor ref={actor} member={lead} />
      </div>
    </section>
  );
}

const trust0: Take = {
  color: ({ lead }) => groundFor(lead, ["#2b3bff", "#0c7a66"]),
  ink: () => "#ffffff",
  hold: () => 7.6,
  said: ({ data }) => `${formatNumber(data.trust!.count)} ${data.trust!.line} ${data.trust!.note}`,
  View: Trust,
};

export const trustTakes: Takes = [trust0, trust1, trust2];
