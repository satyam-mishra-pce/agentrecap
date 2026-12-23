"use client";

import gsap from "gsap";
import { useRef, type CSSProperties } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { groundFor } from "@/lib/cast";
import { quoteCaption } from "@/lib/show-late";
import { INK, hear, loop, note, usePointer, useScene, type SceneProps } from "../kit";
import type { Take } from "../variants";
import type { ExhibitExtra } from "./Exhibit";
import { useFill } from "./fill";
import { scatter } from "./scatter";

/** Paper and ink of the magazines that got cut up. */
const PAGES: Array<[string, string]> = [
  ["#ff3b30", "#ffffff"],
  [INK, "#ffffff"],
  ["#ffd21f", INK],
  ["#3350ff", "#ffffff"],
  ["#ff9ad2", INK],
  ["#e8e2d6", INK],
  ["#0c8a72", "#ffffff"],
];
const WIDTHS = [60, 84, 104, 128, 150];

function scrap(i: number): CSSProperties {
  const at = (salt: number, n: number) => Math.floor(((scatter(i, salt) + 1) / 2) * n * 0.9999);
  // Never the same page twice running.
  const [paper, ink] = PAGES[(i * 3 + at(1, 2)) % PAGES.length]!;
  const cut = (salt: number) => `${(scatter(i, salt) * 3 + 3).toFixed(1)}%`;
  return {
    background: paper,
    color: ink,
    fontStretch: `${WIDTHS[at(2, WIDTHS.length)]}%`,
    fontSize: `${(1 + scatter(i, 3) * 0.13).toFixed(2)}em`,
    fontFamily: at(4, 6) === 0 ? "var(--font-martian), monospace" : undefined,
    rotate: `${(scatter(i, 5) * 6).toFixed(1)}deg`,
    clipPath: `polygon(${cut(6)} 0, 100% ${cut(7)}, calc(100% - ${cut(8)}) 100%, 0 calc(100% - ${cut(9)}))`,
  };
}

/** Your own words, cut out of magazines and slid under the door. */
function Ransom({ data, quote, lead, choice }: SceneProps & ExhibitExtra) {
  const actor = useRef<ActorHandle>(null);
  const caption = quoteCaption(quote, data.mix.exhibit);
  const pointer = usePointer();
  const shred = useRef<() => void>(() => {});
  const words = quote.text.split(" ");

  // Longer notes use smaller letters, never a bigger sheet.
  const text = useFill<HTMLHeadingElement>((width) => Math.min(150, width * 0.2));

  const root = useScene((tl, el, clock) => {
    const sheet = el.querySelector<HTMLElement>(".exhibit2__sheet")!;
    const scraps = Array.from(el.querySelectorAll<HTMLElement>(".exhibit2__scrap"));
    const w = el.clientWidth;
    const h = el.clientHeight;
    const pace = Math.min(0.06, 2.3 / scraps.length);
    const end = 0.75 + scraps.length * pace;
    const curl = scraps.map(() => 0);
    let boxes: DOMRect[] | null = null;
    let sway = 0;
    let gone = false;

    const frame = (dt: number, time: number) => {
      if (gone) return;
      const p = pointer.current;
      const lean = p ? gsap.utils.clamp(-1, 1, (p.x / w - 0.5) * 2) : 0;
      sway += (lean * 1.6 + Math.sin(time * 1.1) * 0.7 - sway) * (1 - Math.exp(-dt * 4));
      sheet.style.transform = `rotate(${-1.8 + sway}deg) translateY(${Math.sin(time * 1.5) * 4}px)`;
      if (!boxes) return;
      const near = p && performance.now() - p.at < 1500 ? p : null;
      scraps.forEach((s, i) => {
        const b = boxes![i]!;
        const d = near ? Math.hypot(near.x - b.x - b.width / 2, near.y - b.y - b.height / 2) : 9999;
        // Badly glued: they lift under a hand, and now and then in a draught.
        const want = Math.exp(-(d * d) / (2 * (b.height * 1.2) ** 2)) + Math.max(0, Math.sin(time * 1.3 + scatter(i, 11) * 9) - 0.93) * 7;
        if (want < 0.002 && curl[i]! < 0.002) return;
        curl[i] = curl[i]! + (want - curl[i]!) * (1 - Math.exp(-dt * 11));
        s.style.transform = `translateY(${-curl[i]! * b.height * 0.16}px) rotate(${curl[i]! * scatter(i, 12) * 16}deg) scale(${1 + curl[i]! * 0.13})`;
      });
    };
    const stop = clock.reduced ? () => {} : loop(clock, frame);

    shred.current = () => {
      if (clock.reduced || gone) return;
      gone = true;
      const strips = 14;
      const parts = Array.from({ length: strips }, (_, i) => {
        const part = sheet.cloneNode(true) as HTMLElement;
        part.setAttribute("aria-hidden", "true");
        part.querySelectorAll("button").forEach((b) => b.setAttribute("tabindex", "-1"));
        part.style.clipPath = `inset(-20% ${100 - ((i + 1) / strips) * 100}% -20% ${(i / strips) * 100}%)`;
        sheet.after(part);
        return part;
      });
      sheet.style.visibility = "hidden";
      gsap.to(parts, { y: h * 1.1, rotate: (i) => scatter(i, 3) * 13, duration: 0.55, ease: "power2.in", stagger: { each: 0.012, from: "random" } });
      actor.current?.mood("happy");
    };

    tl.fromTo(".exhibit2__slide", { y: h * 1.1, rotate: 9 }, { y: 0, rotate: 0, duration: 0.75, ease: "power3.out" }, 0)
      .fromTo(".exhibit2__cue", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.05 }, 0.55)
      .fromTo(
        scraps,
        { autoAlpha: 0, x: (i: number) => scatter(i, 21) * w * 0.5, y: (i: number) => -h * (0.35 + Math.abs(scatter(i, 22)) * 0.4), rotate: (i: number) => scatter(i, 23) * 220, scale: 2.3 },
        { autoAlpha: 1, x: 0, y: 0, rotate: 0, scale: 1, duration: 0.42, ease: "power3.in", stagger: pace },
        0.6,
      )
      .fromTo(".exhibit2__lead", { yPercent: 105 }, { yPercent: 0, duration: 0.8, ease: "elastic.out(1, 0.7)" }, end + 0.15)
      .call(() => actor.current?.mood(quote.category === "polite" ? "happy" : "sly"), [], end + 0.4)
      .call(() => {
        boxes = scraps.map((s) => s.getBoundingClientRect());
      }, [], end + 0.6);
    hear(tl, "slide", 0.05);
    hear(tl, "thud", 0.55, { gain: 0.6 });
    scraps.forEach((_, i) => hear(tl, "paper", 1.02 + i * pace, { semi: scatter(i, 31) * 5, pan: scatter(i, 21) * 0.6, gain: 0.7 }));
    hear(tl, "boing", end + 0.2);
    note(tl, ".exhibit2__said", end + 0.45);
    note(tl, ".exhibit2__ruling", end + 0.8);
    return stop;
  });

  let n = 0;
  return (
    <section ref={root} className="scene exhibit2" data-choice={choice ? "" : undefined}>
      <div className="exhibit2__lead">
        <Actor ref={actor} member={lead} />
      </div>
      <div className="exhibit2__slide">
        <div className="exhibit2__sheet">
          <p className="exhibit2__cue">{caption.cue}</p>
          <h2 ref={text} className="exhibit2__quote" aria-label={quote.text}>
            <span aria-hidden="true">
              {words.map((word, i) => (
                <span key={i} className="exhibit2__word" data-word="" data-long={word.length > 11 ? "" : undefined}>
                  {Array.from(word).map((letter, j) => (
                    <span key={j} className="exhibit2__scrap">
                      <span style={scrap(n++)}>{letter}</span>
                    </span>
                  ))}
                </span>
              ))}
            </span>
          </h2>
          <p className="note exhibit2__said">{caption.said}</p>
          {choice ? null : <p className="note exhibit2__ruling">{caption.ruling}</p>}
        </div>
      </div>
      {choice ? (
        <div className="exhibit2__ruling exhibit2__choice choice" data-solid="">
          <button
            type="button"
            className="key key--quiet"
            aria-pressed={!choice.kept}
            onClick={() => {
              shred.current();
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
      ) : null}
    </section>
  );
}

export const exhibit2: Take<ExhibitExtra> = {
  color: ({ lead }) => groundFor(lead, ["#39c6a0", "#ff9a4d"]),
  ink: () => INK,
  hold: ({ choice }) => (choice ? 15 : 8.6),
  said: ({ data, quote, choice }) => {
    if (choice) return null;
    const caption = quoteCaption(quote, data.mix.exhibit);
    return `${caption.cue} "${quote.text}" ${caption.said} ${caption.ruling}`;
  },
  View: Ransom,
};
