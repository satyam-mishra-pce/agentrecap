"use client";

import { useRef, type CSSProperties } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { groundFor } from "@/lib/cast";
import { INK, Words, clamp, hear, loop, note, say, usePointer, useScene, type SceneProps } from "../kit";
import type { Take } from "../variants";
import { scatter } from "./scatter";

const PLASTIC = ["#ff3b30", "#3350ff", "#0c8a72", "#8a2be2", "#ff7a1a"];
/** How badly each mark holds on, 0 to 1. */
const SLIP: Record<string, number> = { C: 0.12, D: 0.55, F: 1 };

/** The report goes on the fridge in letter magnets. The good ones stick. */
function Fridge({ data, lead }: SceneProps) {
  const report = data.report!;
  const actor = useRef<ActorHandle>(null);
  const pointer = usePointer();
  // The lead waits under whichever letter is going to need catching.
  const slips = report.grades.map((g) => SLIP[g.grade.charAt(0)] ?? 0);
  const worst = slips.lastIndexOf(Math.max(...slips));
  const side = worst < 2 ? "left" : "right";

  const root = useScene((tl, el, clock) => {
    const letters = Array.from(el.querySelectorAll<HTMLElement>(".magnet__grade"));
    const w = el.clientWidth;
    const drop = letters[0]!.offsetHeight * (w < el.clientHeight * 0.95 ? 0.12 : 0.27);
    const state = letters.map(() => ({ on: false, a: 0, va: 0, y: 0, vy: 0, to: 0, tilt: 0 }));
    const seats = letters.map((l) => {
      const r = l.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width };
    });

    const frame = (dt: number, time: number) => {
      const p = pointer.current;
      const near = p && performance.now() - p.at < 140 ? p : null;
      letters.forEach((letter, i) => {
        const s = state[i]!;
        if (!s.on) return;
        const seat = seats[i]!;
        const loose = 0.35 + slips[i]! * 0.65;
        if (near && Math.hypot(near.x - seat.x, near.y - seat.y - s.y) < seat.r * 0.62) s.va += clamp(near.vx, -1400, 1400) * 0.28 * loose * dt * 60 * 0.05;
        // It hangs from its top, so a weak one swings like a sign with one screw.
        s.va += ((s.tilt - s.a) * 62 - s.va * (2.2 + (1 - loose) * 6) + Math.sin(time * 1.5 + i * 2) * 9 * slips[i]!) * dt;
        s.a += s.va * dt;
        // Slides by fits and starts: it only moves while it is not gripping.
        const grip = Math.sin(time * 7 + i * 1.7) > 0.1 ? 1 : 0.12;
        s.y += (s.to - s.y) * (1 - Math.exp(-dt * 5 * grip));
        letter.style.transform = `translate3d(0, ${s.y}px, 0) rotate(${s.a}deg)`;
      });
    };
    const settle = (i: number) => {
      const s = state[i]!;
      s.to = slips[i]! * drop;
      s.tilt = slips[i]! * (i % 2 ? -17 : 15) + scatter(i, 2) * 3;
    };
    if (clock.reduced) {
      state.forEach((s, i) => {
        s.on = true;
        settle(i);
        Object.assign(s, { y: s.to, a: s.tilt });
      });
      frame(0.0001, 0);
    }
    const stop = clock.reduced ? () => {} : loop(clock, frame);

    tl.fromTo(".report1__lead", { yPercent: 105 }, { yPercent: 0, duration: 0.7, ease: "back.out(1.6)" }, 0.1);
    letters.forEach((letter, i) => {
      const at = 0.44 + i * 0.48;
      const g = report.grades[i]!;
      tl.fromTo(`.magnet:nth-child(${i + 1}) .magnet__slip`, { yPercent: -60, rotate: scatter(i, 4) * 30, autoAlpha: 0 }, { yPercent: 0, rotate: scatter(i, 6) * 2.4, autoAlpha: 1, duration: 0.3, ease: "power3.out" }, at - 0.1);
      if (!clock.reduced) {
        tl.fromTo(letter, { scale: 2.6, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.2, ease: "power4.in" }, at + 0.08)
          .fromTo(letter.firstElementChild!, { scaleX: 1.22, scaleY: 0.72 }, { scaleX: 1, scaleY: 1, duration: 0.7, ease: "elastic.out(1, 0.4)" }, at + 0.28)
          .call(() => {
            state[i]!.on = true;
            state[i]!.va = scatter(i, 9) * 90;
            actor.current?.look(seats[i]!);
            actor.current?.mood(slips[i]! > 0.3 ? "wide" : /^A/.test(g.grade) ? "happy" : "rest");
          }, [], at + 0.29)
          .call(() => settle(i), [], at + 0.85);
      }
      // The whole door feels each one land.
      tl.fromTo(".report1__shake", { x: 0 }, { keyframes: { x: [0, 5, -4, 2, 0] }, duration: 0.24, ease: "none" }, at + 0.28);
    });
    const end = 0.6 + letters.length * 0.48;
    letters.forEach((_, i) => {
      hear(tl, "magnet", 0.72 + i * 0.48, { semi: -i });
      if (slips[i]! > 0.3) hear(tl, "squeak", 1.32 + i * 0.48, { semi: -8 - i, gain: slips[i]! });
      else hear(tl, "wood", 0.72 + i * 0.48, { semi: 12 });
    });
    hear(tl, slips.filter((s) => s > 0.3).length > 1 ? "aww" : "ooh", end + 0.4);
    say(tl, ".report1__verdict", end + 0.45);
    note(tl, ".report1__remark", end + 0.95);
    tl.call(() => {
      actor.current?.look(slips[worst]! > 0.3 ? { x: seats[worst]!.x, y: seats[worst]!.y } : null);
      actor.current?.mood(slips[worst]! > 0.3 ? "sad" : "happy");
    }, [], end + 0.9).call(() => actor.current?.look(null), [], end + 2.6);
    return stop;
  });

  return (
    <section ref={root} className="scene report1">
      <div className="report1__shake">
        <ul className="report1__door">
          {report.grades.map((g, i) => (
            <li key={g.subject} className="magnet" style={{ "--paint": PLASTIC[i % PLASTIC.length] } as CSSProperties}>
              <p className="magnet__slip">
                <b>{g.subject}</b> {g.note}
              </p>
              <span className="magnet__grade" data-plus={g.grade.length > 1 ? "" : undefined}>
                <span style={{ display: "inline-block" }}>
                  {g.grade.charAt(0)}
                  {g.grade.length > 1 ? <sup>{g.grade.slice(1)}</sup> : null}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="report1__foot" data-side={side === "left" ? "right" : "left"}>
        <h2 className="line report1__verdict">
          <Words>{`${report.verdict}.`}</Words>
        </h2>
        <p className="note report1__remark">
          {report.remark} <span>{report.signed}</span>
        </p>
      </div>
      <div className="report1__lead" data-side={side}>
        <Actor ref={actor} member={lead} />
      </div>
    </section>
  );
}

export const report1: Take = {
  color: ({ lead }) => groundFor(lead, ["#ffd76a", "#a9dcff"]),
  ink: () => INK,
  hold: () => 9,
  said: ({ data }) => {
    const { grades, verdict, remark, signed } = data.report!;
    return `${grades.map((g) => `${g.subject}, ${g.grade}, ${g.note}`).join(". ")}. ${verdict}. ${remark} ${signed}`;
  },
  View: Fridge,
};
