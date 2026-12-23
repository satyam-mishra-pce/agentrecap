"use client";

import { formatNumber } from "@agentrecap/shared";
import { useRef, type ReactNode } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { AGENT, groundFor, type CastMember } from "@/lib/cast";
import { sound } from "@/lib/sound";
import { Fit, INK, clamp, climbing, hear, loop, note, usePointer, useScene, type SceneProps } from "../kit";
import type { Take } from "../variants";

/** A terminal, off the desk and very pleased about it. */
const RUNAWAY: CastMember = {
  ...AGENT,
  id: "runaway",
  body: `
    <rect x="14" y="44" width="212" height="152" rx="26" fill="${INK}"/>
    <path fill="#5cf08c" d="M24 82h192v88c0 10-6 16-16 16H40c-10 0-16-6-16-16Z"/>
    <circle cx="44" cy="63" r="7" fill="#ff5f57"/><circle cx="66" cy="63" r="7" fill="#febc2e"/><circle cx="88" cy="63" r="7" fill="#28c840"/>
    <path fill="none" stroke="${INK}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" d="M42 104l14 12-14 12"/>`,
  skin: "#5cf08c",
  eyes: [
    { x: 104, y: 120, r: 27 },
    { x: 168, y: 120, r: 27 },
  ],
  pupil: 0.46,
};

const LINKS = 16;

/** Who is walking whom. */
function Trust2({ data, lead }: SceneProps) {
  const trust = data.trust!;
  const you = useRef<ActorHandle>(null);
  const it = useRef<ActorHandle>(null);
  const count = useRef<HTMLSpanElement>(null);
  const pointer = usePointer();
  const value = formatNumber(trust.count);

  const root = useScene((tl, el, clock) => {
    const W = el.clientWidth;
    const H = el.clientHeight;
    const dog = el.querySelector<HTMLElement>(".leash__dog")!;
    const walker = el.querySelector<HTMLElement>(".leash__you")!;
    const rope = el.querySelector<SVGPathElement>(".leash__rope path")!;
    const legs = Array.from(el.querySelectorAll<HTMLElement>(".leash__leg"));
    const tail = el.querySelector<HTMLElement>(".leash__tail")!;
    const tongue = el.querySelector<HTMLElement>(".leash__tongue")!;
    const puffs = Array.from(el.querySelectorAll<HTMLElement>(".leash__puff"));
    const layers = Array.from(el.querySelectorAll<HTMLElement>(".leash__strip"), (node) => ({ node, pace: Number(node.dataset.pace), unit: (node.firstElementChild as HTMLElement).offsetWidth }));
    const a = { x: dog.offsetLeft, y: dog.offsetTop, s: dog.offsetWidth };
    const b = { x: walker.offsetLeft, y: walker.offsetTop, s: walker.offsetWidth };
    /** speed 0 to 1; in: how far off stage both of them still are; gap: slack in the lead. */
    const run = { speed: 0, in: 1, gap: 0.34, share: 0 };
    const nodes = Array.from({ length: LINKS }, () => ({ x: b.x, y: b.y, px: b.x, py: b.y }));
    let road = 0;
    let stride = 0;
    let first = true;

    const frame = (dt: number, time: number) => {
      const v = run.speed;
      road += dt * W * 0.95 * v;
      const step = Math.floor(stride / Math.PI);
      stride += dt * (3 + 17 * v);
      if (v > 0.2 && !clock.reduced && Math.floor(stride / Math.PI) > step) sound.sfx("gallop", { gain: 0.6 * v, semi: step % 2, pan: 0.3 });
      for (const l of layers) l.node.style.transform = `translateX(${-((road * l.pace) % l.unit)}px)`;

      const bound = Math.abs(Math.sin(stride)) * v;
      const reach = Math.sin(time * 2.1) * a.s * 0.05 * v;
      const dx = a.x - run.gap * W * 0.5 + reach - run.in * W;
      const dy = a.y - bound * a.s * 0.13;
      dog.style.transform = `translate(${dx - a.x}px, ${dy - a.y}px) rotate(${Math.sin(stride) * 5 * v}deg)`;
      legs.forEach((leg, i) => {
        const pair = i < 2 ? 0 : Math.PI * 0.8;
        leg.style.transform = `rotate(${Math.sin(stride + pair + (i % 2) * 0.5) * 58 * v}deg)`;
      });
      tail.style.transform = `rotate(${-28 + Math.sin(time * (7 + 12 * v)) * 24}deg)`;
      tongue.style.transform = `rotate(${20 + 38 * v + Math.sin(stride * 1.4) * 12 * v}deg) scaleY(${0.6 + 0.5 * v})`;

      // Dragged: heels in, then a stone, then no heels at all.
      const hop = Math.max(0, Math.sin(time * 2.6)) ** 6 * v;
      const wx = b.x - run.in * W + Math.sin(time * 3.4) * b.s * 0.03 * v;
      const wy = b.y - hop * b.s * 0.42;
      walker.style.transform = `translate(${wx - b.x}px, ${wy - b.y}px) rotate(${-17 * v + hop * 34 + Math.sin(time * 31) * 0.8 * v}deg)`;

      puffs.forEach((puff, i) => {
        const age = (time * 1.9 + i / puffs.length) % 1;
        const size = v > 0.3 && hop < 0.2 ? Math.sin(Math.PI * age) : 0;
        puff.style.transform = `translate(${wx + b.s * 0.3 - age * b.s * 1.1}px, ${b.y + b.s * (0.94 - age * 0.22 - (i % 3) * 0.05)}px) scale(${size})`;
      });

      // The leash is a real rope: it sags when nobody pulls and hums when somebody does.
      const start = { x: wx + b.s * 0.78, y: wy + b.s * 0.56 };
      const end = { x: dx + a.s * 0.1, y: dy + a.s * 0.62 };
      const span = Math.hypot(end.x - start.x, end.y - start.y);
      const link = (span * (1.002 + (1 - v) * 0.13)) / (LINKS - 1);
      if (first) {
        first = false;
        nodes.forEach((n, i) => {
          n.x = n.px = start.x + ((end.x - start.x) * i) / (LINKS - 1);
          n.y = n.py = start.y + ((end.y - start.y) * i) / (LINKS - 1);
        });
      }
      const p = pointer.current;
      const pluck = p && performance.now() - p.at < 120 ? p : null;
      nodes.forEach((n, i) => {
        const vx = (n.x - n.px) * 0.985;
        const vy = (n.y - n.py) * 0.985;
        n.px = n.x;
        n.py = n.y;
        n.x += vx;
        n.y += vy + H * (1.9 - 1.75 * v) * dt * dt + Math.sin(time * 38 + i * 1.7) * 0.5 * v;
        if (pluck && Math.hypot(n.x - pluck.x, n.y - pluck.y) < 60) n.y += clamp(pluck.vy * dt, -26, 26);
      });
      for (let pass = 0; pass < 14; pass++) {
        Object.assign(nodes[0]!, start);
        Object.assign(nodes[LINKS - 1]!, end);
        for (let i = 1; i < LINKS; i++) {
          const [m, n] = [nodes[i - 1]!, nodes[i]!];
          const [ex, ey] = [n.x - m.x, n.y - m.y];
          const d = Math.hypot(ex, ey) || 1;
          const k = ((d - link) / d) * 0.5;
          m.x += ex * k;
          m.y += ey * k;
          n.x -= ex * k;
          n.y -= ey * k;
        }
      }
      Object.assign(nodes[0]!, start);
      Object.assign(nodes[LINKS - 1]!, end);
      let d = `M${start.x.toFixed(1)} ${start.y.toFixed(1)}`;
      for (let i = 1; i < LINKS - 1; i++) {
        const [m, n] = [nodes[i]!, nodes[i + 1]!];
        d += `Q${m.x.toFixed(1)} ${m.y.toFixed(1)} ${((m.x + n.x) / 2).toFixed(1)} ${((m.y + n.y) / 2).toFixed(1)}`;
      }
      rope.setAttribute("d", `${d}L${end.x.toFixed(1)} ${end.y.toFixed(1)}`);
    };
    const patter = climbing("wood", 30, { gain: 0.65 });
    const show = () => {
      if (!clock.reduced) patter(run.share);
      if (count.current) count.current.textContent = formatNumber(Math.round(trust.count * run.share));
    };

    if (clock.reduced) {
      Object.assign(run, { speed: 1, in: 0, gap: 0, share: 1 });
      for (let i = 0; i < 120; i++) frame(1 / 60, 0.9);
      show();
    }
    const stop = clock.reduced ? () => {} : loop(clock, frame);
    show();
    tl.fromTo(".leash__value", { yPercent: -200, scaleY: 1.6 }, { yPercent: 0, scaleY: 1, duration: 0.9, ease: "elastic.out(1, 0.6)" }, 0.05)
      .to(run, { in: 0, duration: 0.95, ease: "power2.out" }, 0)
      .call(() => it.current?.look({ x: W * 3, y: H * 0.7 }), [], 0.1)
      .call(() => it.current?.mood("wide"), [], 1.05)
      .call(() => you.current?.mood("sly"), [], 0.6)
      // It has seen something. It is gone.
      .to(run, { gap: 0, duration: 0.42, ease: "power3.in" }, 1.35)
      .to(run, { speed: 1, duration: 0.75, ease: "power2.in" }, 1.3)
      .call(() => you.current?.mood("wide"), [], 1.72)
      .to(run, { share: 1, duration: 2.49, ease: "power1.in", onUpdate: show, onComplete: show }, 1.35)
      .fromTo(".leash__value", { scaleX: 1.05, scaleY: 0.88 }, { scaleX: 1, scaleY: 1, duration: 0.7, ease: "elastic.out(1, 0.35)", immediateRender: false }, 3.84)
      .call(() => it.current?.mood("happy"), [], 2.4)
      .call(() => you.current?.mood("sad"), [], 5);
    hear(tl, "thud", 0.24);
    hear(tl, "bark", 1.08, { pan: 0.4 });
    hear(tl, "bark", 1.32, { pan: 0.4, semi: 2 });
    hear(tl, "twang", 1.7);
    hear(tl, "bang", 3.84, { gain: 0.8, duck: 0.3 });
    for (const [at, semi] of [[4.32, 3], [4.56, 5], [6.24, 3]] as const) hear(tl, "bark", at, { pan: 0.4, semi, gain: 0.7 });
    note(tl, ".leash__line", 1);
    note(tl, ".leash__note", 4.2);
    return stop;
  });

  const strip = (pace: number, name: string, unit: ReactNode) => (
    <div className={`leash__strip leash__strip--${name}`} data-pace={pace} aria-hidden="true">
      {[0, 1, 2].map((k) => (
        <div key={k}>{unit}</div>
      ))}
    </div>
  );

  return (
    <section ref={root} className="scene leash">
      {strip(
        0.16,
        "hills",
        <svg viewBox="0 0 1200 200" preserveAspectRatio="none">
          <path d="M0 200V120C120 20 240 20 360 110S560 150 700 70 960 30 1200 120V200Z" />
        </svg>,
      )}
      {strip(
        0.5,
        "posts",
        <svg viewBox="0 0 1200 200" preserveAspectRatio="none">
          <path d="M0 96H1200V112H0ZM0 140H1200V156H0ZM60 70h26v130H60ZM360 70h26v130h-26ZM660 70h26v130h-26ZM960 70h26v130h-26Z" />
        </svg>,
      )}
      <div className="leash__road" />
      {strip(
        1,
        "dashes",
        <svg viewBox="0 0 1200 20" preserveAspectRatio="none">
          <path d="M40 4h190v12H40ZM440 4h190v12H440ZM840 4h190v12H840Z" />
        </svg>,
      )}
      <div className="leash__copy">
        <h2>
          <Fit sizer={value} className="leash__value">
            <span ref={count}>{value}</span>
          </Fit>
          <span className="line line--small leash__line">{trust.line}</span>
        </h2>
        <p className="note leash__note">{trust.note}</p>
      </div>
      {Array.from({ length: 7 }, (_, i) => (
        <i key={i} className="leash__puff" />
      ))}
      <svg className="leash__rope" aria-hidden="true">
        <path fill="none" stroke="#ff2f4e" strokeWidth="9" strokeLinecap="round" />
      </svg>
      <div className="leash__you">
        <Actor ref={you} member={lead} legs />
      </div>
      <div className="leash__dog" aria-hidden="true">
        <i className="leash__tail" />
        {[22, 34, 68, 80].map((x) => (
          <i key={x} className="leash__leg" style={{ left: `${x - 4}%` }} />
        ))}
        <Actor ref={it} member={RUNAWAY} />
        <i className="leash__tongue" />
      </div>
    </section>
  );
}

export const trust2: Take = {
  color: ({ lead }) => groundFor(lead, ["#ffb629", "#8fd8ff"]),
  ink: () => INK,
  hold: () => 8.2,
  said: ({ data }) => `${formatNumber(data.trust!.count)} ${data.trust!.line} ${data.trust!.note}`,
  View: Trust2,
};
