"use client";

import { formatHour } from "@agentrecap/shared";
import { useRef } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { groundFor } from "@/lib/cast";
import { scale, sound } from "@/lib/sound";
import { Fit, INK, Words, clamp, hear, fitCanvas, loop, note, say, usePointer, useScene, type SceneProps } from "../kit";
import type { Take } from "../variants";

/** Knots of cloth per hour. */
const K = 4;
const KNOTS = 24 * K + 1;
const STRIPES = ["#3350ff", "#ffffff"];

/** The whole day is a duvet. Somebody crawls the length of it, and your hours are the lump they leave. */
function Duvet({ data, lead }: SceneProps) {
  const clock24 = data.clock!;
  const canvas = useRef<HTMLCanvasElement>(null);
  const actor = useRef<ActorHandle>(null);
  const label = useRef<HTMLSpanElement>(null);
  const tally = useRef<HTMLSpanElement>(null);
  const pointer = usePointer();
  // The copy takes whichever part of the bed is flattest.
  const highest = (from: number, to: number) => Math.max(...clock24.hours.slice(from, to));
  const spots: Array<[string, number]> = [["left", highest(0, 12)], ["right", highest(12, 24)], ["middle", highest(6, 18)]];
  const side = spots.reduce((a, b) => (b[1] < a[1] ? b : a))[0];

  const root = useScene((tl, el, clock) => {
    const surface = canvas.current!;
    const ctx = surface.getContext("2d")!;
    const { w, h, dpr } = fitCanvas(surface);
    const sleeper = el.querySelector<HTMLElement>(".hours1__lead")!;
    const size = sleeper.offsetWidth;
    const copy = el.querySelector(".hours1__copy")!.getBoundingClientRect();
    const tall = w < h * 0.95;
    // Far enough out for both eyes to clear the hem, wherever this one keeps them.
    const out = Math.max(...lead.eyes.map((eye) => eye.y + eye.r + 14)) / 240 + (tall ? 0.15 : 0);
    const most = Math.max(...clock24.hours);
    const share = clock24.hours.map((n) => n / most);
    const floor = h * (tall ? 0.12 : 0.15);
    // Nothing under the copy may rise into it, and the sleeper needs head room of their own.
    const under = Math.max(0.2, ...share.filter((_, i) => ((i + 1) / 24) * w > copy.left && (i / 24) * w < copy.right));
    const room = Math.max(24, Math.min(h * 0.43, (h - floor - copy.bottom - 26 - (tall ? size * out : 0)) / under));
    const y = new Float32Array(KNOTS).fill(floor * 0.8);
    const v = new Float32Array(KNOTS);
    const raised = new Float32Array(24);
    const at = { hour: -2.5, lump: 1, rise: 0 };
    const peak = clock24.peak + 0.5;
    let shown = -1;
    let free = false;
    let lean = 0;

    /** Prompts at any point of the day, smoothed between the middles of the hours. */
    const level = (hour: number) => {
      const u = clamp(hour - 0.5, 0, 23);
      const i = Math.min(22, Math.floor(u));
      const t = (u - i) * (u - i) * (3 - 2 * (u - i));
      return share[i]! * raised[i]! * (1 - t) + share[i + 1]! * raised[i + 1]! * t;
    };
    const top = (x: number) => {
      const u = clamp((x / w) * (KNOTS - 1), 0, KNOTS - 1.001);
      const i = Math.floor(u);
      return y[i]! + (y[i + 1]! - y[i]!) * (u - i);
    };

    const frame = (dt: number, time: number) => {
      const p = pointer.current;
      const awake = free && p && performance.now() - p.at < 2600;
      const hand = awake && p.y > h - top(p.x) - 110 ? p : null;
      for (let i = 0; i < 24; i++) if (at.hour > i + 0.4) raised[i] = raised[i]! + (1 - raised[i]!) * (1 - Math.exp(-dt * 9));

      for (let step = 0; step < 3; step++) {
        const s = dt / 3;
        for (let j = 0; j < KNOTS; j++) {
          const hour = j / K;
          const crawl = Math.exp(-((hour - at.hour) ** 2) / 1.5) * size * 0.4 * at.lump;
          const breath = 1 + Math.sin(time * 1.7 + hour * 0.16) * 0.022;
          let want = floor * (0.86 + 0.14 * Math.sin(time * 0.9 + hour * 0.5)) + room * level(hour) * breath + crawl;
          if (hand) want -= Math.exp(-(((j / (KNOTS - 1)) * w - hand.x) ** 2) / (2 * (w * 0.03) ** 2)) * Math.min(h * 0.09, want * 0.5);
          const left = y[Math.max(0, j - 1)]!;
          const right = y[Math.min(KNOTS - 1, j + 1)]!;
          v[j] = v[j]! + ((want - y[j]!) * 130 + (left + right - 2 * y[j]!) * 520 - v[j]! * 9.5) * s;
        }
        for (let j = 0; j < KNOTS; j++) y[j] = Math.max(6, y[j]! + v[j]! * s);
      }

      const lit = hand ? clamp(Math.floor((hand.x / w) * 24), 0, 23) : clamp(Math.floor(at.hour), 0, 23);
      if (lit !== shown) {
        shown = lit;
        // The day as a tune: the busier the hour, the higher and louder its note.
        if (!clock.reduced) {
          const busy = clock24.hours[lit]! / most;
          sound.sfx("wood", { semi: scale(Math.round(busy * 9) - 3), gain: 0.4 + busy * 0.6, pan: lit / 16 - 0.72 });
        }
        if (label.current) label.current.textContent = formatHour(lit);
        if (tally.current) tally.current.textContent = clock24.tally(clock24.hours[lit]!);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const knot = w / (KNOTS - 1);
      for (let i = 0; i < 24; i++) {
        ctx.fillStyle = i === lit ? "#ffd21f" : STRIPES[i % 2]!;
        ctx.beginPath();
        ctx.moveTo(i * K * knot, h);
        for (let j = i * K; j <= (i + 1) * K; j++) ctx.lineTo(j * knot, h - y[j]!);
        ctx.lineTo((i + 1) * K * knot + 0.6, h - y[(i + 1) * K]!);
        ctx.lineTo((i + 1) * K * knot + 0.6, h);
        ctx.fill();
      }
      // The hem, folded over.
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(7, h * 0.014);
      ctx.lineJoin = "round";
      ctx.beginPath();
      for (let j = 0; j < KNOTS; j++) ctx.lineTo(j * knot, h - y[j]!);
      ctx.stroke();

      const x = clamp((at.hour / 24) * w, size * 0.42, w - size * 0.42);
      const slope = (top(x + size * 0.25) - top(x - size * 0.25)) / (size * 0.5);
      lean += (clamp(-slope * 16, -11, 11) - lean) * (1 - Math.exp(-dt * 7));
      const snore = Math.sin(time * 1.7) * size * 0.012;
      sleeper.style.transform = `translate3d(${x - size / 2}px, ${h - top(x) - size * at.rise + snore}px, 0) rotate(${lean}deg)`;
    };

    if (clock.reduced) {
      at.hour = 24;
      for (let i = 0; i < 60; i++) frame(1 / 60, 0);
      Object.assign(at, { hour: peak, lump: 0, rise: out });
      for (let i = 0; i < 160; i++) frame(1 / 60, 0);
    }
    const stop = clock.reduced ? () => {} : loop(clock, frame);
    tl.to(at, { hour: 25.4, duration: 2.7, ease: "sine.inOut" }, 0.15)
      .to(at, { hour: peak, duration: clamp(0.4 + (24 - clock24.peak) * 0.03, 0.4, 1), ease: "power2.inOut" }, 2.85)
      .call(() => actor.current?.mood("wide"), [], 3.75)
      .to(at, { lump: 0, duration: 0.5, ease: "power2.out" }, 3.8)
      .to(at, { rise: out, duration: 0.9, ease: "elastic.out(1, 0.45)" }, 3.8)
      .call(() => {
        free = true;
        actor.current?.mood(clock24.peak < 6 || clock24.peak > 21 ? "drowsy" : "rest");
      }, [], 5.1);
    for (const [at, pan] of [[0.15, -0.6], [0.9, -0.2], [1.7, 0.3], [2.85, 0.3]] as const) hear(tl, "rustle", at, { pan });
    hear(tl, "hop", 3.84);
    hear(tl, "boing", 3.9, { gain: 0.7 });
    say(tl, ".hours1__line", 4);
    note(tl, ".hours1__note", 4.6);
    return stop;
  });

  return (
    <section ref={root} className="scene hours1">
      <div className="hours1__lead">
        <Actor ref={actor} member={lead} />
      </div>
      <canvas ref={canvas} className="scene__canvas" aria-hidden="true" />
      <p className="hours1__marks" aria-hidden="true">
        {[0, 6, 12, 18].map((hour) => (
          <span key={hour}>{formatHour(hour)}</span>
        ))}
      </p>
      <div className="scene__copy hours1__copy" data-side={side}>
        <h2>
          <Fit sizer="12 PM" className="hours1__time">
            <span ref={label}>{formatHour(clock24.peak)}</span>
          </Fit>
          <span className="hours1__tally" ref={tally} aria-hidden="true">
            {clock24.tally(clock24.hours[clock24.peak]!)}
          </span>
          <Words className="line hours1__line">{clock24.line}</Words>
        </h2>
        <p className="note hours1__note">{clock24.note}</p>
      </div>
    </section>
  );
}

export const hours1: Take = {
  color: ({ lead }) => groundFor(lead, ["#ff8a5c", "#ffb4da", "#8ce0c0"]),
  ink: () => INK,
  hold: () => 8.6,
  said: ({ data }) => `Your loudest hour was ${formatHour(data.clock!.peak)}. ${data.clock!.line} ${data.clock!.note}`,
  View: Duvet,
};
