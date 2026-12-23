"use client";

import gsap from "gsap";
import { useMemo, useRef, type CSSProperties } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { groundFor } from "@/lib/cast";
import { climb } from "@/lib/show";
import { Fit, Words, hear, loop, note, say, usePointer, useScene, type SceneProps } from "../kit";
import type { Take } from "../variants";

/** Topsoil first. */
const STRATA = ["#e4570f", "#d42a55", "#a3249a", "#6a24b8", "#3f22a8", "#2b1c86"];
/** Height of one stratum, in screens. */
const BAND = 0.85;
/** Things people leave in the ground. */
const FINDS = ["{ }", ";", "//", "null", "?", "&&", "TODO", "( )", "404", "=>", "#", "[ ]"];

/** The last few powers of ten on the way down. */
function marksFor(total: number): number[] {
  const deepest = Math.floor(Math.log10(Math.max(1, total)));
  const first = Math.max(0, deepest - 4);
  return Array.from({ length: deepest - first + 1 }, (_, i) => 10 ** (first + i));
}

/** A long way down. Every stratum is ten times deeper than the one before. */
function Damage2({ data, lead }: SceneProps) {
  const { damage } = data;
  const count = useRef<HTMLSpanElement>(null);
  const actor = useRef<ActorHandle>(null);
  const pointer = usePointer();
  const marks = useMemo(() => marksFor(damage.exact), [damage.exact]);
  const first = marks[0]!;
  const depth = 1 + Math.log10(Math.max(1, damage.exact / first));
  const bottom = groundFor(lead, ["#140a3d", "#2438d8"]);
  const pool = groundFor(lead, ["#ffd84a", "#8fe3ff"]);
  const read = (n: number) => damage.at((n / damage.exact) * damage.total);

  const root = useScene((tl, el, clock) => {
    const H = el.clientHeight;
    const world = el.querySelector<HTMLElement>(".shaft__world")!;
    const finds = gsap.utils.toArray<HTMLElement>(".shaft__find");
    const beam = el.querySelector<HTMLElement>(".shaft__beam")!;
    const fall = { at: 0 };
    let shown = "";
    const drop = () => {
      const d = fall.at;
      world.style.transform = `translateY(${-d * BAND * H}px)`;
      // Nearer the eye, so it goes by faster than the wall it is stuck in.
      finds.forEach((f, i) => {
        f.style.transform = `translateY(${(Number(f.dataset.at) - d) * H * (i % 3) * 0.22}px) rotate(${(i * 47) % 50 - 25}deg)`;
      });
      const text = climb(damage, d >= depth ? 1 : (d < 1 ? d * first : first * 10 ** (d - 1)) / damage.exact);
      if (count.current && text !== shown) count.current.textContent = shown = text;
    };
    drop();
    const end = 3.35;
    gsap.set(".shaft__lead", { transformOrigin: "50% 55%" });
    tl.fromTo(".shaft__value", { yPercent: -180, scaleY: 1.6 }, { yPercent: 0, scaleY: 1, duration: 0.8, ease: "elastic.out(1, 0.6)" }, 0.05)
      // Stands on nothing for a moment. Looks down. Goes.
      .fromTo(".shaft__lead", { y: -H * 0.95 }, { y: -H * 0.27, duration: 0.5, ease: "back.out(1.4)" }, 0)
      .call(() => actor.current?.look({ x: el.clientWidth * 0.6, y: H * 2 }), [], 0.45)
      .call(() => actor.current?.mood("wide"), [], 0.5)
      .to(fall, { at: depth, duration: end - 0.8, ease: "power2.in", onUpdate: drop, onComplete: drop }, 0.8)
      .to(".shaft__lead", { rotate: -720, duration: end - 0.8, ease: "power1.in" }, 0.8)
      .to(".shaft__lead", { y: -H * 0.34, scaleY: 1.14, scaleX: 0.9, duration: end - 1.1, ease: "sine.inOut" }, 0.8)
      .to(".shaft__lead", { y: 0, duration: 0.3, ease: "power2.in" }, end - 0.3)
      .fromTo(".shaft__pool", { scale: 0 }, { scale: 1, duration: 0.7, ease: "elastic.out(1, 0.6)" }, end - 0.12)
      .set(".shaft__lead", { transformOrigin: "50% 92%", rotate: 0 }, end)
      .to(".shaft__lead", { scaleY: 0.5, scaleX: 1.42, duration: 0.09, ease: "power2.out" }, end)
      .to(".shaft__lead", { scaleY: 1, scaleX: 1, duration: 1.2, ease: "elastic.out(1, 0.32)" }, end + 0.14)
      .fromTo(".shaft__shake", { y: 0 }, { keyframes: { y: [0, 26, -18, 11, -6, 3, 0] }, duration: 0.55, ease: "none" }, end)
      .fromTo(
        ".shaft__puff",
        { autoAlpha: 1, scale: 0.4, x: 0, y: 0 },
        { x: (i: number) => (i - 2.5) * H * 0.115, y: (i: number) => -H * (0.03 + 0.03 * (i % 3)), scale: 1.2, duration: 0.55, ease: "expo.out", immediateRender: false },
        end,
      )
      .to(".shaft__puff", { scale: 0, duration: 0.45, ease: "power2.in", stagger: 0.03 }, end + 0.4)
      .fromTo(beam, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5 }, end + 0.1)
      .call(() => actor.current?.mood("shut"), [], end)
      .call(() => {
        actor.current?.look(null);
        actor.current?.mood("sad");
      }, [], end + 0.9);
    gsap.set(".shaft__puff", { autoAlpha: 0 });
    hear(tl, "boing", 0.1);
    hear(tl, "gulp", 0.46, { gain: 0.7 });
    hear(tl, "fall", 0.82);
    hear(tl, "bang", end, { duck: 0.5 });
    hear(tl, "boing", end + 0.14, { semi: -5 });
    note(tl, ".shaft__label", end + 0.25);
    say(tl, ".shaft__line", end + 0.45);
    note(tl, ".shaft__note", end + 1);
    if (clock.reduced) return;

    // Somebody up there is still looking for you.
    let swing = 0;
    return loop(clock, (dt, time) => {
      const p = pointer.current;
      const seat = beam.offsetLeft + beam.offsetWidth / 2;
      const to = p && performance.now() - p.at < 2500 ? gsap.utils.clamp(-26, 20, ((seat - p.x) / H) * 34) : Math.sin(time * 0.8) * 3.5;
      swing += (to - swing) * (1 - Math.exp(-dt * 3.5));
      beam.style.transform = `rotate(${swing}deg)`;
    });
  });

  const hues = [...STRATA.slice(0, marks.length), bottom];

  return (
    <section ref={root} className="scene shaft" style={{ "--pool": pool } as CSSProperties}>
      <div className="shaft__shake">
        <div className="shaft__world" aria-hidden="true">
          {hues.map((hue, i) => (
            <div key={i} className="shaft__band" style={{ top: `${i * BAND * 100}dvh`, height: `${i === hues.length - 1 ? 260 : BAND * 100 + 1}dvh`, background: hue }}>
              {i > 0 ? (
                <svg className="shaft__edge" viewBox="0 0 100 10" preserveAspectRatio="none" fill={hue}>
                  <path d={i % 2 ? "M0 10V6Q12 0 26 5T52 4 78 6 100 2V10Z" : "M0 10V2Q14 8 30 4T58 6 82 1 100 6V10Z"} />
                </svg>
              ) : null}
              {i > 0 ? <span className="shaft__mark">{read(marks[i - 1]!)}</span> : null}
              {[0, 1].map((k) => (
                <span
                  key={k}
                  className="shaft__find"
                  data-at={i + k * 0.4}
                  style={{ left: `${((i * 2 + k) * 41 + 4) % 78}%`, top: `${14 + k * 38}dvh` }}
                >
                  {FINDS[(i * 2 + k) % FINDS.length]}
                </span>
              ))}
            </div>
          ))}
        </div>
        <div className="shaft__beam" aria-hidden="true" />
        <div className="shaft__pool" />
        {Array.from({ length: 6 }, (_, i) => (
          <i key={i} className="shaft__puff" />
        ))}
        <div className="shaft__lead">
          <Actor ref={actor} member={lead} />
        </div>
      </div>
      <Fit sizer={damage.value} className="shaft__value">
        <span ref={count}>{damage.value}</span>
      </Fit>
      <div className="shaft__copy">
        <p className="line line--small shaft__label">{damage.label}</p>
        <h2 className="line shaft__line">
          <Words>{damage.line}</Words>
        </h2>
        <p className="note shaft__note">{damage.note}</p>
      </div>
    </section>
  );
}

export const damage2: Take = {
  color: () => STRATA[0]!,
  ink: () => "#ffffff",
  hold: () => 8.2,
  said: ({ data: { damage } }) => `${damage.value} ${damage.label} ${damage.line} ${damage.note}`,
  View: Damage2,
};
