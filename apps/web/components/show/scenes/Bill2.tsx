"use client";

import { useRef, type CSSProperties } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { groundFor } from "@/lib/cast";
import { scale, sound } from "@/lib/sound";
import { Fit, INK, Words, clamp, hear, fitCanvas, loop, note, usePointer, useScene, type SceneProps } from "../kit";
import type { Take } from "../variants";
import { scatter } from "./scatter";

interface Bar {
  x: number;
  wide: number;
  item: number;
  drop: number;
  v: number;
  bend: number;
  bendV: number;
  hit: number;
  on: boolean;
}

/** Each line of the bill is a block of bars as wide as what it cost. They also make a decent cell. */
function Barcode({ data, lead }: SceneProps) {
  const receipt = data.receipt!;
  const canvas = useRef<HTMLCanvasElement>(null);
  const actor = useRef<ActorHandle>(null);
  const pointer = usePointer();
  // Somebody dark behind dark bars is nobody, so the bars turn white for them.
  const dark = lead.tone === INK;

  const root = useScene((tl, el, clock) => {
    const surface = canvas.current!;
    const ctx = surface.getContext("2d")!;
    const { w, h, dpr } = fitCanvas(surface);
    const rows = Array.from(el.querySelectorAll<HTMLElement>(".bill2__items li"));
    const beam = el.querySelector<HTMLElement>(".bill2__beam")!;
    const n = receipt.items.length;
    const gap = clamp(w * 0.028, 12, 44);
    const free = w - gap * (n - 1);
    // Every line keeps a sliver, however little it cost.
    const least = 0.05;
    const known = receipt.items.reduce((a, item) => a + item.share, 0) || 1;
    const part = receipt.items.map((item) => least + (1 - least * n) * (item.share / known));
    const thick = w < 640 ? 6.4 : clamp(w * 0.0098, 8, 17);
    const bars: Bar[] = [];
    const middles: number[] = [];
    let left = 0;
    part.forEach((share, item) => {
      const wide = share * free;
      const count = Math.max(2, Math.round(wide / (thick * 2)));
      const cells = Array.from({ length: count * 2 - 1 }, (_, i) => 1 + ((scatter(i, item + 3) + 1) / 2) * (i % 2 ? 1.5 : 1.9));
      const sum = cells.reduce((a, b) => a + b, 0);
      let x = left;
      cells.forEach((cell, i) => {
        const size = (cell / sum) * wide;
        if (i % 2 === 0) bars.push({ x, wide: size, item, drop: 0, v: 0, bend: 0, bendV: 0, hit: 0, on: false });
        x += size;
      });
      middles.push(left + wide / 2);
      left += wide + gap;
    });
    const scan = { x: -0.04, on: 0 };
    let seen = 0;
    let last: number | null = null;
    const ink = dark ? "#ffffff" : INK;
    const foot = clamp(h * 0.09, 26, 44);

    const frame = (dt: number, time: number) => {
      const p = pointer.current;
      const hand = p && performance.now() - p.at < 160 && p.y < h + 100 ? p.x : null;
      const line = scan.x * w;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = ink;
      bars.forEach((bar, i) => {
        const x = bar.x + bar.wide / 2;
        if (!bar.on && line > x) {
          bar.on = true;
          bar.hit = 1;
          bar.bendV = 420;
          if (bar.item + 1 > seen) {
            seen = bar.item + 1;
            sound.sfx("scan", { semi: scale(bar.item) });
            rows[bar.item]?.setAttribute("data-on", "");
          }
        }
        // Crossed by a hand, it rings like a string.
        if (hand !== null && last !== null && bar.on && (last - x) * (hand - x) < 0) {
          bar.bendV += clamp(p!.vx, -1500, 1500) * 0.55;
          sound.sfx("wood", { semi: scale(Math.round((x / w) * 14) - 4), pan: (x / w) * 1.4 - 0.7, gain: 0.7 });
        }
        bar.v += (((bar.on ? 1 : 0) - bar.drop) * 190 - bar.v * 14) * dt;
        bar.drop = Math.max(0, bar.drop + bar.v * dt);
        const idle = Math.sin(time * 1.4 - i * 0.24) > 0.985 ? 26 : 0;
        bar.bendV += (-bar.bend * 1500 - bar.bendV * 4.2 + idle * 60) * dt;
        bar.bend = clamp(bar.bend + bar.bendV * dt, -26, 26);
        bar.hit = Math.max(0, bar.hit - dt * 3.4);
        const tall = (h - foot) * bar.drop;
        if (tall < 1) return;
        ctx.fillStyle = bar.hit > 0.05 ? "#ff3b30" : ink;
        ctx.beginPath();
        ctx.moveTo(bar.x, 0);
        ctx.quadraticCurveTo(bar.x + bar.bend, tall * 0.5, bar.x, tall);
        ctx.lineTo(bar.x + bar.wide, tall);
        ctx.quadraticCurveTo(bar.x + bar.wide + bar.bend, tall * 0.5, bar.x + bar.wide, 0);
        ctx.fill();
      });
      if (n > 1) {
        ctx.fillStyle = INK;
        ctx.font = `900 ${foot * 0.66}px ${getComputedStyle(el).fontFamily}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        middles.forEach((x, i) => {
          if (i < seen) ctx.fillText(String(i + 1), x, h - foot * 0.16);
        });
      }
      last = hand;
      beam.style.transform = `translate3d(${line}px, 0, 0)`;
      beam.style.opacity = String(scan.on * (0.8 + Math.sin(time * 60) * 0.2));
    };

    if (clock.reduced) {
      scan.x = 1.1;
      for (let i = 0; i < 200; i++) frame(1 / 60, 0);
    }
    const stop = clock.reduced ? () => {} : loop(clock, frame);

    tl.to(scan, { on: 1, duration: 0.1 }, 0.2)
      .to(scan, { x: 1.06, duration: 2.5, ease: "power1.inOut" }, 0.35)
      .to(scan, { on: 0, duration: 0.2 }, 2.8)
      .fromTo(".bill2__lead", { yPercent: 108 }, { yPercent: 0, duration: 0.9, ease: "elastic.out(1, 0.65)" }, 0.9)
      .call(() => actor.current?.mood("wide"), [], 1)
      .fromTo(".bill2__items li", { autoAlpha: 0, x: -26 }, { autoAlpha: 1, x: 0, duration: 0.4, ease: "back.out(1.8)", stagger: 2 / n }, 0.75)
      .fromTo(".bill2__label", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2 }, 3)
      // Rung up.
      .fromTo(".bill2__total", { scaleY: 0, scaleX: 1.2 }, { scaleY: 1, scaleX: 1, transformOrigin: "0% 100%", duration: 0.85, ease: "elastic.out(1, 0.45)" }, 3.02)
      .call(() => {
        for (const bar of bars) bar.bendV += scatter(bar.x, 5) * 700;
        actor.current?.mood("sad");
      }, [], 3.05)
      .to(".bill2__lead", { keyframes: { x: [0, -9, 8, -6, 4, 0] }, duration: 0.45, ease: "none" }, 3.05);
    hear(tl, "boing", 0.96, { gain: 0.6 });
    hear(tl, "kaching", 3, { duck: 0.35 });
    note(tl, ".bill2__note", 3.7);
    return stop;
  });

  return (
    <section ref={root} className="scene bill2" style={{ "--n": receipt.items.length } as CSSProperties}>
      <div className="bill2__cell">
        <div className="bill2__lead">
          <Actor ref={actor} member={lead} />
        </div>
        <canvas ref={canvas} className="scene__canvas" aria-hidden="true" />
        <div className="bill2__beam" aria-hidden="true" />
      </div>
      <div className="bill2__sum">
        <h2>
          <span className="bill2__label">{receipt.label}</span>
          <Fit sizer={receipt.total} className="bill2__total">
            {receipt.total}
          </Fit>
        </h2>
        <p className="line line--small bill2__note">
          <Words>{receipt.note}</Words>
        </p>
      </div>
      <ol className="bill2__items" aria-label={receipt.heading}>
        {receipt.items.map((item, i) => (
          <li key={item.name}>
            <i>{i + 1}</i>
            <span>{item.name}</span>
            <span>{item.qty}</span>
            <b>{item.price}</b>
          </li>
        ))}
      </ol>
    </section>
  );
}

export const bill2: Take = {
  color: ({ lead }) => groundFor(lead, ["#ff6a3d", "#5cc8ff"]),
  ink: () => INK,
  hold: () => 8.4,
  said: ({ data }) => {
    const { items, label, total, note: remark } = data.receipt!;
    return `${items.map((i) => `${i.name}, ${i.qty}, ${i.price}`).join(". ")}. ${label}, ${total}. ${remark}`;
  },
  View: Barcode,
};
