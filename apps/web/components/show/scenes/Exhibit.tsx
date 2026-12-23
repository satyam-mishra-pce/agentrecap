"use client";

import type { HighlightQuote } from "@agentrecap/shared";
import { useRef } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { quoteCaption } from "@/lib/show-late";
import { groundFor } from "@/lib/cast";
import { INK, hear, note, useScene, type SceneProps } from "../kit";
import type { Take, Takes } from "../variants";
import { bill1 } from "./Bill1";
import { bill2 } from "./Bill2";
import { exhibit1 } from "./Exhibit1";
import { exhibit2 } from "./Exhibit2";

export interface ExhibitExtra {
  quote: HighlightQuote;
  /** Present while the owner is still deciding whether anyone else gets to see it. */
  choice?: { kept: boolean; decide: (keep: boolean) => void };
}

/** The worst thing you said, read back to you. Before publishing, you decide whether anyone else sees it. */
export function Exhibit({ data, quote, lead, choice }: SceneProps & ExhibitExtra) {
  const actor = useRef<ActorHandle>(null);
  const caption = quoteCaption(quote, data.mix.exhibit);
  const words = `“${quote.text}”`.split(" ");
  const pace = Math.min(0.12, 2.2 / words.length);

  const root = useScene((tl) => {
    tl.fromTo(".exhibit__lead", { yPercent: 100 }, { yPercent: 0, duration: 0.7, ease: "back.out(1.6)" }, 0.1)
      .call(() => actor.current?.mood("wide"), [], 0.5)
      .fromTo(
        ".exhibit__quote .word",
        { autoAlpha: 0, scale: 2.1, rotate: (i: number) => (i % 2 ? 6 : -6) },
        { autoAlpha: 1, scale: 1, rotate: 0, duration: 0.24, ease: "power3.in", stagger: pace },
        0.6,
      )
      .to(".exhibit__lead", { keyframes: { scaleY: [1, 0.94, 1.02, 1] }, transformOrigin: "50% 100%", duration: pace * 2, repeat: Math.max(1, Math.floor(words.length / 2)), ease: "none" }, 0.8)
      .call(() => actor.current?.mood("shut"), [], 0.9 + words.length * pace)
      .call(() => actor.current?.mood("sad"), [], 2 + words.length * pace);
    hear(tl, "boing", 0.15, { gain: 0.6 });
    words.forEach((_, i) => hear(tl, i === words.length - 1 ? "stamp" : "typing", 0.84 + i * pace, { gain: i === words.length - 1 ? 0.6 : 1, semi: (i * 5) % 4 }));
    note(tl, ".exhibit__said", 1 + words.length * pace);
    note(tl, ".exhibit__ruling", 1.5 + words.length * pace);
  });

  return (
    <section ref={root} className="scene exhibit">
      <div className="exhibit__copy">
        <h2 className="exhibit__quote" data-long={quote.text.length > 90 ? "" : undefined}>
          {words.map((word, i) => (
            <span key={i}>
              <span className="word">{word}</span>{" "}
            </span>
          ))}
        </h2>
        <p className="note exhibit__said">{caption.said}</p>
        {choice ? (
          <div className="exhibit__ruling choice" data-solid="">
            <button type="button" className="key key--quiet" aria-pressed={!choice.kept} onClick={() => choice.decide(false)}>
              {caption.burn}
            </button>
            <button type="button" className="key" aria-pressed={choice.kept} onClick={() => choice.decide(true)}>
              {caption.keep}
            </button>
            <p>{caption.hint}</p>
          </div>
        ) : (
          <p className="note exhibit__ruling">{caption.ruling}</p>
        )}
      </div>
      <div className="exhibit__lead">
        <Actor ref={actor} member={lead} />
      </div>
    </section>
  );
}

/** For everyone who said nothing worth framing: the bill. */
export function Bill({ data, lead }: SceneProps) {
  const receipt = data.receipt!;
  const actor = useRef<ActorHandle>(null);

  const root = useScene((tl, el) => {
    const paper = el.querySelector<HTMLElement>(".bill")!;
    const lines = receipt.items.length + 3;
    tl.fromTo(".bill__lead", { yPercent: 100 }, { yPercent: 0, duration: 0.7, ease: "back.out(1.6)" }, 0.05)
      .call(() => {
        const r = paper.getBoundingClientRect();
        actor.current?.look({ x: r.left + r.width / 2, y: el.clientHeight * 0.4 });
      }, [], 0.2);
    // Fed out a line at a time, like the machine it is pretending to be.
    for (let i = 0; i <= lines; i++) {
      tl.fromTo(paper, { yPercent: -101 + (i / (lines + 1)) * 101 }, { yPercent: -101 + ((i + 1) / (lines + 1)) * 101, duration: 0.15, ease: "power2.inOut", immediateRender: i === 0 }, 0.35 + i * 0.36);
    }
    const end = 0.35 + (lines + 1) * 0.36;
    tl.fromTo(paper, { rotate: 0 }, { keyframes: { rotate: [0, 2.6, -1.8, 1.1, -0.5, 0] }, duration: 1.7, ease: "sine.inOut", transformOrigin: "50% -20%" }, end)
      .call(() => {
        actor.current?.look(null);
        actor.current?.mood("sad");
      }, [], end);
    for (let i = 0; i <= lines; i++) hear(tl, "print", 0.36 + i * 0.36);
    hear(tl, "kaching", end + 0.02, { duck: 0.3 });
    note(tl, ".bill__note", end + 0.1);
  });

  return (
    <section ref={root} className="scene bill-scene">
      <div className="bill">
        <h2 className="hush">{receipt.heading}</h2>
        <ul>
          {receipt.items.map((item) => (
            <li key={item.name}>
              <span>{item.name}</span>
              <span>{item.qty}</span>
              <span>{item.price}</span>
            </li>
          ))}
        </ul>
        <p className="bill__total">
          <span>{receipt.label}</span>
          <span>{receipt.total}</span>
        </p>
        <p className="bill__note">{receipt.note}</p>
      </div>
      <div className="bill__lead">
        <Actor ref={actor} member={lead} />
      </div>
    </section>
  );
}

const exhibit0: Take<ExhibitExtra> = {
  color: ({ lead }) => groundFor(lead, ["#ff3b30", "#3350ff"]),
  ink: () => "#ffffff",
  hold: ({ choice }) => (choice ? 14 : 7.4),
  said: ({ data, quote, choice }) => {
    if (choice) return null;
    const caption = quoteCaption(quote, data.mix.exhibit);
    return `"${quote.text}" ${caption.said}. ${caption.ruling}`;
  },
  View: Exhibit,
};

export const exhibitTakes: Takes<ExhibitExtra> = [exhibit0, exhibit1, exhibit2];

const bill0: Take = {
  color: ({ lead }) => groundFor(lead, ["#8ce0c0", "#ffb4da"]),
  ink: () => INK,
  hold: () => 7.4,
  said: ({ data }) => {
    const { items, total, note: remark } = data.receipt!;
    return `${items.map((i) => `${i.name}, ${i.qty}, ${i.price}`).join(". ")}. Total ${total}. ${remark}`;
  },
  View: Bill,
};

export const billTakes: Takes = [bill0, bill1, bill2];
