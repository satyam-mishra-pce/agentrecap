"use client";

import { formatNumber } from "@agentrecap/shared";
import gsap from "gsap";
import { useRef } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { groundFor } from "@/lib/cast";
import { sound } from "@/lib/sound";
import { Fit, Words, clamp, hear, loop, note, say, usePointer, useScene, when, type SceneProps } from "../kit";
import type { Take } from "../variants";

const ZOOM = 1.45;

/** An eye test. The letters are as big as the habit. */
function Voice2({ data, lead }: SceneProps) {
  const voice = data.voice!;
  const actor = useRef<ActorHandle>(null);
  const pointer = usePointer();
  // Biggest on top, or it is not an eye chart.
  const rows = [...voice.rows].sort((a, b) => b.count - a.count);
  const weights = rows.map((r) => Math.pow(r.count, 0.5));
  const most = Math.max(...weights);

  const sheet = (kind: string) => (
    <div className={`chart__sheet chart__sheet--${kind}`} aria-hidden="true">
      {rows.map((r, i) => (
        <div key={r.text} className="chart__row" style={{ flexGrow: Math.max(0.24, weights[i]! / most) }}>
          <Fit sizer={r.text}>{r.text}</Fit>
          <span>{formatNumber(r.count)}</span>
        </div>
      ))}
    </div>
  );

  const root = useScene((tl, el, clock) => {
    const card = el.querySelector<HTMLElement>(".chart__card")!;
    const sharp = el.querySelector<HTMLElement>(".chart__sheet--sharp")!;
    const glass = el.querySelector<HTMLElement>(".chart__lens")!;
    const W = card.clientWidth;
    const H = card.clientHeight;
    const R = glass.offsetWidth / 2;
    const lines = Array.from(sharp.querySelectorAll<HTMLElement>(".chart__row"), (row) => ({ y: row.offsetTop + row.offsetHeight / 2 }));
    const worst = sharp.querySelector<HTMLElement>(".chart__row > span:last-child")!;
    const tally = { x: worst.parentElement!.offsetLeft + worst.offsetLeft + worst.offsetWidth - formatNumber(rows[0]!.count).length * parseFloat(getComputedStyle(worst).fontSize) * 0.3, y: lines[0]!.y + worst.offsetTop + worst.offsetHeight / 2 - worst.parentElement!.offsetHeight / 2 };
    const aim = { x: W * 1.5, y: lines[0]!.y };
    const lens = { x: aim.x, y: aim.y };
    let clear = clock.reduced;
    const place = (dt: number, time: number) => {
      if (clear && !clock.reduced) {
        const p = pointer.current;
        if (p && performance.now() - p.at < 2600) {
          const r = card.getBoundingClientRect();
          aim.x = clamp(p.x - r.left, 0, W);
          aim.y = clamp(p.y - r.top, 0, H);
        } else {
          // Left alone, it settles on the worst number on the chart.
          aim.x = tally.x + Math.sin(time * 0.9) * R * 0.1;
          aim.y = tally.y + Math.sin(time * 1.7) * R * 0.08;
        }
      }
      const k = clock.reduced ? 1 : 1 - Math.exp(-dt * 9);
      lens.x += (aim.x - lens.x) * k;
      lens.y += (aim.y - lens.y) * k;
      sharp.style.transformOrigin = `${lens.x}px ${lens.y}px`;
      sharp.style.clipPath = `circle(${(R - 5) / ZOOM}px at ${lens.x}px ${lens.y}px)`;
      glass.style.transform = `translate(${lens.x - R}px, ${lens.y - R}px) rotate(${clamp((aim.x - lens.x) * 0.08, -16, 16)}deg)`;
      if (!clear) {
        const r = card.getBoundingClientRect();
        actor.current?.look({ x: r.left + lens.x, y: r.top + lens.y });
      }
    };
    const focus = (step: number) => {
      // The music is as sharp as the letters are.
      sound.muffle([480, 1700, null][step] ?? null, 0.09);
      card.dataset.focus = String(step);
    };
    if (clock.reduced) {
      aim.x = tally.x;
      aim.y = tally.y;
      focus(2);
    }
    place(0.016, 0);
    const stop = clock.reduced ? () => {} : loop(clock, place);

    tl.fromTo(".chart__card", { yPercent: -125, rotate: -7 }, { yPercent: 0, rotate: 0, duration: 1, ease: "elastic.out(1, 0.75)" }, 0)
      .fromTo(".chart__lead", { yPercent: 110 }, { yPercent: 0, duration: 0.8, ease: "elastic.out(1, 0.6)" }, 0.35)
      .call(() => actor.current?.mood("sly"), [], 0.8);
    note(tl, ".chart__cue", 0.5);
    hear(tl, "swish", 0.05);
    hear(tl, "thud", 0.24);
    if (!clock.reduced) {
      // Left to right, one line at a time, squinting.
      const pace = Math.min(0.62, 1.9 / rows.length);
      lines.forEach((line, i) => {
        const at = 1 + i * pace;
        tl.set(aim, { y: line.y }, at).fromTo(aim, { x: W * 0.06 }, { x: W * 0.92, duration: pace * 0.92, ease: "sine.inOut", immediateRender: false }, at);
      });
      const end = 1 + rows.length * pace;
      const click = (step: number, at: number) =>
        tl
          .call(() => focus(step), [], at)
          .fromTo(".chart__card", { scale: 1.025 }, { scale: 1, duration: 0.4, ease: "back.out(3)", immediateRender: false }, at)
          .call(() => actor.current?.blink(), [], at);
      when(tl, 0.01, () => sound.muffle(480, 0.05));
      lines.forEach((_, i) => hear(tl, "slide", 1 + i * pace, { gain: 0.35, semi: 5 - i * 2 }));
      for (const at of [0.1, 0.45, 0.85]) hear(tl, "lens", end + at, { duck: 0.2 });
      hear(tl, "good", end + 0.95);
      click(1, end + 0.1);
      click(0, end + 0.45);
      click(2, end + 0.85);
      tl.call(() => {
        clear = true;
        actor.current?.look(null);
        actor.current?.mood("wide");
      }, [], end + 0.9);
    }
    say(tl, ".chart__line", 3.9);
    note(tl, ".chart__note", 4.5);
    tl.call(() => actor.current?.mood("rest"), [], 5.4);
    gsap.set(".chart__card", { transformOrigin: "50% 0%" });
    return stop;
  });

  return (
    <section ref={root} className="scene chart">
      <div className="chart__card" data-focus="0">
        <div className="chart__paper">
          {sheet("far")}
          {sheet("near")}
          {sheet("clear")}
        </div>
        {sheet("sharp")}
        <div className="chart__lens" aria-hidden="true">
          <i />
        </div>
      </div>
      <div className="chart__copy">
        <p className="line line--small chart__cue">{voice.cue}</p>
        <h2 className="line chart__line">
          <Words>{voice.line}</Words>
        </h2>
        <p className="note chart__note">{voice.note}</p>
      </div>
      <div className="chart__lead">
        <Actor ref={actor} member={lead} />
      </div>
    </section>
  );
}

export const voice2: Take = {
  color: ({ lead }) => groundFor(lead, ["#7447ff", "#0c8a72"]),
  ink: () => "#ffffff",
  hold: () => 8,
  said: ({ data }) => `${data.voice!.cue} ${data.voice!.line} ${data.voice!.note}`,
  View: Voice2,
};
