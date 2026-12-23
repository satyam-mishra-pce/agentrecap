"use client";

import { formatHour } from "@agentrecap/shared";
import { useRef } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { scale, sound } from "@/lib/sound";
import { Fit, INK, Words, clamp, hear, fitCanvas, loop, note, say, usePointer, useScene, type SceneProps } from "../kit";
import type { Take, Takes } from "../variants";
import { hours1 } from "./Hours1";
import { hours2 } from "./Hours2";

type Rgb = [number, number, number];

/** The sky by the hour. */
const SKY: Array<[number, string]> = [
  [0, "#0b1238"],
  [4, "#1d1b5e"],
  [5.6, "#7a3f98"],
  [6.8, "#ff8d6b"],
  [8.4, "#ffd27f"],
  [10.5, "#9be0ff"],
  [13, "#5ecbff"],
  [16, "#86d8ff"],
  [17.6, "#ffb347"],
  [19, "#ff6a5c"],
  [20.3, "#8e3fa8"],
  [21.8, "#232070"],
  [24, "#0b1238"],
];

const parse = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

function sky(hour: number): Rgb {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 1; i < SKY.length; i++) {
    const [to, b] = SKY[i]!;
    const [from, a] = SKY[i - 1]!;
    if (h > to) continue;
    const t = (h - from) / (to - from);
    const [ca, cb] = [parse(a), parse(b)];
    return [0, 1, 2].map((k) => ca[k]! + (cb[k]! - ca[k]!) * t) as Rgb;
  }
  return parse(SKY[0]![1]);
}

/** Twenty-four hours go by. The sun does the rounds and every hour stands up to be counted. */
export function Hours({ data, lead }: SceneProps) {
  const clock24 = data.clock!;
  const canvas = useRef<HTMLCanvasElement>(null);
  const actor = useRef<ActorHandle>(null);
  const label = useRef<HTMLSpanElement>(null);
  const tally = useRef<HTMLSpanElement>(null);
  const pointer = usePointer();

  const root = useScene((tl, el, clock) => {
    const surface = canvas.current!;
    const ctx = surface.getContext("2d")!;
    const { w, h, dpr } = fitCanvas(surface);
    const seat = el.querySelector(".hours__lead")!.getBoundingClientRect();
    const cx = seat.left + seat.width / 2;
    const cy = seat.top + seat.height / 2;
    const inner = seat.width * 0.66;
    const most = Math.max(...clock24.hours);
    // On a phone the copy sits above the dial, so the bars stop short of it.
    const copyEnd = el.querySelector(".hours__copy")!.getBoundingClientRect().bottom;
    const room = w > h * 0.95 ? h * 0.395 - inner : Math.max(24, Math.min(w * 0.4 - inner, h * 0.3, cy - copyEnd - inner - 14));
    const bars = clock24.hours.map((n) => ({ to: Math.max(4, (n / most) * room), len: 0, v: 0, on: false }));
    const orbit = inner + room + Math.min(44, w * 0.05);
    const hand = { hour: -0.4 };
    const peakTurn = clock24.peak + 24.5;
    let free = false;
    let shown = -1;

    const frame = (dt: number, time: number) => {
      const p = pointer.current;
      if (free && p) {
        const dx = p.x - cx;
        const dy = p.y - cy;
        const over = Math.hypot(dx, dy) < orbit + 60 && performance.now() - p.at < 2600;
        let want = over ? ((Math.atan2(dy, dx) / (Math.PI * 2)) * 24 + 6 + 48) % 24 : clock24.peak + 0.5;
        const here = ((hand.hour % 24) + 24) % 24;
        if (want - here > 12) want -= 24;
        if (here - want > 12) want += 24;
        hand.hour += (want - here) * (1 - Math.exp(-dt * 9));
      }
      const now = hand.hour;
      const at = ((Math.floor(now) % 24) + 24) % 24;
      const [r, g, b] = sky(now);
      const night = r * 0.299 + g * 0.587 + b * 0.114 < 120;
      el.style.setProperty("--sky", `rgb(${r | 0} ${g | 0} ${b | 0})`);
      el.style.setProperty("--on-sky", night ? "#ffffff" : "#17110f");
      if (at !== shown) {
        shown = at;
        // The day as a tune: the busier the hour, the higher and louder its note.
        if (!clock.reduced) {
          const busy = clock24.hours[at]! / most;
          sound.sfx("wood", { semi: scale(Math.round(busy * 9) - 3), gain: 0.4 + busy * 0.6, pan: at / 16 - 0.72 });
        }
        if (label.current) label.current.textContent = formatHour(at);
        if (tally.current) tally.current.textContent = clock24.tally(clock24.hours[at]!);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.translate(cx, cy);
      ctx.lineCap = "round";
      ctx.lineWidth = Math.max(6, ((Math.PI * 2 * inner) / 24) * 0.68);
      bars.forEach((bar, i) => {
        if (now >= i + 0.15) bar.on = true;
        if (bar.on) {
          const target = i === at && now > 24 ? bar.to * 1.07 : bar.to;
          bar.v += ((target - bar.len) * 210 - bar.v * 13) * dt;
          bar.len = Math.max(0, bar.len + bar.v * dt);
        }
        if (!bar.on) return;
        const a = ((i + 0.5) / 24) * Math.PI * 2 - Math.PI / 2;
        ctx.strokeStyle = i === at ? "#ffd21f" : night ? "rgba(255,255,255,.92)" : "#17110f";
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
        ctx.lineTo(Math.cos(a) * (inner + bar.len), Math.sin(a) * (inner + bar.len));
        ctx.stroke();
      });

      // Sun by day, moon by night.
      const a = (now / 24) * Math.PI * 2 - Math.PI / 2;
      const [sx, sy] = [Math.cos(a) * orbit, Math.sin(a) * orbit];
      const size = Math.min(30, w * 0.045);
      const hourNow = ((now % 24) + 24) % 24;
      const sun = hourNow > 6 && hourNow < 19.4;
      ctx.fillStyle = sun ? "#fff3b0" : "#ffffff";
      ctx.beginPath();
      if (sun) {
        for (let i = 0; i < 24; i++) {
          const ra = (i / 24) * Math.PI * 2 + time * 0.7;
          const rr = i % 2 ? size * 1.02 : size * 1.42;
          ctx.lineTo(sx + Math.cos(ra) * rr, sy + Math.sin(ra) * rr);
        }
        ctx.closePath();
      } else ctx.arc(sx, sy, size, 0, Math.PI * 2);
      ctx.fill();
      if (!sun) {
        ctx.fillStyle = `rgb(${r | 0} ${g | 0} ${b | 0})`;
        ctx.beginPath();
        ctx.arc(sx + size * 0.46, sy - size * 0.28, size * 0.86, 0, Math.PI * 2);
        ctx.fill();
      }
      actor.current?.look({ x: cx + sx, y: cy + sy });
      actor.current?.mood(hourNow < 5 || hourNow > 22.5 ? "drowsy" : "rest");
    };

    if (clock.reduced) {
      hand.hour = peakTurn;
      for (let i = 0; i < 90; i++) frame(1 / 60, 0);
    }
    const stop = clock.reduced ? () => {} : loop(clock, frame);
    tl.fromTo(".hours__lead", { scale: 0 }, { scale: 1, duration: 0.8, ease: "elastic.out(1, 0.55)" }, 0)
      .to(hand, { hour: 24, duration: 2.9, ease: "sine.inOut" }, 0.3)
      .to(hand, { hour: peakTurn, duration: clamp(0.25 + clock24.peak * 0.055, 0.4, 1.4), ease: "back.out(1.1)" }, 3.2)
      .call(() => {
        free = true;
      });
    hear(tl, "boing", 0.05, { gain: 0.7 });
    hear(tl, "bell", 3.25 + clamp(0.25 + clock24.peak * 0.055, 0.4, 1.4), { semi: 7, duck: 0.15 });
    say(tl, ".hours__line", 3.9);
    note(tl, ".hours__note", 4.5);
    return stop;
  });

  return (
    <section ref={root} className="scene hours">
      <canvas ref={canvas} className="scene__canvas" aria-hidden="true" />
      <div className="hours__lead">
        <Actor ref={actor} member={lead} />
      </div>
      <div className="scene__copy hours__copy">
        <h2>
          <Fit sizer="12 PM" className="hours__time">
            <span ref={label}>{formatHour(clock24.peak)}</span>
          </Fit>
          <span className="hours__tally" ref={tally} aria-hidden="true" />
          <Words className="line hours__line">{clock24.line}</Words>
        </h2>
        <p className="note hours__note">{clock24.note}</p>
      </div>
    </section>
  );
}

const hours0: Take = {
  color: () => "#0b1238",
  ink: ({ data }) => (data.clock!.peak > 6 && data.clock!.peak < 19 ? INK : "#ffffff"),
  hold: () => 8,
  said: ({ data }) => `Busiest at ${formatHour(data.clock!.peak)}. ${data.clock!.line} ${data.clock!.note}`,
  View: Hours,
};

export const hoursTakes: Takes = [hours0, hours1, hours2];
