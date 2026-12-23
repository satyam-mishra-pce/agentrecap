"use client";

import gsap from "gsap";
import { useMemo } from "react";
import { Actor } from "@/components/Actor";
import { AGENT, CAST } from "@/lib/cast";
import { scale } from "@/lib/sound";
import { INK, hear, type SceneProps } from "../kit";
import type { Take, Takes } from "../variants";
import { finale1 } from "./Finale1";
import { finale2 } from "./Finale2";
import { FinaleStage, type FinaleExtra, type FinaleProps, type Staging } from "./FinaleStage";

export type { LiveRecap } from "./FinaleStage";

const REEL = 17;
/** Ground for the line-up. Every character reads against it, the ghost included. */
export const LINEUP = "#8fe3ff";

/** The whole cast runs past and stops on you. */
function Lineup({ data, cue }: { data: SceneProps["data"]; cue: string }) {
  const reel = useMemo(() => {
    const others = CAST.filter((m) => m !== AGENT && m !== data.character);
    return Array.from({ length: REEL }, (_, i) => (i === REEL - 1 ? data.character : others[(i * 5 + 3) % others.length]!));
  }, [data.character]);
  return (
    <div className="lineup" aria-hidden="true" style={{ background: LINEUP }}>
      <p className="lineup__cue">{cue}</p>
      <div className="lineup__track">
        {reel.map((member, i) => (
          <div key={i} className="mug">
            <Actor member={member} legs />
          </div>
        ))}
      </div>
    </div>
  );
}

const lineup: Staging = {
  className: "scene finale",
  Curtain: Lineup,
  unmask(tl, el) {
    const track = el.querySelector<HTMLElement>(".lineup__track")!;
    const mugs = gsap.utils.toArray<HTMLElement>(".mug");
    const travel = mugs[REEL - 1]!.offsetLeft - mugs[0]!.offsetLeft;
    tl.fromTo(".lineup__cue", { yPercent: 80, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 0.6, ease: "elastic.out(1, 0.6)" }, 0.1)
      .fromTo(track, { x: travel * 0.06 }, { x: -travel, duration: 3, ease: "power3.out" }, 0.15)
      .fromTo(mugs, { rotate: 13 }, { rotate: 0, duration: 1.5, ease: "elastic.out(1, 0.3)" }, 2.1)
      .to(mugs.slice(0, -1), { yPercent: 190, rotate: () => gsap.utils.random(-50, 50), duration: 0.6, ease: "power3.in", stagger: { each: 0.02, from: "end" } }, 3.15)
      .to(".lineup__cue", { yPercent: -160, autoAlpha: 0, duration: 0.35, ease: "power2.in" }, 3.3)
      .to(mugs[REEL - 1]!, { scaleY: 0.78, scaleX: 1.16, duration: 0.16, ease: "power2.out" }, 3.45)
      .to(mugs[REEL - 1]!, { scaleY: 1.3, scaleX: 0.84, y: "-=80", duration: 0.2, ease: "power2.in" }, 3.61)
      // The line-up irises out on the culprit.
      .fromTo(".lineup", { clipPath: "circle(120% at 50% 62%)" }, { clipPath: "circle(0% at 50% 48%)", duration: 0.42, ease: "power3.in" }, 3.56)
      .set(".lineup", { display: "none" });
    // One click for every face that goes by, slowing down like a wheel that has nearly decided.
    for (let i = 1; i < REEL; i++) {
      const gone = (i / (REEL - 1) + 0.06) / 1.06;
      hear(tl, "wood", 0.15 + 3 * (1 - (1 - gone) ** 0.25), { semi: scale(i - 8), gain: 0.5 });
    }
    hear(tl, "swish", 3.2);
    hear(tl, "hop", 3.62);
    return 3.86;
  },
  arrive(tl, _el, at, star) {
    tl.fromTo(".finale__card", { y: () => window.innerHeight, rotate: -16, scale: 0.8 }, { y: 0, rotate: 0, scale: 1, duration: 1.25, ease: "elastic.out(1, 0.72)" }, at)
      .fromTo(".card__line", { scaleY: 0 }, { scaleY: 1, transformOrigin: "50% 100%", duration: 0.85, ease: "elastic.out(1, 0.5)", stagger: 0.1 }, at + 0.35)
      .fromTo(".card__star", { yPercent: 110, scaleY: 1.3 }, { yPercent: 0, scaleY: 1, duration: 1, ease: "elastic.out(1, 0.55)" }, at + 0.5)
      .call(() => star.current?.mood("wide"), [], at + 0.6)
      .call(() => star.current?.mood("rest"), [], at + 1.7)
      .fromTo(".card__stats > div", { yPercent: 130 }, { yPercent: 0, duration: 0.6, ease: "back.out(1.7)", stagger: 0.07 }, at + 0.75)
      .fromTo(".card__roast", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 }, at + 0.9)
      .fromTo(".finale__side", { autoAlpha: 0, y: 40 }, { autoAlpha: 1, y: 0, duration: 0.8, ease: "elastic.out(1, 0.7)" }, at + 1);
    hear(tl, "bang", at, { duck: 0.2 });
    hear(tl, "boing", at + 0.52, { gain: 0.6 });
    hear(tl, "sparkle", at + 0.72);
  },
};

function Finale(props: FinaleProps) {
  return <FinaleStage {...props} staging={lineup} />;
}

const finale0: Take<FinaleExtra> = {
  color: ({ reveal, reduced }) => (reveal && !reduced ? LINEUP : "#ffffff"),
  ink: () => INK,
  hold: () => Infinity,
  said: () => null,
  View: Finale,
};

export const finaleTakes: Takes<FinaleExtra> = [finale0, finale1, finale2];
