"use client";

import gsap from "gsap";
import { useContext, useMemo, useRef } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { ClockContext, Fit, Words, hear, loop, say, usePointer, useScene, type SceneProps } from "../kit";
import type { Take, TitleExtra } from "../variants";

const SVG = "http://www.w3.org/2000/svg";
/** Share of the eye the digits are allowed to roam in. The lead's own pupils may be far smaller. */
const ROOM = 0.87;

/** A stand-off. The camera crashes in on the eyes, they blink, and the year is looking at you. */
function Title1({ data, lead, name, landed }: SceneProps & TitleExtra) {
  const plain = useRef<ActorHandle>(null);
  const dated = useRef<ActorHandle>(null);
  const { reduced } = useContext(ClockContext);
  const pointer = usePointer();
  const who = data.hello.who(name);
  const year = String(data.year);
  const stare = useMemo(() => ({ ...lead, pupil: ROOM, sleepy: false, lid: { top: 0, bottom: 0, tilt: 0 } }), [lead]);

  const root = useScene((tl, el, clock) => {
    const W = el.clientWidth;
    const H = el.clientHeight;
    const lens = el.querySelector<HTMLElement>(".title1__lens")!;
    const star = el.querySelector<HTMLElement>(".star")!;
    const seat = { x: star.offsetLeft, y: star.offsetTop, unit: star.offsetWidth / 240 };
    const [a, b] = lead.eyes;
    const eyes = { x: seat.x + ((a.x + b.x) / 2) * seat.unit, y: seat.y + ((a.y + b.y) / 2) * seat.unit };
    const top = el.querySelector<HTMLElement>(".title1__bar--top")!.offsetHeight;
    const open = H - top - el.querySelector<HTMLElement>(".title1__bar--bottom")!.offsetHeight;
    const near = Math.min((W * 0.88) / ((b.x + b.r - a.x + a.r) * seat.unit), (open * 0.9) / (Math.max(a.r, b.r) * 2 * seat.unit));
    const aim = { x: W / 2 - eyes.x, y: top + open / 2 - eyes.y };

    // The date takes the place of the pupils, so it looks around like they did.
    const digits = lead.eyes.map((eye, i) => {
      const text = document.createElementNS(SVG, "text");
      text.textContent = i === 0 ? year.slice(0, 2) : year.slice(2);
      text.setAttribute("font-size", String(eye.r * 1.62));
      text.setAttribute("y", String(eye.r * 1.62 * 0.338));
      text.setAttribute("fill", lead.iris);
      dated.current!.el!.querySelector(`[data-eye="${i}"] [data-pupil]`)!.append(text);
      return text;
    });

    // Not promoted to a layer: a scaled-up bitmap of a face is no close-up.
    gsap.set(lens, { transformOrigin: `${eyes.x}px ${eyes.y}px`, force3D: false });
    const swap = () => {
      el.dataset.stare = "";
      dated.current?.mood("wide");
    };
    if (!landed) tl.fromTo(star, { yPercent: 80, scaleY: 1.2 }, { yPercent: 0, scaleY: 1, transformOrigin: "50% 100%", duration: 0.7, ease: "back.out(1.5)" }, 0);
    const t = landed ? 0.25 : 0.7;
    tl.call(() => plain.current?.mood("sly"), [], t)
      // Two crash zooms, held a beat too long.
      .to(lens, { x: aim.x * 0.35, y: aim.y * 0.35, scale: 1 + (near - 1) * 0.3, duration: 0.22, ease: "expo.out", force3D: false }, t + 0.1)
      .fromTo(".title1__bar--top", { yPercent: -101 }, { yPercent: -52, duration: 0.22, ease: "expo.out" }, t + 0.1)
      .fromTo(".title1__bar--bottom", { yPercent: 101 }, { yPercent: 52, duration: 0.22, ease: "expo.out" }, t + 0.1)
      .to(lens, { x: aim.x, y: aim.y, scale: near, duration: 0.95, ease: "elastic.out(1, 0.62)", force3D: false }, t + 0.75)
      .to(".title1__bar--top, .title1__bar--bottom", { yPercent: 0, duration: 0.8, ease: "elastic.out(1, 0.7)" }, t + 0.75)
      .fromTo(".title1__who", { scaleX: 1.5, autoAlpha: 0 }, { scaleX: 1, autoAlpha: 1, transformOrigin: "0 50%", duration: 0.8, ease: "elastic.out(1, 0.6)" }, t + 0.85)
      .call(() => plain.current?.mood("shut"), [], t + 1.35)
      .call(swap, [], t + 1.65)
      .fromTo(digits, { scaleY: 0.4, scaleX: 1.3, svgOrigin: "0 0", smoothOrigin: false }, { scaleY: 1, scaleX: 1, svgOrigin: "0 0", smoothOrigin: false, duration: 0.9, ease: "elastic.out(1, 0.4)", stagger: 0.07 }, t + 1.68);
    say(tl, ".title1__line", t + 2.2);
    hear(tl, "swish", t);
    hear(tl, "thud", t + 0.12);
    hear(tl, "bang", t + 0.75, { duck: 0.35 });
    hear(tl, "tick", t + 1.35);
    hear(tl, "pop", t + 1.68);
    hear(tl, "pop", t + 1.76, { semi: 5 });

    if (clock.reduced) return;
    const drift = el.querySelector<HTMLElement>(".title1__drift")!;
    const at = { x: 0, y: 0 };
    return loop(clock, (dt, time) => {
      const p = pointer.current;
      const k = 1 - Math.exp(-dt * 3);
      at.x += ((p ? (p.x / W - 0.5) * -W * 0.035 : 0) - at.x) * k;
      at.y += ((p ? (p.y / H - 0.5) * -H * 0.04 : 0) - at.y) * k;
      const deep = el.dataset.stare === undefined ? 0 : 1;
      drift.style.transform = `translate(${at.x * deep + Math.sin(time * 0.7) * 5 * deep}px, ${at.y * deep + Math.sin(time * 1.1) * 6 * deep}px)`;
    });
  });

  return (
    <section ref={root} className="scene title1">
      <div className="title1__drift">
        <div className="title1__lens">
          <div className="star">
            <Actor ref={plain} member={lead} className="title1__plain" />
            <Actor ref={dated} member={stare} mood={reduced ? "wide" : "shut"} className="title1__dated" />
          </div>
        </div>
      </div>
      <h1>
        <span className="title1__bar title1__bar--top">
          <Fit sizer={who} className="title1__who">
            {who}
          </Fit>
        </span>
        <span className="hush">{` ${year}`}</span>
      </h1>
      <p className="title1__bar title1__bar--bottom">
        <Words className="line title1__line">{data.hello.bubble}</Words>
      </p>
    </section>
  );
}

export const title1: Take<TitleExtra> = {
  color: ({ lead, landed }) => landed?.bg ?? lead.paper[0]![0],
  ink: ({ lead, landed }) => landed?.ink ?? lead.paper[0]![1],
  hold: () => 6,
  said: ({ data, name }) => `${data.hello.who(name)} ${data.year}. ${data.hello.bubble}`,
  View: Title1,
};
