"use client";

import gsap from "gsap";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import type { CastMember } from "@/lib/cast";
import type { ShowData } from "@/lib/show";
import { scale, sound, type Held, type How, type Sfx } from "@/lib/sound";

export const INK = "#17110f";

export interface SceneProps {
  data: ShowData;
  /** Whoever is on stage: the neutral Agent before the reveal, the owner's character after. */
  lead: CastMember;
  name: string | null;
}

/** Shared by every scene so holding the screen freezes tweens, physics and marquees together. */
export interface SceneClock {
  reduced: boolean;
  paused: boolean;
  timelines: Set<gsap.core.Timeline>;
}

export function createClock(reduced: boolean): SceneClock {
  return { reduced, paused: false, timelines: new Set() };
}

export function pauseClock(clock: SceneClock, paused: boolean) {
  clock.paused = paused;
  for (const tl of clock.timelines) tl.paused(paused);
}

export const ClockContext = createContext<SceneClock>(createClock(false));

type Build = (tl: gsap.core.Timeline, root: HTMLElement, clock: SceneClock) => void | (() => void);

/** Runs a scene once. Reduced motion jumps straight to the last frame. */
export function useScene(build: Build) {
  const root = useRef<HTMLElement>(null);
  const clock = useContext(ClockContext);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    let cleanup: void | (() => void);
    const tl = gsap.timeline({ paused: clock.paused, data: clock });
    const ctx = gsap.context(() => {
      cleanup = build(tl, el, clock);
    }, el);
    if (clock.reduced) tl.progress(1);
    el.style.visibility = "visible";
    clock.timelines.add(tl);
    return () => {
      clock.timelines.delete(tl);
      cleanup?.();
      tl.kill();
      ctx.revert();
    };
    // Scenes mount fresh every time they are shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return root;
}

/** A frame loop that stops with the scene clock. Returns its own stop. */
export function loop(clock: SceneClock, frame: (dt: number, time: number) => void): () => void {
  let raf = 0;
  let last = performance.now();
  let time = 0;
  const run = (now: number) => {
    raf = requestAnimationFrame(run);
    const dt = Math.min(0.034, (now - last) / 1000);
    last = now;
    if (clock.paused || dt <= 0) return;
    time += dt;
    frame(dt, time);
  };
  raf = requestAnimationFrame(run);
  return () => cancelAnimationFrame(raf);
}

/** A short timeline started from inside a frame or a callback. It freezes with the rest and clears up after itself. */
export function beat(clock: SceneClock): gsap.core.Timeline {
  const tl = gsap.timeline({ paused: clock.paused, onComplete: () => void clock.timelines.delete(tl) });
  clock.timelines.add(tl);
  return tl;
}

/** Sounds are booked this much early, so they start on the dot and not on the next frame. */
const EARLY = 0.05;

/**
 * Puts a sound on a scene's timeline, next to the move that makes it. It freezes with the scene, and
 * where the scene jumps to its last frame it stays quiet. Goes after any call that has no time of its own.
 */
export function hear(tl: gsap.core.Timeline, name: Sfx, at: number, how: How = {}) {
  if ((tl.data as SceneClock | undefined)?.reduced) return;
  tl.call(() => sound.sfx(name, { ...how, in: at - tl.time() }), [], Math.max(0, at - EARLY));
}

/** Something else the sound does at a given moment. */
export function when(tl: gsap.core.Timeline, at: number, run: () => void) {
  if (!(tl.data as SceneClock | undefined)?.reduced) tl.call(run, [], at);
}

/** A sound that lasts as long as the scene does, or until it is stopped. Starts as soon as sound can. */
export function drone(clock: SceneClock, name: Sfx) {
  let held: Held | null = null;
  let now = 0;
  return {
    level(gain: number) {
      if (clock.reduced || (held && Math.abs(gain - now) < 0.03)) return;
      held ??= gain > 0.01 ? sound.hold(name) : null;
      held?.level(gain);
      now = gain;
    },
    stop() {
      held?.stop();
      held = null;
    },
  };
}

/** A number on its way up, heard. Each call that has moved on far enough plays the next note. */
export function climbing(name: Sfx, notes = 22, how: How = {}) {
  let last = 0;
  return (share: number) => {
    const step = Math.floor(share * notes);
    if (step <= last) return;
    last = step;
    sound.sfx(name, { ...how, semi: scale(Math.round((step / notes) * 12) - 5), gain: (how.gain ?? 1) * (0.5 + 0.5 * share) });
  };
}

const CAP = 0.675;

/**
 * One line of lettering that fills its box exactly, by choosing both the size and the
 * width of the typeface. `sizer` holds the box steady while the visible text counts up.
 */
export function Fit({ children, sizer, className = "" }: { children: ReactNode; sizer: string; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const probe = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = box.current;
    const ruler = probe.current;
    if (!el || !ruler) return;
    // Reduced motion gives everything a very short transition, and a ruler in transition lies.
    ruler.style.transition = "none";
    let live = true;
    const fit = () => {
      if (!live) return;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      const at = [50, 100, 150].map((s) => {
        ruler.style.fontStretch = `${s}%`;
        return ruler.offsetWidth / 100;
      }) as [number, number, number];
      const full = h / CAP;
      const need = w / full;
      let stretch: number;
      let size = full;
      if (need <= at[0]) {
        stretch = 50;
        size = w / at[0];
      } else if (need <= at[1]) stretch = 50 + ((need - at[0]) / (at[1] - at[0])) * 50;
      else stretch = Math.min(150, 100 + ((need - at[1]) / (at[2] - at[1])) * 50);
      el.style.setProperty("--size", `${size.toFixed(2)}px`);
      el.style.setProperty("--stretch", `${(stretch - 0.6).toFixed(1)}%`);
    };
    fit();
    void document.fonts.ready.then(fit);
    // `ready` can come and go before the first letter has asked for its font.
    document.fonts.addEventListener("loadingdone", fit);
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => {
      live = false;
      document.fonts.removeEventListener("loadingdone", fit);
      watch.disconnect();
    };
  }, [sizer]);

  return (
    <span ref={box} className={`fit ${className}`}>
      <span ref={probe} className="fit__probe" aria-hidden="true">
        {sizer}
      </span>
      <span className="fit__text">{children}</span>
    </span>
  );
}

/** Splits a line into words that can be thrown around one at a time. */
export function Words({ children, className = "" }: { children: string; className?: string }) {
  return (
    <span className={className}>
      {children.split(" ").map((word, i) => (
        <span key={i}>
          <span className="word">{word}</span>{" "}
        </span>
      ))}
    </span>
  );
}

/** Every headline lands the same way: words drop in wide and settle to width. */
export function say(tl: gsap.core.Timeline, target: string, at: number | string, pace = 0.055) {
  tl.fromTo(
    `${target} .word`,
    { autoAlpha: 0, yPercent: 70, scaleX: 1.35, scaleY: 0.6, rotate: () => gsap.utils.random(-7, 7) },
    { autoAlpha: 1, yPercent: 0, scaleX: 1, scaleY: 1, rotate: 0, duration: 0.85, ease: "elastic.out(1, 0.55)", stagger: pace },
    at,
  );
  if (typeof at !== "number") return;
  // The headline plays itself: up the scale a word at a time, and home on the last one.
  const words = gsap.utils.toArray<HTMLElement>(`${target} .word`).length;
  for (let i = 0; i < words; i++) hear(tl, "wood", at + 0.09 + i * pace, { semi: i === words - 1 ? 12 : scale(TUNE[i % TUNE.length]!), gain: i === words - 1 ? 0.7 : 0.35, pan: words > 1 ? (i / (words - 1)) * 0.5 - 0.25 : 0 });
}

const TUNE = [0, 2, 1, 3, 2, 4];

export function note(tl: gsap.core.Timeline, target: string, at: number | string) {
  tl.fromTo(target, { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: 0.55, ease: "power3.out" }, at);
}

/** Pointer position in viewport pixels, or null until there has been one. */
export function usePointer() {
  const point = useRef<{ x: number; y: number; vx: number; vy: number; at: number } | null>(null);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const last = point.current;
      const now = performance.now();
      const dt = last ? Math.max(1, now - last.at) / 1000 : 1;
      point.current = {
        x: e.clientX,
        y: e.clientY,
        vx: last ? (e.clientX - last.x) / dt : 0,
        vy: last ? (e.clientY - last.y) / dt : 0,
        at: now,
      };
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", move);
    };
  }, []);
  return point;
}

export function fitCanvas(canvas: HTMLCanvasElement): { w: number; h: number; dpr: number } {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  return { w, h, dpr };
}

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
