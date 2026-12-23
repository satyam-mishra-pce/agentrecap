"use client";

import { formatNumber } from "@agentrecap/shared";
import { useMemo, useRef, type CSSProperties } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { groundFor } from "@/lib/cast";
import { INK, Words, clamp, hear, loop, note, say, usePointer, useScene, type SceneProps } from "../kit";
import type { Take, Takes } from "../variants";
import { voice1 } from "./Voice1";
import { voice2 } from "./Voice2";

const WARM = ["#ffd21f", "#ffb51c", "#ff9a1a", "#ff7f1a"];
const COOL = ["#8fe3ff", "#6bd0ff", "#4abaff", "#2ba2ff"];

/** Rows run hot unless the lead would melt into them. */
export function voiceTones(lead: SceneProps["lead"]): string[] {
  return groundFor(lead, [WARM[1]!, COOL[1]!]) === WARM[1] ? WARM : COOL;
}

/** The things you kept saying, as loud as you kept saying them. */
export function Voice({ data, lead }: SceneProps) {
  const voice = data.voice!;
  const actor = useRef<ActorHandle>(null);
  const pointer = usePointer();
  const tones = voiceTones(lead);
  const { weights, copies } = useMemo(() => {
    const w = voice.rows.map((r) => Math.pow(r.count, 0.55));
    const sum = w.reduce((a, b) => a + b, 0);
    return {
      weights: w,
      // Enough to cross the screen with one to spare. These are very large letters.
      copies: voice.rows.map((r, i) => Math.ceil(window.innerWidth / ((r.text.length * 0.46 + 0.7) * ((window.innerHeight * 0.88 * w[i]!) / sum))) + 2),
    };
  }, [voice]);

  const root = useScene((tl, el, clock) => {
    const tracks = Array.from(el.querySelectorAll<HTMLElement>(".row__track"), (node, i) => ({
      node,
      unit: (node.firstElementChild as HTMLElement).offsetWidth,
      at: i * 140,
      pace: (i % 2 ? -1 : 1) * (150 - i * 18),
    }));
    let gust = 0;
    const run = (dt: number) => {
      const p = pointer.current;
      const blow = p && performance.now() - p.at < 80 ? clamp(-p.vx * 0.5, -1500, 1500) : 0;
      gust += (blow - gust) * (1 - Math.exp(-dt * 5));
      for (const t of tracks) {
        t.at += (t.pace + gust) * dt;
        t.node.style.transform = `translateX(${-(((t.at % t.unit) + t.unit) % t.unit)}px)`;
      }
    };
    run(0);
    const stop = clock.reduced ? () => {} : loop(clock, run);

    tl.fromTo(".row", { xPercent: (i: number) => (i % 2 ? 101 : -101) }, { xPercent: 0, duration: 0.75, ease: "expo.out", stagger: 0.13 }, 0.05)
      .fromTo(".row__pull", { scaleX: 1.9, transformOrigin: "50% 50%" }, { scaleX: 1, duration: 1, ease: "elastic.out(1, 0.55)", stagger: 0.13 }, 0.2)
      .fromTo(".plate", { yPercent: 160, rotate: 7 }, { yPercent: 0, rotate: 0, duration: 0.95, ease: "elastic.out(1, 0.6)" }, 1.7)
      .fromTo(".plate__peek", { yPercent: 100 }, { yPercent: 0, duration: 0.8, ease: "elastic.out(1, 0.5)" }, 2.1)
      .call(() => actor.current?.mood("sly"), [], 2.5)
      .call(() => actor.current?.mood("rest"), [], 4.6);
    voice.rows.forEach((_, i) => {
      hear(tl, "swish", 0.05 + i * 0.13, { pan: i % 2 ? 0.7 : -0.7, semi: i * 2 });
      hear(tl, "thud", 0.24 + i * 0.13, { gain: 0.5, semi: i * 2 });
    });
    hear(tl, "boing", 1.8);
    hear(tl, "pop", 2.16);
    say(tl, ".voice__line", 1.95);
    note(tl, ".voice__note", 3.1);
    return stop;
  });

  return (
    <section ref={root} className="scene voice" style={{ background: tones[0] }}>
      <div className="voice__rows" aria-hidden="true">
        {voice.rows.map((r, i) => (
          <div key={r.text} className="row" style={{ flexGrow: weights[i], background: tones[i] } as CSSProperties}>
            <div className="row__pull">
              <div className="row__track">
                {Array.from({ length: copies[i]! }, (_, k) => (
                  <span key={k}>
                    {r.text}
                    <sup>{formatNumber(r.count)}</sup>
                  </span>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="plate" style={{ "--halo": tones[1] } as CSSProperties}>
        <div className="plate__perch" aria-hidden="true">
          <div className="plate__peek">
            <Actor ref={actor} member={lead} />
          </div>
        </div>
        <div className="plate__card">
          <h2 className="line voice__line">
            <Words>{voice.line}</Words>
          </h2>
          <p className="note voice__note">{voice.note}</p>
        </div>
      </div>
    </section>
  );
}

const voice0: Take = {
  color: ({ lead }) => voiceTones(lead)[0]!,
  ink: () => INK,
  hold: () => 7,
  said: ({ data }) => `${data.voice!.line} ${data.voice!.note}`,
  View: Voice,
};

export const voiceTakes: Takes = [voice0, voice1, voice2];
