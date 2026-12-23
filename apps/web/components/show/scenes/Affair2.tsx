"use client";

import gsap from "gsap";
import { useMemo, useRef, type CSSProperties } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { groundFor } from "@/lib/cast";
import { headOf, inkOn } from "../heads";
import { INK, Words, hear, loop, note, say, usePointer, useScene, type SceneProps } from "../kit";
import type { Take } from "../variants";

const PACE = 0.72;

/** They have a group chat. You are in it now. */
function Affair2({ data, lead }: SceneProps) {
  const affair = data.affair!;
  const { lovers, chat } = affair;
  const heads = useMemo(() => lovers.map((l, i) => headOf(l.color, `chat${i}`)), [lovers]);
  const faces = useRef<Array<ActorHandle | null>>([]);
  const you = useRef<ActorHandle>(null);
  const pointer = usePointer();

  const root = useScene((tl, el, clock) => {
    const thread = el.querySelector<HTMLElement>(".thread")!;
    const rows = gsap.utils.toArray<HTMLElement>(".msg");
    // The thread is laid out finished and held down by whatever has not been said yet.
    const bottom = thread.offsetHeight;
    const holds = rows.map((row) => Math.max(0, bottom - row.offsetTop - row.offsetHeight));
    const start = 0.36;
    tl.fromTo(".msg__avatar", { scale: 0 }, { scale: 1, duration: 0.5, ease: "back.out(2.4)", stagger: PACE }, start);
    rows.forEach((row, i) => {
      const at = start + i * PACE;
      const mine = i === rows.length - 1;
      tl.fromTo(thread, { y: i ? holds[i - 1]! : holds[0]! }, { y: holds[i]!, duration: 0.55, ease: "elastic.out(1, 0.75)", immediateRender: i === 0 }, at)
        .fromTo(row.querySelector(".msg__bubble"), { scale: 0, rotate: mine ? 12 : -12 }, { scale: 1, rotate: 0, duration: 0.75, ease: "elastic.out(1, 0.5)" }, at + 0.1)
        // It buzzes.
        .fromTo(".thread__buzz", { x: 0 }, { keyframes: { x: [0, 5, -5, 4, -3, 0] }, duration: 0.26, ease: "none" }, at + 0.12);
      if (!mine)
        tl.call(() => {
          faces.current[i]?.mood(i === 0 || i === chat.length - 1 ? "angry" : i % 2 ? "sly" : "wide");
          const r = el.querySelector(".chat__you")!.getBoundingClientRect();
          faces.current[i]?.look({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
        }, [], at + 0.2);
    });
    const end = start + rows.length * PACE;
    tl.fromTo(".chat__you", { yPercent: 120 }, { yPercent: 0, duration: 0.8, ease: "elastic.out(1, 0.55)" }, end - PACE - 0.1)
      .call(() => you.current?.mood("wide"), [], end - 0.5)
      .call(() => you.current?.mood("sad"), [], end + 1.6);
    rows.forEach((_, i) => {
      const at = start + i * PACE;
      const mine = i === rows.length - 1;
      if (!mine) hear(tl, "message", at + 0.12, { semi: [0, -5, 3, -2, 5][i % 5], pan: -0.2 });
      // Typing. Stopping. Typing.
      else for (const k of [0, 1, 2, 4, 5, 9, 10, 11]) hear(tl, "typing", at + 0.24 + k * 0.12, { pan: 0.3 });
    });
    hear(tl, "boing", end - PACE, { pan: 0.4 });
    say(tl, ".chat__line", 0.7);
    note(tl, ".chat__note", 1.4);
    if (clock.reduced) return;

    const dots = gsap.utils.toArray<HTMLElement>(".msg__dots i");
    const bubbles = gsap.utils.toArray<HTMLElement>(".msg__sway");
    const sway = bubbles.map(() => ({ x: 0, v: 0 }));
    return loop(clock, (dt, time) => {
      // Typing. Stopping. Typing.
      const nerve = Math.max(0, Math.min(1, Math.sin(time * 1.1) * 3 + 1.6));
      dots.forEach((dot, i) => {
        dot.style.transform = `translateY(${-Math.max(0, Math.sin(time * 8 - i * 0.9)) * 45 * nerve}%)`;
      });
      const p = pointer.current;
      const fresh = p && performance.now() - p.at < 120 ? p : null;
      bubbles.forEach((node, i) => {
        const s = sway[i]!;
        let push = 0;
        if (fresh) {
          const r = node.getBoundingClientRect();
          if (Math.abs(fresh.y - r.top - r.height / 2) < r.height * 0.8 && fresh.x > r.left - 40 && fresh.x < r.right + 40) push = gsap.utils.clamp(-900, 900, fresh.vx) * 2.2;
        }
        s.v += (push - s.x * 170 - s.v * 9) * dt;
        s.x += s.v * dt;
        node.style.transform = `translateX(${s.x}px) skewX(${gsap.utils.clamp(-14, 14, -s.v * 0.02)}deg)`;
      });
    });
  });

  return (
    <section ref={root} className="scene chat">
      <div className="chat__phone">
        <div className="thread__buzz">
          <ul className="thread" data-long={chat.length > 5 ? "" : undefined}>
            {chat.map((m, i) => {
              const tone = lovers[m.from]!.color;
              return (
                <li key={i} className="msg" style={{ "--tone": tone, "--on": inkOn(tone) } as CSSProperties}>
                  <div className="msg__avatar">
                    <Actor
                      ref={(h) => {
                        faces.current[i] = h;
                      }}
                      member={heads[m.from]!}
                    />
                  </div>
                  <div className="msg__sway">
                    <p className="msg__bubble">
                      <span>{lovers[m.from]!.name}</span>
                      {m.text}
                    </p>
                  </div>
                </li>
              );
            })}
            <li className="msg msg--mine">
              <div className="msg__sway">
                <p className="msg__bubble msg__dots">
                  <i />
                  <i />
                  <i />
                </p>
              </div>
            </li>
          </ul>
        </div>
      </div>
      <div className="chat__you">
        <Actor ref={you} member={lead} />
      </div>
      <div className="scene__copy chat__copy">
        <h2 className="line chat__line">
          <Words>{affair.line}</Words>
        </h2>
        <p className="note chat__note">{affair.note}</p>
      </div>
    </section>
  );
}

export const affair2: Take = {
  color: ({ lead }) => groundFor(lead, ["#c9f27b", "#d9ccff"]),
  ink: () => INK,
  hold: ({ data }) => 4.6 + data.affair!.chat.length * PACE,
  said: ({ data: { affair } }) => `${affair!.line} ${affair!.note} ${affair!.chat.map((m) => `${affair!.lovers[m.from]!.name}: ${m.text}`).join(" ")}`,
  View: Affair2,
};
