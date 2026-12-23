"use client";

import { formatNumber } from "@agentrecap/shared";
import { useRef } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { groundFor } from "@/lib/cast";
import { Cascade } from "../cascade";
import { scale, sound } from "@/lib/sound";
import { Fit, beat, clamp, hear, loop, note, usePointer, useScene, type SceneProps } from "../kit";
import type { Take } from "../variants";

const WORDS = { ask: "Run this?", yes: "Yes", no: "No" };

/** Every permission window you ever waved through, celebrated the way solitaire would. */
function Trust1({ data, lead }: SceneProps) {
  const trust = data.trust!;
  const canvas = useRef<HTMLCanvasElement>(null);
  const actor = useRef<ActorHandle>(null);
  const count = useRef<HTMLSpanElement>(null);
  const pointer = usePointer();
  const value = formatNumber(trust.count);

  const root = useScene((tl, el, clock) => {
    const W = el.clientWidth;
    const H = el.clientHeight;
    const win = el.querySelector<HTMLElement>(".allow__window")!;
    const mid = { x: win.offsetLeft + win.offsetWidth / 2, y: win.offsetTop + win.offsetHeight * 0.4 };
    const cascade = new Cascade(canvas.current!, WORDS, getComputedStyle(el).fontFamily, clamp(Math.min(W, H) * 0.3, 118, 260));
    const yes = el.querySelector(".allow__yes");
    let thrown = 0;
    let done = false;
    const toss = () => {
      const side = thrown % 2 ? 1 : -1;
      // Spread without rolling dice, so no two in a row take the same path.
      const k = (thrown * 0.618) % 1;
      thrown++;
      cascade.throw(mid.x + side * win.offsetWidth * 0.3, mid.y, side * W * (0.13 + k * 0.32) * (W < H ? 1.35 : 1), -H * (0.35 + ((thrown * 0.37) % 1) * 0.75));
    };
    const click = () => {
      toss();
      sound.sfx("click", { gain: done ? 0.5 : 0.8 });
      sound.sfx("yes", { semi: scale(done ? 0 : Math.floor(thrown / 2) - 3), gain: done ? 0.4 : 0.8, pan: thrown % 2 ? 0.3 : -0.3 });
      beat(clock).fromTo(yes, { scale: 0.86 }, { scale: 1, duration: 0.35, ease: "back.out(4)" });
    };
    const run = { share: 0 };
    const show = () => {
      if (count.current) count.current.textContent = formatNumber(Math.round(trust.count * run.share));
    };
    const total = 24;
    if (clock.reduced) {
      for (let i = 0; i < total; i++) {
        toss();
        for (let f = 0; f < 200; f++) cascade.step(1 / 60);
      }
    }

    let next = 0;
    let travelled = 0;
    let from: { x: number; y: number } | null = null;
    const stop = clock.reduced
      ? () => {}
      : loop(clock, (dt) => {
          cascade.step(dt);
          const last = cascade.sheets[cascade.sheets.length - 1];
          if (last) actor.current?.look({ x: last.x, y: last.y });
          const p = pointer.current;
          if (p) {
            if (from) travelled += Math.hypot(p.x - from.x, p.y - from.y);
            from = { x: p.x, y: p.y };
            // Wave the pointer and more of them fall out of it.
            if (travelled > 260) {
              travelled = 0;
              cascade.throw(p.x, p.y, clamp(p.vx * 0.4, -W * 0.7, W * 0.7) || W * 0.2, clamp(p.vy * 0.4, -H, H * 0.4));
            }
          }
          next -= dt;
          if (done && next <= 0) {
            next = 0.96;
            click();
          }
        });

    tl.fromTo(".allow__window", { scale: 0, rotate: -5 }, { scale: 1, rotate: 0, duration: 0.7, ease: "elastic.out(1, 0.65)" }, 0.05)
      .fromTo(".allow__lead", { yPercent: 100 }, { yPercent: 0, duration: 0.8, ease: "elastic.out(1, 0.55)" }, 0.45)
      .call(() => actor.current?.mood("wide"), [], 0.9)
      .to(run, { share: 1, duration: 3.04, ease: "power2.in", onUpdate: show, onComplete: show }, 0.8);
    // The first one gets a think. After that, less and less.
    if (!clock.reduced) for (let i = 0; i < total; i++) tl.call(click, [], 0.8 + 3.04 * Math.pow(i / (total - 1), 0.5));
    tl.fromTo(".allow__value", { scaleX: 1.05, scaleY: 0.88 }, { scaleX: 1, scaleY: 1, duration: 0.7, ease: "elastic.out(1, 0.35)", immediateRender: false }, 3.84)
      .call(() => {
        done = true;
        actor.current?.mood("happy");
      }, [], 3.95);
    hear(tl, "bubble", 0.08);
    hear(tl, "boing", 0.5, { gain: 0.6 });
    hear(tl, "bang", 3.84, { duck: 0.3 });
    note(tl, ".allow__line", 1);
    note(tl, ".allow__note", 4.1);
    show();
    if (clock.reduced) {
      run.share = 1;
      show();
    }
    return stop;
  });

  return (
    <section ref={root} className="scene allow">
      <canvas ref={canvas} className="scene__canvas" aria-hidden="true" />
      <div className="allow__window">
        <div className="allow__perch">
          <div className="allow__lead">
            <Actor ref={actor} member={lead} />
          </div>
        </div>
        <div className="allow__sheet">
          <p className="allow__bar" aria-hidden="true">
            <i />
            <i />
            <i />
            <span>{WORDS.ask}</span>
          </p>
          <h2>
            <Fit sizer={value} className="allow__value">
              <span ref={count}>{value}</span>
            </Fit>
            <span className="line line--small allow__line">{trust.line}</span>
          </h2>
          <div className="allow__foot">
            <p className="note allow__note">{trust.note}</p>
            <p className="allow__keys" aria-hidden="true">
              <span>{WORDS.no}</span>
              <b className="allow__yes">{WORDS.yes}</b>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

export const trust1: Take = {
  color: ({ lead }) => groundFor(lead, ["#0b9a5b", "#5a3df0"]),
  ink: () => "#ffffff",
  hold: () => 8,
  said: ({ data }) => `${formatNumber(data.trust!.count)} ${data.trust!.line} ${data.trust!.note}`,
  View: Trust1,
};
