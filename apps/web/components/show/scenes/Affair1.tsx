"use client";

import { formatNumber } from "@agentrecap/shared";
import gsap from "gsap";
import { useMemo, useRef, type CSSProperties } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import type { MoodName } from "@/lib/gaze";
import { shareOf } from "@/lib/show";
import { headOf } from "../heads";
import { sound } from "@/lib/sound";
import { INK, Words, beat, clamp, hear, note, say, useScene, type SceneProps } from "../kit";
import type { Take } from "../variants";

const POSES: Array<{ mood: MoodName; rotate: number; flip: number }> = [
  { mood: "happy", rotate: -7, flip: 1 },
  { mood: "wide", rotate: 11, flip: -1 },
  { mood: "sly", rotate: -14, flip: 1 },
  { mood: "shut", rotate: 6, flip: -1 },
];

/** A tabloid spread. Every agent gets as much of the page as it got of you, and you keep turning up in the wrong picture. */
function Affair1({ data, lead }: SceneProps) {
  const affair = data.affair!;
  const { lovers, hops, settled } = affair;
  const heads = useMemo(() => lovers.map((l, i) => headOf(l.color, `shot${i}`)), [lovers]);
  const faces = useRef<Array<ActorHandle | null>>([]);
  const you = useRef<ActorHandle>(null);
  const tally = useRef<HTMLElement>(null);
  const alone = lovers.length === 1;
  // Small shares still need room for a face and a name.
  const main = alone ? 100 : clamp(lovers[0]!.pct, 50, 70);
  const rest = lovers.slice(1).map((l) => Math.sqrt(Math.max(l.pct, 5)));

  const root = useScene((tl, el, clock) => {
    const shots = gsap.utils.toArray<HTMLElement>(".shot");
    const flashes = gsap.utils.toArray<HTMLElement>(".shot__flash");
    const subject = el.querySelector<HTMLElement>(".snaps__you")!;
    const spread = el.querySelector<HTMLElement>(".snaps__spread")!;
    const at = shots.map((shot) => ({ x: shot.offsetLeft, y: shot.offsetTop, w: shot.offsetWidth, h: shot.offsetHeight }));
    let taken = 0;

    const snap = (tile: number, count?: number) => {
      const box = at[tile]!;
      const pose = POSES[taken % POSES.length]!;
      const size = Math.min(box.h * 0.66, box.w * (tile === 0 ? 0.46 : 0.62), spread.offsetHeight * 0.62);
      taken++;
      // Bottom right of the frame, a little out of it, like anyone who did not want to be in the picture.
      gsap.set(subject, { width: size, height: size, x: box.x + box.w - size * 0.98, y: box.y + box.h - size * 0.86, rotate: pose.rotate });
      if (!clock.reduced) {
        sound.sfx("shutter", { pan: ((box.x + box.w / 2) / spread.offsetWidth - 0.5) * 0.8, duck: 0.2 });
        beat(clock)
          .fromTo(subject, { scale: 1.16 }, { scale: 1, duration: 0.55, ease: "elastic.out(1, 0.45)" }, 0)
          .fromTo(flashes[tile]!, { opacity: 0.92 }, { opacity: 0, duration: 0.34, ease: "power2.out" }, 0)
          .fromTo(shots[tile]!.querySelector(".shot__face"), { scale: 1.07 }, { scale: 1, duration: 0.7, ease: "elastic.out(1, 0.4)" }, 0);
      }
      you.current?.mood(pose.mood);
      faces.current.forEach((face, i) => {
        face?.look({ x: spread.offsetLeft + box.x + box.w - size / 2, y: spread.offsetTop + box.y + box.h - size / 2 });
        face?.mood(i === tile ? "happy" : i === 0 && taken > 1 ? "angry" : "wide");
      });
      if (tally.current && count) tally.current.textContent = `${formatNumber(count)}x`;
    };
    // Main, somebody, main, somebody else. Unless you moved out: then once with the old one, and that was that.
    const tileOf = (n: number) => {
      if (alone) return 0;
      if (settled !== undefined) return n > 0 ? settled : settled === 0 ? 1 : 0;
      return n % 2 === 0 ? 0 : 1 + (((n - 1) / 2) % (lovers.length - 1));
    };
    const frames = alone ? 3 : clamp(hops, 1, 7);
    if (clock.reduced) snap(tileOf(1), hops);

    tl.fromTo(shots, { scale: 0, rotate: (i: number) => (i % 2 ? 9 : -6) }, { scale: 1, rotate: 0, duration: 0.8, ease: "elastic.out(1, 0.75)", stagger: 0.09 }, 0.05)
      .fromTo(".shot__face", { yPercent: 100 }, { yPercent: 0, duration: 0.7, ease: "back.out(1.5)", stagger: 0.09 }, 0.3)
      .set(subject, { autoAlpha: 1 }, 1.1);
    const pace = 0.48;
    for (let n = 0; n <= frames; n++) {
      if (alone && n === frames) break;
      // Never more than three flashes a second.
      if (!clock.reduced) tl.call(() => snap(tileOf(n), Math.round((n / frames) * hops)), [], 1.1 + (n > 0 ? 0.35 : 0) + n * pace);
    }
    const end = 1.5 + frames * pace;
    if (hops > 1) tl.fromTo(".snaps__tally", { scale: 3, autoAlpha: 0, rotate: 30 }, { scale: 1, autoAlpha: 1, rotate: -10, duration: 0.22, ease: "power3.in" }, 1.5);
    shots.forEach((_, i) => hear(tl, "pop", 0.1 + i * 0.09, { semi: i * 2 }));
    if (hops > 1) hear(tl, "stamp", 1.7, { gain: 0.6 });
    say(tl, ".snaps__line", end - 0.1);
    note(tl, ".snaps__note", end + 0.5);
    if (clock.reduced) return;
    // The photographer has not gone home.
    const stakeout = gsap.timeline({ repeat: -1, paused: true });
    let n = frames;
    stakeout.call(() => snap(tileOf(++n)), [], 1.92).to({}, { duration: 1.92 }, 0);
    tl.call(() => {
      clock.timelines.add(stakeout);
      stakeout.paused(clock.paused);
    }, [], end + 0.8);
    return () => {
      clock.timelines.delete(stakeout);
      stakeout.kill();
    };
  });

  return (
    <section ref={root} className="scene snaps">
      <div className="snaps__spread" style={{ "--main": `${main}%` } as CSSProperties}>
        {lovers.map((l, i) => {
          const sum = rest.reduce((a, b) => a + b, 0);
          const before = rest.slice(0, Math.max(0, i - 1)).reduce((a, b) => a + b, 0);
          return (
            <div
              key={l.name}
              className="shot"
              data-side={i > 0 ? "" : undefined}
              style={{ "--tone": l.color, "--from": `${(before / sum) * 100}%`, "--size": `${((rest[i - 1] ?? 0) / sum) * 100}%` } as CSSProperties}
            >
              <div className="shot__photo">
                <div className="shot__face">
                  <Actor
                    ref={(h) => {
                      faces.current[i] = h;
                    }}
                    member={heads[i]!}
                  />
                </div>
                <p className="shot__name">
                  {l.name} <b>{shareOf(lovers, i)}</b>
                </p>
                <i className="shot__flash" />
              </div>
            </div>
          );
        })}
        <div className="snaps__you">
          <Actor ref={you} member={lead} />
        </div>
        {hops > 1 ? (
          <b ref={tally} className="snaps__tally" aria-hidden="true">
            {formatNumber(hops)}x
          </b>
        ) : null}
      </div>
      <div className="snaps__copy">
        <h2 className="line snaps__line">
          <Words>{affair.line}</Words>
        </h2>
        <p className="note snaps__note">{affair.note}</p>
      </div>
    </section>
  );
}

export const affair1: Take = {
  color: () => "#ffe94a",
  ink: () => INK,
  hold: ({ data }) => 6.4 + clamp(data.affair!.hops, 0, 7) * 0.48,
  said: ({ data }) => `${data.affair!.line} ${data.affair!.note}`,
  View: Affair1,
};
