"use client";

import gsap from "gsap";
import { useRef } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { Fit, hear, loop, usePointer, useScene, type SceneProps } from "../kit";
import type { Take, TitleExtra } from "../variants";

/** The year as four walls that shove each other about. The lead moves into the zero. */
function Title2({ data, lead, name, landed }: SceneProps & TitleExtra) {
  const jumper = useRef<ActorHandle>(null);
  const tenant = useRef<ActorHandle>(null);
  const pointer = usePointer();
  const who = data.hello.who(name);
  const digits = String(data.year).split("");
  const home = digits.indexOf("0");

  const root = useScene((tl, el, clock) => {
    const grid = el.querySelector<HTMLElement>(".title2__grid")!;
    const cells = Array.from(el.querySelectorAll<HTMLElement>(".title2__cell"));
    const W = grid.clientWidth;
    const H = grid.clientHeight;
    const box = grid.getBoundingClientRect();
    const tall = window.innerHeight > window.innerWidth * 1.05;
    const across = tall ? 2 : 4;
    const gap = Math.min(16, W * 0.018);
    const rowH = tall ? (H - gap) / 2 : H;
    const base = (W - gap * (across - 1)) / across;
    const walls = cells.map((node, i) => ({ node, w: base, v: 0, row: Math.floor(i / across), col: i % across }));
    let awake = 0;

    const shove = (dt: number, time: number) => {
      const p = pointer.current;
      const near = p && performance.now() - p.at < 1800 ? p : null;
      for (let row = 0; row < walls.length / across; row++) {
        const line = walls.filter((w) => w.row === row);
        const room = W - gap * (across - 1);
        const want = line.map((wall, i) => {
          let pull = 1 + 0.16 * Math.sin(time * 1.25 + i * 1.9 + row * 1.3) * awake;
          if (walls.indexOf(wall) === home) pull += 1.05 * awake;
          if (near && near.y > box.top + row * (rowH + gap) && near.y < box.top + row * (rowH + gap) + rowH) {
            const mid = box.left + (i + 0.5) * (W / across);
            pull += 0.75 * Math.exp(-(((near.x - mid) / (W / across)) ** 2) * 1.6);
          }
          return pull;
        });
        const sum = want.reduce((a, b) => a + b, 0);
        line.forEach((wall, i) => {
          wall.v += (((want[i]! / sum) * room - wall.w) * 120 - wall.v * 11) * dt;
          wall.w = Math.max(base * 0.35, wall.w + wall.v * dt);
        });
        const real = line.reduce((a, w) => a + w.w, 0);
        let x = 0;
        for (const wall of line) {
          const w = (wall.w / real) * room;
          const at = `translate(${x}px, ${row * (rowH + gap)}px)`;
          if (walls.indexOf(wall) === home) {
            wall.node.style.width = `${w}px`;
            wall.node.style.transform = at;
          } else wall.node.style.transform = `${at} scaleX(${w / base})`;
          x += w + gap;
        }
      }
    };
    walls.forEach((wall) => {
      wall.node.style.width = `${base}px`;
      wall.node.style.height = `${rowH}px`;
    });
    if (clock.reduced) {
      awake = 1;
      for (let i = 0; i < 240; i++) shove(1 / 60, 0);
    } else shove(0.001, 0);

    const t = landed ? 0.2 : 0.62;
    gsap.set(".star", { transformOrigin: "50% 100%" });
    if (!landed) tl.fromTo(".star", { yPercent: 80, scaleY: 1.25 }, { yPercent: 0, scaleY: 1, duration: 0.6, ease: "back.out(1.6)" }, 0);
    tl.call(() => jumper.current?.mood("wide"), [], t)
      .to(".star", { scaleY: 0.72, scaleX: 1.16, duration: 0.3, ease: "power2.out" }, t)
      .to(".star", { y: -window.innerHeight * 1.25, scaleY: 1.22, scaleX: 0.7, duration: 0.42, ease: "power2.in" }, t + 0.3)
      .set(".star", { autoAlpha: 0 }, t + 0.74)
      .fromTo(".title2__rise", { yPercent: 125, scaleY: 1.5 }, { yPercent: 0, scaleY: 1, transformOrigin: "50% 100%", duration: 0.95, ease: "elastic.out(1, 0.68)", stagger: 0.07 }, t + 0.42)
      .fromTo(".title2__who", { yPercent: -260, scaleY: 1.7 }, { yPercent: 0, scaleY: 1, duration: 0.85, ease: "elastic.out(1, 0.6)" }, t + 0.75)
      .fromTo(".title2__tenant", { yPercent: -260, scaleY: 1.4, scaleX: 0.8 }, { yPercent: 0, scaleY: 1, scaleX: 1, duration: 0.34, ease: "power2.in" }, t + 1.2)
      .to(".title2__tenant", { scaleY: 0.7, scaleX: 1.2, transformOrigin: "50% 100%", duration: 0.09, ease: "power2.out" }, t + 1.54)
      .to(".title2__tenant", { scaleY: 1, scaleX: 1, duration: 1, ease: "elastic.out(1, 0.35)" }, t + 1.63)
      .call(() => {
        // It needs more room than a zero usually has.
        awake = 1;
        walls[home]!.v += W * 1.5;
        tenant.current?.mood("wide");
      }, [], t + 1.54)
      .call(() => tenant.current?.mood("rest"), [], t + 2.7)
      .fromTo(".title2__note", { scale: 2.6, autoAlpha: 0, rotate: 14 }, { scale: 1, autoAlpha: 1, rotate: -5, duration: 0.2, ease: "power3.in" }, t + 2.25)
      .fromTo(".title2__grid", { y: 0 }, { keyframes: { y: [0, 8, -4, 0] }, duration: 0.3, ease: "none" }, t + 2.45);
    hear(tl, "squeak", t + 0.05, { semi: -9 });
    hear(tl, "hop", t + 0.34, { semi: -3 });
    cells.forEach((_, i) => hear(tl, "thud", t + 0.5 + i * 0.07, { semi: i * 2, gain: 0.6, pan: i * 0.3 - 0.45 }));
    hear(tl, "swish", t + 0.8);
    hear(tl, "bang", t + 1.54, { gain: 0.8, duck: 0.3 });
    hear(tl, "boing", t + 1.6);
    hear(tl, "stamp", t + 2.45, { duck: 0.3 });
    return clock.reduced ? undefined : loop(clock, shove);
  });

  return (
    <section ref={root} className="scene title2">
      <h1>
        <Fit sizer={who} className="title2__who">
          {who}
        </Fit>{" "}
        <span className="hush">{data.year}</span>
      </h1>
      <div className="title2__grid" aria-hidden="true">
        {digits.map((digit, i) => (
          <div key={i} className="title2__cell">
            <div className="title2__rise">
              {i === home ? (
                <div className="title2__zero">
                  <div className="title2__tenant">
                    <Actor ref={tenant} member={lead} />
                  </div>
                </div>
              ) : (
                <Fit sizer={digit}>{digit}</Fit>
              )}
            </div>
          </div>
        ))}
      </div>
      <p className="title2__note">{data.hello.bubble}</p>
      <div className="star">
        <Actor ref={jumper} member={lead} />
      </div>
    </section>
  );
}

export const title2: Take<TitleExtra> = {
  color: ({ lead, landed }) => landed?.bg ?? lead.paper[0]![0],
  ink: ({ lead, landed }) => landed?.ink ?? lead.paper[0]![1],
  hold: () => 6,
  said: ({ data, name }) => `${data.hello.who(name)} ${data.year}. ${data.hello.bubble}`,
  View: Title2,
};
