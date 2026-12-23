"use client";

import gsap from "gsap";
import { useLayoutEffect, useRef, useState } from "react";
import { sound } from "@/lib/sound";

const METHODS = {
  terminal: {
    copy: "npx agentrecap-cli",
    swap: "or ask your agent",
    done: "Copied. Paste it in your terminal.",
  },
  agent: {
    copy: "Run npx -y agentrecap-cli and show me my recap.",
    swap: "or run it yourself",
    done: "Copied. Paste it to your agent.",
  },
} as const;

type Method = keyof typeof METHODS;

/** One instruction at a time. The other is a tap away. */
export function Command({ onCopy, light }: { onCopy?: () => void; light?: boolean }) {
  const [method, setMethod] = useState<Method>("terminal");
  const [copied, setCopied] = useState(false);
  const pill = useRef<HTMLButtonElement>(null);
  const before = useRef<{ w: number; h: number } | null>(null);
  const timer = useRef(0);
  const m = METHODS[method];

  function swap() {
    const el = pill.current;
    if (el) before.current = { w: el.offsetWidth, h: el.offsetHeight };
    window.clearTimeout(timer.current);
    setCopied(false);
    sound.sfx("flip");
    setMethod(method === "terminal" ? "agent" : "terminal");
  }

  // The pill stretches to its new sentence and the words roll through it.
  useLayoutEffect(() => {
    const el = pill.current;
    const from = before.current;
    before.current = null;
    if (!el || !from || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = gsap.context(() => {
      const to = { w: el.offsetWidth, h: el.offsetHeight };
      gsap.fromTo(el, { width: from.w, height: from.h }, { width: to.w, height: to.h, duration: 0.9, ease: "elastic.out(1, 0.62)", clearProps: "width,height" });
      gsap.fromTo(el, { scaleY: 0.72, scaleX: 1.04 }, { scaleY: 1, scaleX: 1, duration: 0.8, ease: "elastic.out(1, 0.45)" });
      gsap.fromTo(
        el.querySelectorAll(".cmd__word"),
        { yPercent: 120, rotate: 8 },
        { yPercent: 0, rotate: 0, duration: 0.5, ease: "back.out(1.7)", stagger: 0.035 },
      );
    });
    return () => ctx.revert();
  }, [method]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(m.copy);
    } catch {
      // No clipboard access: select the text so the visitor can copy it by hand.
      const text = pill.current?.querySelector(".cmd__text");
      if (text) window.getSelection()?.selectAllChildren(text);
      return;
    }
    setCopied(true);
    onCopy?.();
    // Under a finale this is also what brings the beat back.
    sound.sfx("cork", { duck: 0.3 });
    sound.sfx("tada", { in: 0.25 });
    sound.lift();
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 3200);
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.fromTo(pill.current, { scaleX: 1.07, scaleY: 0.86 }, { scaleX: 1, scaleY: 1, duration: 0.9, ease: "elastic.out(1, 0.38)" });
    }
  }

  return (
    <div className="ask" data-light={light ? "" : undefined}>
      <button ref={pill} type="button" className="cmd" onClick={copy} aria-label={`Copy: ${m.copy}`} data-copied={copied ? "" : undefined}>
        <span className="cmd__text">
          {m.copy.split(" ").map((word, i) => (
            <span key={`${method}${i}`} className="cmd__clip">
              <span className="cmd__word">{word}</span>{" "}
            </span>
          ))}
        </span>
        <span className="cmd__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            <g className="cmd__sheets">
              <rect x="9" y="9" width="11" height="11" rx="3" />
              <path d="M5.5 15A2.5 2.5 0 0 1 4 12.7V6.5A2.5 2.5 0 0 1 6.5 4h6.2A2.5 2.5 0 0 1 15 5.5" />
            </g>
            <path className="cmd__tick" d="M5 12.8l4.6 4.7L19.4 7" pathLength={1} />
          </svg>
        </span>
      </button>
      <button type="button" className="swap" onClick={swap} data-hidden={copied ? "" : undefined}>
        {m.swap}
      </button>
      <span className="swap swap--done" role="status" data-hidden={copied ? undefined : ""}>
        {copied ? m.done : ""}
      </span>
    </div>
  );
}
