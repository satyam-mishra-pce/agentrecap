"use client";

import gsap from "gsap";
import { useRef } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { groundFor } from "@/lib/cast";
import { quoteCaption } from "@/lib/show-late";
import { BEAT, sound } from "@/lib/sound";
import { hear, loop, note, usePointer, useScene, when, type SceneProps } from "../kit";
import type { Take } from "../variants";
import type { ExhibitExtra } from "./Exhibit";
import { useFill } from "./fill";

const DARK = "#17110f";

/** Somebody goes looking with a torch, reads what you said off the wall, and then finds the switch. */
function Torch({ data, quote, lead, choice }: SceneProps & ExhibitExtra) {
  const actor = useRef<ActorHandle>(null);
  const caption = quoteCaption(quote, data.mix.exhibit);
  const words = `“${quote.text}”`.split(" ");
  const pointer = usePointer();
  const text = useFill<HTMLHeadingElement>((width) => width * 0.24);
  const lights = useRef<(on: boolean) => void>(() => {});

  const root = useScene((tl, el, clock) => {
    const dark = el.querySelector<SVGPathElement>(".exhibit1__dark")!;
    const beam = el.querySelector<SVGPathElement>(".exhibit1__beam")!;
    const lamp = el.querySelector<HTMLElement>(".exhibit1__lamp")!;
    const spans = Array.from(el.querySelectorAll<HTMLElement>(".exhibit1__quote .word"));
    const w = el.clientWidth;
    const h = el.clientHeight;
    const boxes = spans.map((word) => word.getBoundingClientRect());
    const holder = el.querySelector(".exhibit1__lead")!.getBoundingClientRect();
    const from = { x: holder.left + holder.width * 0.3, y: holder.top + holder.height * 0.62 };
    const radius = Math.max(boxes[0]!.height * 1.05, 62);
    const spot = { x: from.x - radius, y: from.y - radius, r: 0, glow: 1 };
    const flood = Math.hypot(w, h) * 1.15;
    const swing = { a: 7, v: 0 };
    const lift = spans.map(() => 0);
    let lit = false;

    const frame = (dt: number, time: number) => {
      const shake = lit ? 0 : 1;
      const x = spot.x + (Math.sin(time * 7.1) * 3 + Math.sin(time * 4.3) * 4) * shake;
      const y = spot.y + (Math.cos(time * 5.7) * 3 + Math.sin(time * 3.1) * 4) * shake;
      const [r, d] = [Math.max(0.1, spot.r), Math.max(0.2, spot.r * 2)];
      dark.setAttribute("d", spot.r >= flood ? "" : `M0 0H${w}V${h}H0ZM${x - r} ${y}a${r} ${r} 0 1 0 ${d} 0a${r} ${r} 0 1 0 ${-d} 0Z`);
      // The two lines from the torch that just touch the circle.
      const [dx, dy] = [x - from.x, y - from.y];
      const far = Math.hypot(dx, dy);
      if (!lit && far > spot.r + 4 && spot.r > 2) {
        const a = Math.atan2(dy, dx);
        const b = Math.acos(spot.r / far);
        const touch = (t: number) => `${(x - Math.cos(t) * spot.r).toFixed(1)} ${(y - Math.sin(t) * spot.r).toFixed(1)}`;
        beam.setAttribute("d", `M${from.x} ${from.y}L${touch(a - b)}A${spot.r} ${spot.r} 0 0 1 ${touch(a + b)}Z`);
      } else beam.setAttribute("d", "");
      if (!lit) actor.current?.look({ x, y });

      const p = pointer.current;
      const near = p && performance.now() - p.at < 1500 ? p : null;
      swing.v += (-swing.a * 9 - swing.v * 0.55 + (near && near.y < h * 0.5 ? gsap.utils.clamp(-900, 900, near.vx) * 0.04 : 0) + Math.sin(time) * 0.8) * dt;
      swing.a += swing.v * dt;
      lamp.style.transform = `rotate(${swing.a}deg)`;
      if (!lit) return;
      // Once it is lit the words shy away from being pointed at.
      spans.forEach((word, i) => {
        const b = boxes[i]!;
        const d = near ? Math.hypot(near.x - b.left - b.width / 2, near.y - b.top - b.height / 2) : 9999;
        const want = Math.exp(-(d * d) / (2 * (b.height * 1.1) ** 2)) + Math.max(0, Math.sin(time * 1.6 - i * 0.5) - 0.9) * 1.4;
        if (Math.abs(want - lift[i]!) < 0.002 && want < 0.002) return;
        lift[i] = lift[i]! + (want - lift[i]!) * (1 - Math.exp(-dt * 12));
        word.style.transform = `translateY(${-lift[i]! * b.height * 0.13}px) rotate(${lift[i]! * (i % 2 ? 4 : -4)}deg)`;
      });
    };
    if (clock.reduced) {
      spot.r = flood;
      lit = true;
      swing.a = 0;
      frame(1 / 60, 0);
    }
    const stop = clock.reduced ? () => {} : loop(clock, frame);

    lights.current = (on) => {
      if (clock.reduced || on) return;
      gsap.to(spot, { r: 0, duration: 0.36, ease: "power3.in" });
      actor.current?.mood("shut");
    };

    // Read along each line of the quote, then back for the next.
    const lines: Array<{ left: number; right: number; y: number }> = [];
    for (const b of boxes) {
      const y = b.top + b.height / 2;
      const line = lines[lines.length - 1];
      if (line && Math.abs(line.y - y) < b.height / 2) line.right = b.right;
      else lines.push({ left: b.left, right: b.right, y });
    }
    const total = lines.reduce((sum, l) => sum + l.right - l.left, 0);
    const reading = Math.min(3.4, 1.3 + words.length * 0.12);
    tl.fromTo(".exhibit1__lead", { yPercent: 100 }, { yPercent: 0, duration: 0.6, ease: "back.out(1.6)" }, 0.1)
      .call(() => actor.current?.mood("wide", true), [], 0.1)
      .to(spot, { r: radius, duration: 0.35, ease: "back.out(2.2)" }, 0.65);
    let at = 0.8;
    const hop = Math.min(0.34, 1.6 / lines.length);
    // Whatever is playing is playing next door, until the lights are on.
    when(tl, 0.01, () => sound.muffle(300, 0.05));
    hear(tl, "click", 0.66);
    lines.forEach((line) => {
      hear(tl, "swish", at, { gain: 0.4 });
      const reach = Math.max(0, line.right - line.left - radius * 1.3);
      const long = Math.max(0.2, ((line.right - line.left) / total) * reading);
      tl.to(spot, { x: line.left + radius * 0.65, y: line.y, duration: hop, ease: "power3.inOut" }, at).to(spot, { x: line.left + radius * 0.65 + reach, duration: long, ease: "sine.inOut" }, at + hop);
      at += hop + long;
    });
    // The switch waits for the beat.
    at = Math.ceil((at + 0.22) / BEAT) * BEAT - 0.22;
    hear(tl, "switch", at + 0.22, { duck: 0.3 });
    when(tl, at + 0.22, () => sound.muffle(null, 0.2));
    hear(tl, "clank", at + 0.8, { gain: 0.4, semi: 5 });
    tl.to(spot, { r: radius * 0.7, duration: 0.16, ease: "power2.in" }, at + 0.05)
      .call(() => {
        lit = true;
        swing.v = 90;
        actor.current?.look(null);
        actor.current?.mood("shut");
      }, [], at + 0.22)
      .to(spot, { r: flood, duration: 0.5, ease: "power3.in" }, at + 0.22)
      .fromTo(".exhibit1__bulb", { fill: "#6d6560" }, { fill: "#ffe98a", duration: 0.01 }, at + 0.22)
      .to(".exhibit1__torch", { rotate: 70, y: 260, duration: 0.5, ease: "power2.in" }, at + 0.35)
      .call(() => actor.current?.mood(quote.category === "polite" ? "happy" : "sad"), [], at + 1.1);
    note(tl, ".exhibit1__said", at + 0.6);
    note(tl, ".exhibit1__ruling", at + 0.95);
    return stop;
  });

  return (
    <section ref={root} className="scene exhibit1">
      <div className="exhibit1__lamp">
        <svg viewBox="0 0 120 400" overflow="visible" aria-hidden="true">
          <path stroke="#17110f" strokeWidth="6" d="M60 -200V322" />
          <circle className="exhibit1__bulb" cx="60" cy="366" r="29" fill="#ffe98a" />
          <path fill="#17110f" d="M42 312h36v30H42z" />
        </svg>
      </div>
      <div className="exhibit1__copy">
        <h2 ref={text} className="exhibit1__quote">
          <span>
            {words.map((word, i) => (
              <span key={i}>
                <span className="word" data-word="">
                  {word}
                </span>{" "}
              </span>
            ))}
          </span>
        </h2>
        <p className="note exhibit1__said">{caption.said}</p>
        {choice ? (
          <div className="exhibit1__ruling choice" data-solid="">
            <button
              type="button"
              className="key key--quiet"
              aria-pressed={!choice.kept}
              onClick={() => {
                lights.current(false);
                choice.decide(false);
              }}
            >
              {caption.burn}
            </button>
            <button type="button" className="key" aria-pressed={choice.kept} onClick={() => choice.decide(true)}>
              {caption.keep}
            </button>
            <p>{caption.hint}</p>
          </div>
        ) : (
          <p className="note exhibit1__ruling">{caption.ruling}</p>
        )}
      </div>
      <svg className="exhibit1__night" aria-hidden="true">
        <path className="exhibit1__dark" fill={DARK} fillRule="evenodd" />
        <path className="exhibit1__beam" fill="#ffe98a" fillOpacity="0.2" />
      </svg>
      <div className="exhibit1__lead">
        <Actor ref={actor} member={lead} />
        <svg className="exhibit1__torch" viewBox="0 0 100 100" overflow="visible" aria-hidden="true">
          <g transform="rotate(38 50 50)">
            <rect x="34" y="42" width="32" height="70" rx="9" fill="#ff3b30" />
            <path fill="#ffd21f" d="M20 8h60l-12 38H32z" />
            <ellipse cx="50" cy="8" rx="30" ry="8" fill="#fff" />
          </g>
        </svg>
      </div>
    </section>
  );
}

export const exhibit1: Take<ExhibitExtra> = {
  color: () => DARK,
  ink: () => "#ffffff",
  hold: ({ choice }) => (choice ? 16 : 9.4),
  said: ({ data, quote, choice }) => {
    if (choice) return null;
    const caption = quoteCaption(quote, data.mix.exhibit);
    return `"${quote.text}" ${caption.said} ${caption.ruling}`;
  },
  View: (props) => (
    <div className="exhibit1__room" style={{ "--ground": groundFor(props.lead, ["#7a2cff", "#e0263c"]) } as React.CSSProperties}>
      <Torch {...props} />
    </div>
  ),
};
