"use client";

import { formatNumber } from "@agentrecap/shared";
import { useRef, type CSSProperties } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { clamp, hear, fitCanvas, loop, note, usePointer, useScene, type SceneProps } from "../kit";
import type { Take } from "../variants";

const NODES = 30;
const SOFT = "#ff9ad2";
const SHARP = "#5a1fd6";
const PLEAS = ["please", "thank you", "sorry", "thanks", "pls"];
const NOISE = ["#@%!", "%&$#!", "@#$%", "!!#*@", "&%#@"];

/** Two crowds shouting across one screen. The wet line between them stops where the count says it should. */
function Front({ data, lead }: SceneProps) {
  const manners = data.manners!;
  const canvas = useRef<HTMLCanvasElement>(null);
  const actor = useRef<ActorHandle>(null);
  const kind = useRef<HTMLSpanElement>(null);
  const rude = useRef<HTMLSpanElement>(null);
  const pointer = usePointer();

  const root = useScene((tl, el, clock) => {
    const surface = canvas.current!;
    const ctx = surface.getContext("2d")!;
    const { w, h, dpr } = fitCanvas(surface);
    const rider = el.querySelector<HTMLElement>(".manners2__lead")!;
    const sign = el.querySelector<HTMLElement>(".manners2__sign")!;
    const size = rider.offsetWidth;
    // A landslide still leaves the loser enough room to be read.
    const least = w < 640 ? 0.27 : 0.2;
    const goal = clamp(manners.polite / Math.max(1, manners.polite + manners.curses), least, 1 - least);
    const run = { t: 0, at: 0.5, sign: -h, shove: 0 };
    const edge = new Float32Array(NODES).fill(w / 2);
    const speed = new Float32Array(NODES);
    const swing = { a: 0, v: 0 };
    const rowHeight = Math.max(38, Math.min(h * 0.098, w * 0.13));
    const rows = Math.ceil(h / rowHeight) + 1;
    const face = `900 ${(rowHeight * 0.84).toFixed(0)}px ${getComputedStyle(el).fontFamily}`;
    ctx.font = face;
    const line = (words: string[], row: number) => Array.from({ length: words.length }, (_, i) => words[(i + row * 2) % words.length]).join("  ") + "  ";
    const crowd = Array.from({ length: rows }, (_, row) => {
      const [soft, sharp] = [line(PLEAS, row), line(NOISE, row)];
      return { soft, sharp, softWide: ctx.measureText(soft).width, sharpWide: ctx.measureText(sharp).width, pace: 26 + ((row * 37) % 5) * 11 };
    });
    let lean = 0;

    const shout = (text: string, wide: number, shift: number, y: number) => {
      for (let x = -(((shift % wide) + wide) % wide); x < w; x += wide) ctx.fillText(text, x, y);
    };
    const border = () => {
      ctx.beginPath();
      ctx.moveTo(-20, -20);
      ctx.lineTo(edge[0]!, -20);
      for (let i = 0; i < NODES - 1; i++) {
        const y = (i / (NODES - 1)) * h;
        const next = ((i + 1) / (NODES - 1)) * h;
        ctx.quadraticCurveTo(edge[i]!, y, (edge[i]! + edge[i + 1]!) / 2, (y + next) / 2);
      }
      ctx.lineTo(edge[NODES - 1]!, h + 20);
      ctx.lineTo(-20, h + 20);
      ctx.closePath();
    };

    const frame = (dt: number, time: number) => {
      const p = pointer.current;
      const poke = p && performance.now() - p.at < 140 ? p : null;
      for (let step = 0; step < 2; step++) {
        const s = dt / 2;
        for (let i = 0; i < NODES; i++) {
          const y = (i / (NODES - 1)) * h;
          const wave = Math.sin(time * 2.1 + i * 0.5) * 9 + Math.sin(time * 3.3 - i * 0.82) * 6;
          const want = w * run.at + wave * (1 + run.shove * 3) + Math.sin(i * 1.1 + time * 9) * run.shove * w * 0.03;
          const up = edge[Math.max(0, i - 1)]!;
          const down = edge[Math.min(NODES - 1, i + 1)]!;
          let push = 0;
          if (poke && Math.abs(poke.x - edge[i]!) < w * 0.12) push = clamp(poke.vx, -1600, 1600) * 6 * Math.exp(-((y - poke.y) ** 2) / (2 * (h * 0.07) ** 2));
          speed[i] = speed[i]! + ((want - edge[i]!) * 60 + (up + down - 2 * edge[i]!) * 420 + push - speed[i]! * 5) * s;
        }
        for (let i = 0; i < NODES; i++) edge[i] = edge[i]! + speed[i]! * s;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = face;
      ctx.textBaseline = "middle";
      ctx.fillStyle = SHARP;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#7440ea";
      crowd.forEach((c, row) => shout(c.sharp, c.sharpWide, time * c.pace * 1.5, (row + 0.5) * rowHeight));
      ctx.save();
      border();
      ctx.fillStyle = SOFT;
      ctx.fill();
      ctx.clip();
      ctx.fillStyle = "#ffb6df";
      crowd.forEach((c, row) => shout(c.soft, c.softWide, -time * c.pace, (row + 0.5) * rowHeight));
      ctx.restore();
      border();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(8, w * 0.009);
      ctx.stroke();

      // The lead is stuck in the middle of it.
      const foot = Math.round((1 - (size * 0.45) / h) * (NODES - 1));
      const x = clamp(edge[foot]!, size * 0.52, w - size * 0.52);
      lean += (clamp(speed[foot]! * 0.03, -16, 16) - lean) * (1 - Math.exp(-dt * 9));
      rider.style.transform = `translate3d(${x - size / 2}px, 0, 0) rotate(${lean}deg)`;

      const near = p && performance.now() - p.at < 140 && p.y < h * 0.55 ? clamp(p.vx, -1400, 1400) * 0.05 : 0;
      swing.v += (-swing.a * 21 - swing.v * 1.1 + near + Math.sin(time * 1.2) * 0.9) * dt;
      swing.a += swing.v * dt;
      sign.style.transform = `translate3d(0, ${run.sign}px, 0) rotate(${swing.a}deg)`;
    };
    const show = () => {
      if (kind.current) kind.current.textContent = formatNumber(Math.round(manners.polite * run.t));
      if (rude.current) rude.current.textContent = formatNumber(Math.round(manners.curses * run.t));
    };
    if (clock.reduced) {
      Object.assign(run, { at: goal, sign: 0 });
      for (let i = 0; i < 300; i++) frame(1 / 60, 0);
    }
    const stop = clock.reduced ? () => {} : loop(clock, frame);

    const over = goal > 0.5 ? 1 : -1;
    tl.fromTo(".manners2__lead svg", { yPercent: 110 }, { yPercent: 0, duration: 0.8, ease: "back.out(1.6)" }, 0.25)
      .call(() => actor.current?.mood("wide"), [], 0.6)
      .fromTo(".manners2__count", { scale: 0 }, { scale: 1, duration: 0.7, ease: "elastic.out(1, 0.6)", stagger: 0.1 }, 0.3)
      .to(run, { t: 1, duration: 2.5, ease: "power1.inOut", onUpdate: show, onComplete: show }, 0.5)
      .to(run, { shove: 1, duration: 0.4 }, 0.4)
      .to(run, { at: 0.5 - over * 0.17, duration: 0.7, ease: "power2.inOut" }, 0.5)
      .to(run, { at: 0.5 + over * 0.12, duration: 0.6, ease: "power3.inOut" }, 1.25)
      .to(run, { at: 0.5 - over * 0.05, duration: 0.45, ease: "power2.inOut" }, 1.9)
      .to(run, { at: goal, duration: 0.55, ease: "power4.in" }, 2.33)
      .to(run, { shove: 0, duration: 0.7, ease: "power2.out" }, 2.9)
      .call(() => {
        swing.v = over * 46;
      }, [], 3.54)
      .to(run, { sign: 0, duration: 0.95, ease: "bounce.out" }, 3.49)
      .call(() => actor.current?.mood(manners.curses > manners.polite ? "sad" : "happy"), [], 4);
    hear(tl, "boing", 0.3);
    // One side pushes, the other pushes back.
    for (const [at, side] of [[0.6, -over], [1.44, over], [2.04, -over]] as const) {
      hear(tl, "slide", at, { pan: side * 0.6 });
      hear(tl, side < 0 ? "honk" : "ball", at + 0.12, { pan: side * 0.5, semi: side < 0 ? -3 : 3 });
    }
    hear(tl, "bang", 2.88, { gain: 0.8, pan: over * 0.4, duck: 0.3 });
    hear(tl, "clank", 3.84, { duck: 0.3 });
    hear(tl, "clank", 4.18, { gain: 0.45, semi: 3 });
    note(tl, ".manners2__note", 4.5);
    return stop;
  });

  const squeeze = (n: number) => ({ "--squeeze": Math.min(1, 5.2 / formatNumber(n).length) }) as CSSProperties;

  return (
    <section ref={root} className="scene manners2">
      <canvas ref={canvas} className="scene__canvas" aria-hidden="true" />
      <p className="manners2__count" style={squeeze(manners.polite)}>
        <span ref={kind}>{formatNumber(manners.polite)}</span> {manners.kind}
      </p>
      <p className="manners2__count manners2__count--rude" style={squeeze(manners.curses)}>
        <span ref={rude}>{formatNumber(manners.curses)}</span> {manners.rude}
      </p>
      <div className="manners2__lead">
        <Actor ref={actor} member={lead} />
      </div>
      <div className="manners2__sign">
        <div className="manners2__board">
          <p className="line line--small">{manners.cue}</p>
          <h2 style={{ "--squeeze": Math.min(1, 21 / manners.verdict.length) } as CSSProperties}>{manners.verdict}</h2>
          <p className="note manners2__note">{manners.note}</p>
        </div>
      </div>
    </section>
  );
}

export const manners2: Take = {
  color: () => SOFT,
  ink: () => "#ffffff",
  hold: () => 8.4,
  said: ({ data }) => {
    const m = data.manners!;
    return `${m.cue} ${formatNumber(m.polite)} ${m.kind} against ${formatNumber(m.curses)} ${m.rude}. ${m.verdict}. ${m.note}`;
  },
  View: Front,
};
