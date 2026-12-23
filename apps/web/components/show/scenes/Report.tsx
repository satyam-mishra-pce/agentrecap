"use client";

import { useRef } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { groundFor } from "@/lib/cast";
import { Words, hear, note, say, useScene, type SceneProps } from "../kit";
import type { Take, Takes } from "../variants";
import { report1 } from "./Report1";
import { report2 } from "./Report2";

const FAIL = /^[DF]/;

/** A report card, filled in by the model you used most. */
export function ReportCard({ data, lead }: SceneProps) {
  const report = data.report!;
  const actor = useRef<ActorHandle>(null);
  const worst = report.grades.findIndex((g) => g.grade === "F");
  const ring = worst === -1 ? report.grades.findIndex((g) => g.grade === "D") : worst;

  const root = useScene((tl) => {
    tl.fromTo(".report__lead", { yPercent: 100 }, { yPercent: 0, duration: 0.7, ease: "back.out(1.6)" }, 0.1);
    report.grades.forEach((g, i) => {
      const at = 0.3 + i * 0.48;
      tl.fromTo(`.subject:nth-child(${i + 1}) .subject__name`, { xPercent: -40, autoAlpha: 0 }, { xPercent: 0, autoAlpha: 1, duration: 0.45, ease: "power4.out" }, at)
        .fromTo(`.subject:nth-child(${i + 1}) .subject__note`, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, at + 0.12)
        .fromTo(
          `.subject:nth-child(${i + 1}) .subject__grade`,
          { scale: 3.2, autoAlpha: 0, rotate: 24 },
          { scale: 1, autoAlpha: 1, rotate: i % 2 ? 4 : -5, duration: 0.24, ease: "power3.in" },
          at + 0.18,
        )
        .fromTo(`.subject:nth-child(${i + 1})`, { y: 0 }, { keyframes: { y: [0, 6, -3, 0] }, duration: 0.3, ease: "none" }, at + 0.42)
        .call(() => {
          actor.current?.mood(FAIL.test(g.grade) ? "sad" : /^A/.test(g.grade) ? "happy" : "rest");
          actor.current?.blink();
        }, [], at + 0.42);
    });
    const end = 0.3 + report.grades.length * 0.48;
    tl.fromTo(".subject__ring path", { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.55, ease: "power2.inOut" }, end + 0.1);
    report.grades.forEach((g, i) => {
      hear(tl, "stamp", 0.72 + i * 0.48, { gain: 0.75, duck: 0.2 });
      hear(tl, FAIL.test(g.grade) ? "bad" : "good", 0.84 + i * 0.48, { gain: 0.6, semi: /^A/.test(g.grade) ? 3 : 0 });
    });
    if (ring !== -1) hear(tl, "slide", end + 0.1, { semi: 7 });
    hear(tl, report.grades.filter((g) => FAIL.test(g.grade)).length > 1 ? "aww" : "ooh", end + 0.42);
    say(tl, ".report__verdict", end + 0.5);
    note(tl, ".report__remark", end + 1);
  });

  return (
    <section ref={root} className="scene report">
      <ul className="report__grades">
        {report.grades.map((g, i) => (
          <li key={g.subject} className="subject" data-fail={FAIL.test(g.grade) ? "" : undefined}>
            <span className="subject__name">{g.subject}</span>
            <span className="subject__note">{g.note}</span>
            <span className="subject__grade">
              {g.grade}
              {i === ring ? (
                <svg className="subject__ring" viewBox="0 0 120 100" aria-hidden="true">
                  <path pathLength={1} d="M22 60C10 26 48 6 82 14c34 8 36 48 10 66S26 92 16 62C12 44 24 22 50 14" />
                </svg>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      <div className="report__foot">
        <h2 className="line report__verdict">
          <Words>{`${report.verdict}.`}</Words>
        </h2>
        <p className="note report__remark">
          {report.remark} <span>{report.signed}</span>
        </p>
      </div>
      <div className="report__lead">
        <Actor ref={actor} member={lead} />
      </div>
    </section>
  );
}

const report0: Take = {
  color: ({ lead }) => groundFor(lead, ["#0f5a45", "#3a0a5c"]),
  ink: () => "#ffffff",
  hold: () => 9,
  said: ({ data }) => {
    const { grades, verdict, remark } = data.report!;
    return `${grades.map((g) => `${g.subject}, ${g.grade}`).join(". ")}. ${verdict}. ${remark}`;
  },
  View: ReportCard,
};

export const reportTakes: Takes = [report0, report1, report2];
