"use client";

import { formatNumber } from "@agentrecap/shared";
import { useRef } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { groundFor } from "@/lib/cast";
import { Fit, INK, clamp, hear, loop, note, usePointer, useScene, type SceneProps } from "../kit";
import type { Take } from "../variants";

/** A tapered horn as an outline, `grown` 0 to 1. Drawn for the right-hand side, root at the origin, one unit tall. */
function horn(grown: number, bend: number): string {
  const steps = 18;
  const left: string[] = [];
  const right: string[] = [];
  let x = 0;
  let y = 0;
  // Out from the head first, then up and back in on itself.
  let heading = -0.55;
  const step = (1.55 * grown) / steps;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const half = 0.17 * (1 - t) ** 0.8 * (0.35 + 0.65 * grown);
    const [nx, ny] = [-Math.sin(heading), Math.cos(heading)];
    left.push(`${(x + nx * half).toFixed(3)} ${(y + ny * half).toFixed(3)}`);
    right.unshift(`${(x - nx * half).toFixed(3)} ${(y - ny * half).toFixed(3)}`);
    heading -= (0.115 + bend * 0.05) * (0.4 + t * 1.2);
    x += Math.cos(heading) * step;
    y += Math.sin(heading) * step;
  }
  return `M${left.join("L")}L${right.join("L")}Z`;
}

/** One head, two growths. Every kindness feeds the halo and every curse feeds the horns. */
function Halo({ data, lead }: SceneProps) {
  const manners = data.manners!;
  const actor = useRef<ActorHandle>(null);
  const kind = useRef<HTMLSpanElement>(null);
  const rude = useRef<HTMLSpanElement>(null);
  const pointer = usePointer();
  const most = Math.max(1, manners.polite, manners.curses);
  // The crown is where the artwork starts, so a tall character wears them higher.
  const crown = lead.crown / 240;

  const root = useScene((tl, el, clock) => {
    const horns = Array.from(el.querySelectorAll<SVGPathElement>(".manners1__horn path"));
    const halo = el.querySelector<SVGGElement>(".manners1__ring")!;
    const ring = halo.querySelector("ellipse")!;
    const goal = { horns: manners.curses ? 0.2 + 0.8 * (manners.curses / most) : 0, halo: manners.polite ? 0.2 + 0.8 * (manners.polite / most) : 0 };
    const run = { t: 0, jolt: 0 };
    const grow = [0, 0, 0];
    const speed = [0, 0, 0];
    let tilt = 0;
    let turn = 0;

    const frame = (dt: number, time: number) => {
      const p = pointer.current;
      const lean = p ? clamp((p.x / el.clientWidth - 0.5) * 2, -1, 1) : 0;
      // Growth comes in spurts, a horn at a time.
      const spurt = (offset: number) => clamp((Math.floor(run.t * 5 + offset) + (run.t >= 1 ? 1 : 0)) / 5, 0, 1);
      const want = [goal.horns * spurt(0), goal.horns * spurt(0.5), goal.halo * spurt(0.25)];
      for (let i = 0; i < 3; i++) {
        speed[i] = speed[i]! + ((want[i]! - grow[i]!) * 150 - speed[i]! * 8.5) * dt;
        grow[i] = Math.max(0, grow[i]! + speed[i]! * dt);
      }
      const sway = Math.sin(time * 1.3) * 0.16;
      horns[0]!.setAttribute("d", horn(grow[0]!, sway - lean * 0.5 + speed[0]! * 0.12));
      horns[1]!.setAttribute("d", horn(grow[1]!, -sway + lean * 0.5 + speed[1]! * 0.12));
      turn += ((lean * 9 + run.jolt - tilt) * 60 - turn * 4) * dt;
      tilt += turn * dt;
      const g = grow[2]!;
      halo.setAttribute("transform", `translate(0 ${(-13 - g * 22 + Math.sin(time * 1.9) * 2.4).toFixed(2)}) rotate(${(tilt + Math.sin(time * 1.1) * 2.5).toFixed(2)}) scale(${(0.25 + g * 0.75).toFixed(3)})`);
      ring.style.strokeWidth = `${(5 + g * 13).toFixed(1)}`;
      halo.style.opacity = g > 0.02 ? "1" : "0";
    };
    const show = () => {
      if (kind.current) kind.current.textContent = formatNumber(Math.round(manners.polite * run.t));
      if (rude.current) rude.current.textContent = formatNumber(Math.round(manners.curses * run.t));
    };
    if (clock.reduced) {
      run.t = 1;
      for (let i = 0; i < 300; i++) frame(1 / 60, 0);
    }
    const stop = clock.reduced ? () => {} : loop(clock, frame);

    tl.fromTo(".manners1__lead", { yPercent: 95, scaleY: 1.25 }, { yPercent: 0, scaleY: 1, transformOrigin: "50% 100%", duration: 0.95, ease: "elastic.out(1, 0.6)" }, 0.05);
    note(tl, ".manners1__cue", 0.5);
    tl.fromTo(".manners1__count", { scale: 0 }, { scale: 1, duration: 0.7, ease: "elastic.out(1, 0.55)", stagger: 0.12 }, 0.6)
      .call(() => actor.current?.look({ x: el.clientWidth / 2, y: 0 }), [], 0.9)
      .call(() => actor.current?.mood("wide"), [], 1.1)
      .to(run, { t: 1, duration: 2.3, ease: "none", onUpdate: show, onComplete: show }, 0.9)
      // Each spurt is felt.
      .to(".manners1__lead", { keyframes: { scaleX: [1, 1.045, 1], scaleY: [1, 0.955, 1] }, transformOrigin: "50% 100%", duration: 0.24, repeat: 9, ease: "none" }, 0.96)
      .fromTo(".manners1__sash", { xPercent: -125, rotate: -14 }, { xPercent: 0, rotate: -3.5, duration: 0.42, ease: "power4.in" }, 3.42)
      .to(".manners1__lead", { keyframes: { x: [0, 34, -16, 7, 0], rotate: [0, 7, -4, 1.5, 0] }, duration: 0.75, ease: "none" }, 3.81)
      .call(() => {
        speed[0]! -= 3;
        speed[1]! += 3;
        turn += 160;
        actor.current?.look(null);
        actor.current?.mood(manners.curses > manners.polite ? "angry" : manners.curses > manners.polite * 0.4 ? "sly" : "happy");
      }, [], 3.83)
      .fromTo(".manners1__sash > div", { scaleX: 1.12, scaleY: 0.72 }, { scaleX: 1, scaleY: 1, duration: 0.8, ease: "elastic.out(1, 0.4)" }, 3.84);
    hear(tl, "boing", 0.1);
    for (let i = 0; i < 10; i++) hear(tl, "squeak", 0.96 + i * 0.24, { semi: i - 6, pan: i % 2 ? 0.4 : -0.4, gain: 0.8 });
    if (manners.polite > 0) hear(tl, "sparkle", 2.4, { gain: 0.6 });
    hear(tl, "swish", 3.6, { pan: -0.4 });
    hear(tl, "stamp", 3.84, { duck: 0.35 });
    hear(tl, manners.curses > manners.polite ? "aww" : "ooh", 4.08, { gain: 0.8 });
    note(tl, ".manners1__note", 4.3);
    return stop;
  });

  return (
    <section ref={root} className="scene manners1">
      <p className="line line--small manners1__cue">{manners.cue}</p>
      <p className="manners1__count">
        <span ref={kind}>{formatNumber(manners.polite)}</span> {manners.kind}
      </p>
      <p className="manners1__count manners1__count--rude">
        <span ref={rude}>{formatNumber(manners.curses)}</span> {manners.rude}
      </p>
      <div className="manners1__lead">
        <svg className="manners1__horn" viewBox="0 0 240 240" overflow="visible" aria-hidden="true" style={{ color: lead.tone === "#ff2f4e" ? INK : "#ff3b30" }}>
          <g transform={`translate(66 ${240 * crown + 46}) scale(-92 92)`}>
            <path fill="currentColor" />
          </g>
          <g transform={`translate(174 ${240 * crown + 46}) scale(92 92)`}>
            <path fill="currentColor" />
          </g>
        </svg>
        <Actor ref={actor} member={lead} />
        <svg className="manners1__halo" viewBox="0 0 240 240" overflow="visible" aria-hidden="true">
          <g transform={`translate(120 ${240 * crown})`}>
            <g className="manners1__ring">
              <ellipse rx="84" ry="21" fill="none" stroke="#ffd21f" />
            </g>
          </g>
        </svg>
      </div>
      <div className="manners1__sash">
        <div>
          <h2>
            <Fit sizer={manners.verdict}>{manners.verdict}</Fit>
          </h2>
        </div>
      </div>
      <p className="note manners1__note">{manners.note}</p>
    </section>
  );
}

export const manners1: Take = {
  color: ({ lead }) => groundFor(lead, ["#5cc8ff", "#ff9a4d"]),
  ink: () => INK,
  hold: () => 8.2,
  said: ({ data }) => {
    const m = data.manners!;
    return `${m.cue} ${formatNumber(m.polite)} ${m.kind}, ${formatNumber(m.curses)} ${m.rude}. ${m.verdict}. ${m.note}`;
  },
  View: Halo,
};
