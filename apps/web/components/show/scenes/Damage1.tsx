"use client";

import gsap from "gsap";
import { useRef } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { groundFor } from "@/lib/cast";
import { climb } from "@/lib/show";
import { Blaze } from "../blaze";
import { Fit, INK, Words, clamp, climbing, hear, drone, loop, note, say, usePointer, useScene, type SceneProps } from "../kit";
import type { Take } from "../variants";

/** The number burns. Somebody brought marshmallows. */
function Damage1({ data, lead }: SceneProps) {
  const { damage } = data;
  const count = useRef<HTMLSpanElement>(null);
  const actor = useRef<ActorHandle>(null);
  const pointer = usePointer();

  const root = useScene((tl, el, clock) => {
    const W = el.clientWidth;
    const H = el.clientHeight;
    const type = el.querySelector<HTMLElement>(".blaze__value")!;
    const stick = el.querySelector<HTMLElement>(".blaze__stick")!;
    // Not a rect: the letters may be mid-tween, and layout does not care.
    const box = { x: type.offsetLeft, y: type.offsetTop, w: type.clientWidth, h: type.clientHeight };
    const copy = el.querySelector<HTMLElement>(".scene__copy")!;
    const reach = clamp(box.y - copy.offsetTop - copy.offsetHeight, H * 0.16, H * 0.34);
    // The stick is as long as it needs to be to hold the thing in the flames.
    const seat = el.querySelector<HTMLElement>(".blaze__lead")!;
    const grip = { x: seat.offsetLeft + seat.offsetWidth / 2, y: seat.offsetTop + seat.offsetHeight * 0.62 };
    const toast = { x: box.x + box.w * 0.9, y: box.y - reach * 0.16 };
    const tilt = (Math.atan2(grip.y - toast.y, grip.x - toast.x) * 180) / Math.PI;
    stick.style.width = `${Math.hypot(grip.x - toast.x, grip.y - toast.y)}px`;
    // A fresh canvas each time: a lost context stays lost.
    const surface = document.createElement("canvas");
    surface.className = "scene__canvas";
    surface.setAttribute("aria-hidden", "true");
    el.prepend(surface);
    let blaze: Blaze | null = null;
    try {
      blaze = new Blaze(surface, box, reach, getComputedStyle(type).fontFamily);
    } catch {
      // No WebGL2: the number is still there, just not on fire.
    }
    let shown = "";
    const run = { share: 0 };
    const roar = drone(clock, "fire");
    const patter = climbing("wood", 30, { gain: 0.7 });
    const show = () => {
      const text = climb(damage, run.share);
      if (!clock.reduced) patter(run.share);
      if (!count.current || text === shown) return;
      shown = text;
      count.current.textContent = text;
      blaze?.fuel(text, count.current.offsetWidth);
    };
    show();
    // Lettering may still be loading or fitting itself.
    let alive = true;
    const relay = () => {
      if (!alive) return;
      shown = "";
      show();
      if (clock.reduced) blaze?.draw(2);
    };
    void document.fonts.ready.then(relay);
    document.fonts.addEventListener("loadingdone", relay);

    const heat = { value: 0 };
    const frame = (dt: number, time: number) => {
      const p = pointer.current;
      const blow = p && performance.now() - p.at < 90 ? clamp(p.vx / 1500, -1.4, 1.4) : 0;
      roar.level(heat.value * 0.75 + Math.abs(blow) * 0.4);
      if (blaze) {
        blaze.power = heat.value;
        blaze.wind += (blow + Math.sin(time * 0.9) * 0.1 - blaze.wind) * (1 - Math.exp(-dt * 4));
        blaze.draw(time);
      }
      stick.style.transform = `rotate(${tilt + Math.sin(time * 1.7) * 2.2}deg)`;
    };

    gsap.set(".blaze__value", { transformOrigin: "50% 100%" });
    tl.fromTo(".blaze__value", { yPercent: 160 }, { yPercent: 0, duration: 0.75, ease: "back.out(1.4)" }, 0)
      .fromTo(".blaze__lead", { xPercent: 130, rotate: 14 }, { xPercent: 0, rotate: 0, duration: 0.9, ease: "elastic.out(1, 0.7)" }, 0.45)
      .call(() => actor.current?.look({ x: box.x + box.w * 0.6, y: box.y }), [], 0.5)
      .to(heat, { value: 0.55, duration: 0.5, ease: "power2.out" }, 0.55)
      .to(run, { share: 1, duration: 2.76, ease: "power2.in", onUpdate: show, onComplete: show }, 0.6)
      .to(heat, { value: 1.18, duration: 2.5, ease: "power2.in" }, 1.05)
      .to(heat, { value: 0.92, duration: 1.1, ease: "elastic.out(1, 0.4)" }, 3.55)
      .fromTo(".blaze__value", { scaleY: 0.86, scaleX: 1.03 }, { scaleY: 1, scaleX: 1, duration: 0.8, ease: "elastic.out(1, 0.35)", immediateRender: false }, 3.36)
      .call(() => actor.current?.mood("wide"), [], 3)
      .to(".blaze__mallow", { background: "#ffd9a0", duration: 1.4, ease: "none" }, 1.4)
      .to(".blaze__mallow", { background: "#c9772a", duration: 1.6, ease: "none" }, 2.8)
      .to(".blaze__mallow", { background: "#2a120a", duration: 2, ease: "none" }, 5.4)
      .call(() => actor.current?.mood("happy"), [], 4.2)
      .call(() => actor.current?.look(null), [], 5);
    hear(tl, "thud", 0.12);
    hear(tl, "boing", 0.5, { gain: 0.6, pan: 0.4 });
    hear(tl, "ignite", 0.55);
    hear(tl, "bang", 3.36, { duck: 0.3 });
    note(tl, ".blaze__label", 1);
    say(tl, ".blaze__line", 3.5);
    note(tl, ".blaze__note", 4.1);
    const stop = clock.reduced ? () => {} : loop(clock, frame);
    if (clock.reduced) {
      run.share = 1;
      show();
      heat.value = 0.92;
      frame(0.016, 2);
    }
    return () => {
      alive = false;
      document.fonts.removeEventListener("loadingdone", relay);
      stop();
      roar.stop();
      blaze?.destroy();
      surface.remove();
    };
  });

  return (
    <section ref={root} className="scene blaze">
      <h2 className="hush">{damage.value}</h2>
      <Fit sizer={damage.value} className="blaze__value">
        <span ref={count}>{damage.value}</span>
      </Fit>
      <p className="line line--small blaze__label">{damage.label}</p>
      <div className="blaze__lead">
        <div className="blaze__stick">
          <i className="blaze__mallow" />
        </div>
        <Actor ref={actor} member={lead} />
      </div>
      <div className="scene__copy">
        <h2 className="line blaze__line">
          <Words>{damage.line}</Words>
        </h2>
        <p className="note blaze__note">{damage.note}</p>
      </div>
    </section>
  );
}

export const damage1: Take = {
  color: ({ lead }) => groundFor(lead, ["#a9dcff", "#ffc3e4"]),
  ink: () => INK,
  hold: () => 8.2,
  said: ({ data: { damage } }) => `${damage.value} ${damage.label} ${damage.line} ${damage.note}`,
  View: Damage1,
};
