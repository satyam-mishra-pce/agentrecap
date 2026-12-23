"use client";

import { useMemo, useRef } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { groundFor } from "@/lib/cast";
import { scale, sound } from "@/lib/sound";
import { Fit, INK, Words, clamp, hear, loop, note, say, usePointer, useScene, type SceneProps } from "../kit";
import { headOf } from "../heads";
import type { Take, Takes } from "../variants";
import { affair1 } from "./Affair1";
import { affair2 } from "./Affair2";

interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  tx: number;
  ty: number;
  dent: number;
  dentV: number;
}

/** Your agents as heads, sized by how much of you they got. You hop between them, once per betrayal. */
export function Affair({ data, lead }: SceneProps) {
  const affair = data.affair!;
  const heads = useMemo(() => affair.lovers.map((l, i) => headOf(l.color, `lover${i}`)), [affair]);
  const faces = useRef<Array<ActorHandle | null>>([]);
  const you = useRef<ActorHandle>(null);
  const tally = useRef<HTMLSpanElement>(null);
  const pointer = usePointer();

  const root = useScene((tl, el, clock) => {
    const W = el.clientWidth;
    const H = el.clientHeight;
    const wide = W > H * 0.95;
    const nodes = Array.from(el.querySelectorAll<HTMLElement>(".head"));
    const visitor = el.querySelector<HTMLElement>(".affair__you")!;
    const alone = affair.lovers.length === 1;
    const small = Math.min(W, H);
    const main = alone ? small * 0.31 : wide ? Math.min(W * 0.2, H * 0.31) : Math.min(W * 0.33, H * 0.17);
    const home = alone ? { x: wide ? W * 0.29 : W / 2, y: H * 0.64 } : wide ? { x: W * 0.32, y: H * 0.64 } : { x: W * 0.5, y: H * 0.62 };
    const sides = affair.lovers.length - 1;

    const bodies: Body[] = affair.lovers.map((l, i) => {
      if (i === 0) return { x: home.x, y: -main * 1.4, vx: 0, vy: 0, r: main, tx: home.x, ty: home.y, dent: 0, dentV: 0 };
      const r = clamp(main * Math.sqrt(l.pct / affair.lovers[0]!.pct), small * 0.062, main * 0.9);
      let tx: number;
      let ty: number;
      if (wide) {
        // Lined up along the lower right, clear of the words above them.
        tx = W * (sides === 1 ? 0.75 : 0.61 + (0.3 * (i - 1)) / (sides - 1));
        ty = H * (sides > 1 && i % 2 ? 0.62 : 0.74);
      } else {
        tx = (W * i) / (sides + 1);
        ty = home.y + main + r + H * 0.035;
      }
      return { x: W + r * 2 + i * 90, y: ty - 120, vx: 0, vy: 0, r, tx, ty: Math.min(ty, H - r - 46), dent: 0, dentV: 0 };
    });

    const size = clamp(small * 0.15, 62, 150);
    const spot = (k: number) => {
      const b = bodies[k % 2 === 0 || sides === 0 ? 0 : 1 + (((k - 1) / 2) % sides)]!;
      return { x: b.x, y: b.y - b.r * (1 - b.dent) - size * 0.4, body: b };
    };
    const run = { hop: 0, drop: 1 };
    let landed = 0;

    const place = (dt: number) => {
      const p = pointer.current;
      for (const b of bodies) {
        b.vx += ((b.tx - b.x) * 95 - b.vx * 9.5) * dt;
        b.vy += ((b.ty - b.y) * 95 - b.vy * 9.5) * dt;
        if (p && performance.now() - p.at < 500) {
          const dx = b.x - p.x;
          const dy = b.y - p.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < b.r + 60) {
            b.vx += (dx / d) * 2400 * dt;
            b.vy += (dy / d) * 2400 * dt;
          }
        }
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.dentV += (-b.dent * 320 - b.dentV * 11) * dt;
        b.dent += b.dentV * dt;
      }
      for (let i = 0; i < bodies.length; i++)
        for (let j = i + 1; j < bodies.length; j++) {
          const a = bodies[i]!;
          const b = bodies[j]!;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy) || 1;
          const over = a.r + b.r + 8 - d;
          if (over <= 0) continue;
          const w = b.r / (a.r + b.r);
          a.x -= (dx / d) * over * w;
          a.y -= (dy / d) * over * w;
          b.x += (dx / d) * over * (1 - w);
          b.y += (dy / d) * over * (1 - w);
        }
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i]!;
        const node = nodes[i]!;
        node.style.width = node.style.height = `${b.r * 2}px`;
        node.style.transform = `translate(${b.x - b.r}px, ${b.y - b.r}px) scale(${1 + b.dent * 0.6}, ${1 - b.dent})`;
      }

      const k = Math.floor(run.hop);
      const f = run.hop - k;
      const from = spot(k);
      const to = spot(k + 1);
      const last = run.hop >= affair.hops;
      const x = last ? from.x : from.x + (to.x - from.x) * f;
      const arc = last ? 0 : 4 * f * (1 - f) * clamp(H * 0.2, 70, 210);
      const y = (last ? from.y : from.y + (to.y - from.y) * f) - arc - run.drop * H;
      visitor.style.transform = `translate(${x - size / 2}px, ${y - size / 2}px) scale(${last ? 1 + from.body.dent * 0.5 : 0.94}, ${last ? 1 - from.body.dent * 0.8 : 1.08})`;
      if (k > landed) {
        landed = k;
        from.body.dentV += 2.6;
        // Home is always the same note. Everybody else is a little higher than the last.
        sound.sfx("hop", { semi: k % 2 === 0 ? 0 : scale(1 + (k % 7)), pan: (from.x / W - 0.5) * 1.2 });
        sound.sfx("wood", { semi: k % 2 === 0 ? 0 : scale(1 + (k % 7)), gain: 0.7 });
        if (tally.current) tally.current.textContent = String(k);
      }
      const at = { x, y };
      faces.current.forEach((face) => face?.look(at));
    };
    visitor.style.width = visitor.style.height = `${size}px`;

    if (clock.reduced) {
      run.hop = affair.hops;
      run.drop = 0;
      for (const b of bodies) {
        b.x = b.tx;
        b.y = b.ty;
      }
    }
    place(0.001);
    const stop = clock.reduced ? () => {} : loop(clock, place);

    tl.to(run, { drop: 0, duration: 0.55, ease: "bounce.out" }, 0.75)
      .call(() => {
        bodies[0]!.dentV += 3;
        faces.current[0]?.mood("happy");
      }, [], 0.98);
    affair.lovers.forEach((_, i) => hear(tl, "pop", 0.12 + i * 0.12, { semi: -i * 2, gain: 0.8 }));
    hear(tl, "boing", 0.96);
    if (affair.hops > 0) {
      const time = clamp(affair.hops * 0.42, 0.6, 3);
      tl.to(run, { hop: affair.hops, duration: time, ease: affair.hops > 3 ? "power1.in" : "none" }, 1.75)
        .call(() => faces.current[0]?.mood("angry"), [], 2)
        .call(() => faces.current.slice(1).forEach((f) => f?.mood("happy")), [], 2)
        .call(() => you.current?.mood("sly"), [], 1.75);
      say(tl, ".affair__line", 1.75 + time * 0.8);
      note(tl, ".affair__note", 2.4 + time * 0.8);
    } else {
      tl.call(() => you.current?.mood("happy"), [], 1.4);
      say(tl, ".affair__line", 1.5);
      note(tl, ".affair__note", 2.1);
    }
    return stop;
  });

  return (
    <section ref={root} className="scene affair">
      {affair.hops > 1 ? (
        <div className="affair__tally" aria-hidden="true">
          <Fit sizer={String(affair.hops)}>
            <span ref={tally}>0</span>
          </Fit>
        </div>
      ) : null}
      {affair.lovers.map((l, i) => (
        <div key={l.name} className="head" data-small={i > 0 && l.pct < 12 ? "" : undefined}>
          <Actor
            ref={(h) => {
              faces.current[i] = h;
            }}
            member={heads[i]!}
          />
          <span className="head__name">
            {l.name} <b>{l.pct < 1 ? "<1" : Math.min(affair.lovers.length > 1 ? 99 : 100, Math.round(l.pct))}%</b>
          </span>
        </div>
      ))}
      <div className="affair__you">
        <Actor ref={you} member={lead} />
      </div>
      <div className="scene__copy">
        <h2 className="line affair__line">
          <Words>{affair.line}</Words>
        </h2>
        <p className="note affair__note">{affair.note}</p>
      </div>
    </section>
  );
}

const affair0: Take = {
  color: ({ lead }) => groundFor(lead, ["#ff9ad2", "#8fe3ff"]),
  ink: () => INK,
  hold: ({ data }) => (data.affair!.hops > 6 ? 8.6 : 7.4),
  said: ({ data }) => `${data.affair!.line} ${data.affair!.note}`,
  View: Affair,
};

export const affairTakes: Takes = [affair0, affair1, affair2];
