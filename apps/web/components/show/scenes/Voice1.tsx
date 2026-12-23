"use client";

import { formatNumber } from "@agentrecap/shared";
import { useId, useMemo, useRef, type CSSProperties } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { groundFor } from "@/lib/cast";
import { BEAT, sound } from "@/lib/sound";
import { INK, Words, clamp, hear, loop, note, say, usePointer, useScene, when, type SceneProps } from "../kit";
import type { Take } from "../variants";

const TINTS = ["#ffffff", "#ffd21f", "#8fe3ff", "#c9f27b"];
/** Edge of the record and edge of its label, in SVG units. */
const RIM = 486;
const LABEL = 172;
const GAP = 12;

/** You are a broken record. Every groove is something you keep saying. */
function Voice1({ data, lead }: SceneProps) {
  const voice = data.voice!;
  const actor = useRef<ActorHandle>(null);
  const pointer = usePointer();
  const id = useId().replace(/:/g, "");
  const label = groundFor(lead, ["#ff7a2f", "#8fe3ff"]);

  const grooves = useMemo(() => {
    const weights = voice.rows.map((r) => Math.pow(r.count, 0.42));
    const sum = weights.reduce((a, b) => a + b, 0);
    const room = RIM - LABEL - 22 - GAP * (voice.rows.length - 1);
    let edge = RIM - 12;
    return voice.rows.map((row, i) => {
      const thick = clamp((weights[i]! / sum) * room, room * 0.13, 118);
      const r = edge - thick * 0.86;
      edge -= thick + GAP;
      const size = thick / 0.8;
      const around = 2 * Math.PI * r;
      // About how wide the phrase and its count run. The path takes up the slack.
      const unit = size * (row.text.length * 0.6 + formatNumber(row.count).length * 0.24 + 0.75);
      return { ...row, r, size, around, copies: Math.max(1, Math.round(around / unit)), tint: TINTS[i % TINTS.length]! };
    });
  }, [voice]);

  const root = useScene((tl, el, clock) => {
    const disc = el.querySelector<HTMLElement>(".vinyl__disc")!;
    const arm = el.querySelector<HTMLElement>(".vinyl__arm")!;
    const face = el.querySelector<HTMLElement>(".vinyl__lead")!;
    const box = disc.offsetWidth;
    const mid = { x: disc.offsetLeft + box / 2, y: disc.offsetTop + box / 2 };
    const play = { speed: 0, arm: 34, stuck: 0 };
    // One phrase further round the outside is exactly one phrase back in time.
    const phrase = 360 / grooves[0]!.copies;
    // It turns at whatever speed makes that phrase a whole number of beats, because the music gets stuck with it.
    const beats = [2, 4, 6].find((n) => phrase / (n * BEAT) < 95) ?? 8;
    let angle = -20;
    let spin = 0;
    let jolt = 0;
    let joltV = 0;
    let since = 0;
    const frame = (dt: number, time: number) => {
      const p = pointer.current;
      let scratch = 0;
      let held = false;
      if (p && performance.now() - p.at < 110) {
        const dx = p.x - mid.x;
        const dy = p.y - mid.y;
        const d = Math.hypot(dx, dy);
        if (d < box / 2 && d > 30) {
          held = true;
          scratch = clamp((((dx * p.vy - dy * p.vx) / (d * d)) * 180) / Math.PI, -900, 900);
        }
      }
      spin += ((held ? scratch : play.speed) - spin) * (1 - Math.exp(-dt * (held ? 22 : 6)));
      angle += spin * dt;
      since += dt;
      // The needle jumps back to where the phrase began. Again.
      if (play.stuck && !held && since > phrase / Math.max(8, play.speed)) {
        since = 0;
        angle -= phrase;
        joltV = 95;
        actor.current?.blink();
        sound.sfx("needle", { gain: 0.55 });
      }
      joltV += (-jolt * 420 - joltV * 13) * dt;
      jolt += joltV * dt;
      disc.style.transform = `rotate(${angle}deg)`;
      arm.style.transform = `rotate(${play.arm - jolt * 0.5 + Math.sin(time * 2.3) * 0.25}deg)`;
      face.style.transform = `translate(-50%, -50%) rotate(${Math.sin(time * 1.6) * 5 + jolt * 1.6}deg)`;
    };
    frame(0.001, 0);
    const stop = clock.reduced ? () => {} : loop(clock, frame);

    tl.fromTo(".vinyl__slide", { x: el.clientWidth * 0.9, rotate: 160 }, { x: 0, rotate: 0, duration: 1.1, ease: "power4.out" }, 0)
      .fromTo(".vinyl__pop", { scale: 0 }, { scale: 1, duration: 0.8, ease: "elastic.out(1, 0.5)" }, 0.75)
      .to(play, { arm: 0, duration: 0.7, ease: "back.out(1.3)" }, 0.95)
      .to(play, { speed: phrase / (beats * BEAT), duration: 0.9, ease: "power2.out" }, 1.45)
      .call(() => actor.current?.mood("happy"), [], 1.5)
      .call(() => {
        since = 1e3;
        play.stuck = 1;
        actor.current?.mood("wide");
      }, [], 3.4)
      .call(() => actor.current?.mood("sad"), [], 5);
    // There is no music until the needle is down.
    when(tl, 0.01, () => sound.muffle(180, 0.04));
    hear(tl, "slide", 0.05);
    hear(tl, "pop", 0.8);
    hear(tl, "needle", 1.44);
    when(tl, 1.5, () => sound.muffle(null, 0.5));
    hear(tl, "scratch", 3.36);
    when(tl, 3.4, () => sound.stick(beats));
    note(tl, ".vinyl__cue", 1.3);
    say(tl, ".vinyl__line", 1.7);
    note(tl, ".vinyl__note", 3.5);
    if (clock.reduced) {
      play.arm = 0;
      frame(0.001, 0);
    }
    return stop;
  });

  return (
    <section ref={root} className="scene vinyl" style={{ "--label": label } as CSSProperties}>
      <div className="vinyl__slide" aria-hidden="true">
        <div className="vinyl__disc">
          <svg viewBox="-500 -500 1000 1000">
            <circle r="500" fill={INK} />
            {Array.from({ length: 9 }, (_, i) => (
              <circle key={i} r={LABEL + 22 + i * 36} fill="none" stroke="#fff" strokeOpacity="0.07" strokeWidth="2" />
            ))}
            {grooves.map((g, i) => (
              <g key={g.text}>
                <path id={`${id}${i}`} fill="none" d={`M0 ${-g.r}A${g.r} ${g.r} 0 1 1 -0.01 ${-g.r}`} />
                <text fontSize={g.size} fill={g.tint} textLength={g.around - 2} lengthAdjust="spacingAndGlyphs">
                  <textPath href={`#${id}${i}`} textLength={g.around - 2} lengthAdjust="spacingAndGlyphs">
                    {Array.from({ length: g.copies }, (_, k) => (
                      <tspan key={k}>
                        {g.text}
                        <tspan fontSize={g.size * 0.36} dy={-g.size * 0.34}>
                          {` ${formatNumber(g.count)}`}
                        </tspan>
                        <tspan dy={g.size * 0.34}>{"\u00a0"}</tspan>
                      </tspan>
                    ))}
                  </textPath>
                </text>
              </g>
            ))}
            <circle r={LABEL} fill={label} />
            <path d="M-132 0A132 132 0 0 1 -40 -126M132 0A132 132 0 0 1 40 126" fill="none" stroke={INK} strokeWidth="10" strokeLinecap="round" opacity="0.3" />
          </svg>
        </div>
        <div className="vinyl__lead">
          <div className="vinyl__pop">
            <Actor ref={actor} member={lead} />
          </div>
        </div>
      </div>
      <div className="vinyl__arm" aria-hidden="true">
        <svg viewBox="0 0 200 700">
          <path d="M150 60V430L74 610" fill="none" stroke="#fff" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="40" y="590" width="52" height="92" rx="12" fill="#fff" transform="rotate(23 66 636)" />
          <circle cx="150" cy="60" r="50" fill="#fff" />
          <circle cx="150" cy="60" r="20" fill={INK} />
        </svg>
      </div>
      <div className="scene__copy vinyl__copy">
        <p className="line line--small vinyl__cue">{voice.cue}</p>
        <h2 className="line vinyl__line">
          <Words>{voice.line}</Words>
        </h2>
        <p className="note vinyl__note">{voice.note}</p>
      </div>
    </section>
  );
}

export const voice1: Take = {
  color: ({ lead }) => groundFor(lead, ["#ff6fb0", "#3ccfb4"]),
  ink: () => INK,
  hold: () => 7.8,
  said: ({ data }) => `${data.voice!.cue} ${data.voice!.line} ${data.voice!.note}`,
  View: Voice1,
};
