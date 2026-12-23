"use client";

import { useMemo, useRef } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { AGENT, CAST, groundFor } from "@/lib/cast";
import { Words, hear, loop, note, say, usePointer, useScene, type SceneProps } from "../kit";
import type { Take } from "../variants";
import { scatter } from "./scatter";

const FAIL = /^[DF]/;
/** The ones with the best faces for the job, sternest first. */
const PANEL = ["toxic_tech_lead", "middle_manager", "agi_insurance_buyer", "spec_doc_novelist", "caveman_prompter", "sunk_cost_gladiator"];

/** Five colleagues, five score cards, no appeal. */
function Judges({ data, lead }: SceneProps) {
  const report = data.report!;
  const actor = useRef<ActorHandle>(null);
  const judges = useRef<Array<ActorHandle | null>>([]);
  const pointer = usePointer();
  // Nobody sits on their own panel. That includes whoever the finale is about to reveal.
  const panel = useMemo(
    () => PANEL.map((id) => CAST.find((m) => m.id === id)!).filter((m) => m !== lead && m !== data.character && m !== AGENT),
    [lead, data.character],
  );

  const root = useScene((tl, el, clock) => {
    const cards = Array.from(el.querySelectorAll<HTMLElement>(".judge__card"));
    const faces = Array.from(el.querySelectorAll<HTMLElement>(".judge__face"));
    const seats = cards.map((c) => c.parentElement!.getBoundingClientRect());
    const up = cards.map(() => false);
    const wave = cards.map(() => ({ a: 0, v: 0 }));

    const frame = (dt: number, time: number) => {
      const p = pointer.current;
      const near = p && performance.now() - p.at < 160 ? p : null;
      cards.forEach((card, i) => {
        const s = wave[i]!;
        const seat = seats[i]!;
        const over = near && near.x > seat.left && near.x < seat.right && near.y > seat.top && near.y < seat.bottom;
        s.v += (-s.a * 70 - s.v * 4.5 + (over ? near.vx * 0.5 : 0)) * dt;
        s.a += s.v * dt;
        const idle = up[i] ? Math.sin(time * 1.7 + i * 1.3) * 2.2 : 0;
        (card.firstElementChild as HTMLElement).style.transform = `rotate(${s.a + idle}deg)`;
        // They lean in when you come near and breathe when you do not.
        faces[i]!.style.transform = `translateY(${Math.sin(time * 1.9 + i * 2.1) * 1.3 - (over ? 5 : 0)}%)`;
      });
    };
    const stop = clock.reduced ? () => {} : loop(clock, frame);

    tl.fromTo(".judge__desk", { yPercent: 100 }, { yPercent: 0, duration: 0.5, ease: "power4.out", stagger: 0.05 }, 0)
      .fromTo(".judge__face > svg", { yPercent: 115 }, { yPercent: 0, duration: 0.75, ease: "back.out(1.7)", stagger: { each: 0.07, from: "center" } }, 0.25)
      .fromTo(".report2__lead", { xPercent: -160 }, { xPercent: 0, duration: 0.8, ease: "back.out(1.5)" }, 0.4)
      .call(() => actor.current?.look({ x: el.clientWidth / 2, y: el.clientHeight * 0.3 }), [], 0.6);
    // No judge goes in the order you expect.
    const order = [2, 0, 4, 1, 3].filter((i) => i < cards.length);
    order.forEach((i, turn) => {
      const at = 1.08 + turn * 0.48;
      const g = report.grades[i]!;
      const fail = FAIL.test(g.grade);
      tl.call(() => judges.current[i]?.mood("drowsy"), [], at - 0.3)
        .fromTo(cards[i]!, { yPercent: 112, rotationY: 180, rotate: scatter(i, 3) * 24 }, { yPercent: 0, rotationY: 0, rotate: scatter(i, 5) * 5, duration: 0.95, ease: "elastic.out(1, 0.6)" }, at)
        .fromTo(faces[i]!.firstElementChild!, { scaleY: 1 }, { keyframes: { scaleY: [1, 0.86, 1.07, 1], scaleX: [1, 1.08, 0.97, 1] }, transformOrigin: "50% 100%", duration: 0.42, ease: "none" }, at)
        .call(() => {
          up[i] = true;
          wave[i]!.v = scatter(i, 8) * 160;
          judges.current[i]?.mood(fail ? "angry" : /^A/.test(g.grade) ? "happy" : "sly");
          actor.current?.look({ x: seats[i]!.left + seats[i]!.width / 2, y: seats[i]!.top });
          actor.current?.mood(fail ? "sad" : /^A/.test(g.grade) ? "happy" : "wide");
        }, [], at + 0.12);
    });
    const end = 1.08 + order.length * 0.48;
    hear(tl, "thud", 0.12);
    order.forEach((i, turn) => {
      const g = report.grades[i]!;
      hear(tl, "flip", 0.98 + turn * 0.48, { pan: i * 0.3 - 0.6 });
      hear(tl, FAIL.test(g.grade) ? "bad" : "good", 1.2 + turn * 0.48, { gain: 0.6, semi: /^A/.test(g.grade) ? 3 : 0 });
    });
    hear(tl, report.grades.filter((g) => FAIL.test(g.grade)).length > 1 ? "aww" : "ooh", end + 0.4);
    say(tl, ".report2__verdict", end + 0.45);
    note(tl, ".report2__remark", end + 0.95);
    tl.call(() => {
      const lost = report.grades.filter((g) => FAIL.test(g.grade)).length > 1;
      actor.current?.look(null);
      actor.current?.mood(lost ? "sad" : "happy");
      if (lost) return;
      cards.forEach((_, i) => (wave[i]!.v += 130));
    }, [], end + 0.7);
    return stop;
  });

  return (
    <section ref={root} className="scene report2">
      <ul className="report2__panel">
        {report.grades.map((g, i) => (
          <li key={g.subject} className="judge" data-fail={FAIL.test(g.grade) ? "" : undefined}>
            <div className="judge__face">
              <Actor
                ref={(handle) => {
                  judges.current[i] = handle;
                }}
                member={panel[i % panel.length]!}
              />
            </div>
            <div className="judge__card">
              <div className="judge__stick">
                <span>{g.grade}</span>
              </div>
            </div>
            <p className="judge__desk">
              <b>{g.subject}</b> {g.note}
            </p>
          </li>
        ))}
      </ul>
      <div className="report2__lead">
        <Actor ref={actor} member={lead} legs />
      </div>
      <div className="report2__foot">
        <h2 className="line report2__verdict">
          <Words>{`${report.verdict}.`}</Words>
        </h2>
        <p className="note report2__remark">
          {report.remark} <span>{report.signed}</span>
        </p>
      </div>
    </section>
  );
}

export const report2: Take = {
  color: ({ lead }) => groundFor(lead, ["#0f9f8f", "#7a4dff"]),
  ink: () => "#ffffff",
  hold: () => 9.2,
  said: ({ data }) => {
    const { grades, verdict, remark, signed } = data.report!;
    return `${grades.map((g) => `${g.subject}: ${g.grade}, ${g.note}`).join(". ")}. ${verdict}. ${remark} ${signed}.`;
  },
  View: Judges,
};
