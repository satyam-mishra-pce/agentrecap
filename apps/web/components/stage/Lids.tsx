"use client";

import { forwardRef, useImperativeHandle, useRef } from "react";

export interface LidsHandle {
  shut: (color: string, ms?: number) => Promise<void>;
  open: (ms?: number) => Promise<void>;
  /** Drop the lids without a move. Used when what is behind them is already that colour. */
  clear: () => void;
}

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Every cut in the app is a blink: two curved lids that meet in the colour of what comes next. */
export const Lids = forwardRef<LidsHandle>(function Lids(_props, ref) {
  const root = useRef<HTMLDivElement>(null);

  useImperativeHandle(ref, () => {
    const play = async (closing: boolean, ms: number) => {
      const el = root.current;
      if (!el) return;
      el.style.visibility = "visible";
      if (reduced()) {
        for (const lid of el.children) (lid as HTMLElement).style.transform = "none";
        await el.animate({ opacity: closing ? [0, 1] : [1, 0] }, { duration: 180, fill: "forwards" }).finished.catch(() => {});
      } else {
        const easing = closing ? "cubic-bezier(0.55, 0, 0.18, 1)" : "cubic-bezier(0.5, 0, 0.1, 1)";
        await Promise.all(
          Array.from(el.children).map((lid, i) => {
            const away = i === 0 ? "translateY(-101%)" : "translateY(101%)";
            return (lid as HTMLElement)
              .animate({ transform: closing ? [away, "translateY(0)"] : ["translateY(0)", away] }, { duration: ms, easing, fill: "forwards" })
              .finished.catch(() => {});
          }),
        );
      }
      if (!closing) el.style.visibility = "hidden";
    };
    return {
      shut: (color, ms = 380) => {
        root.current?.style.setProperty("--lid", color);
        return play(true, ms);
      },
      open: (ms = 520) => play(false, ms),
      clear: () => {
        const el = root.current;
        if (!el) return;
        el.style.visibility = "hidden";
        for (const node of [el, ...Array.from(el.children)]) for (const a of node.getAnimations()) a.cancel();
      },
    };
  }, []);

  return (
    <div ref={root} className="lids" aria-hidden="true">
      <div className="lid lid--top" />
      <div className="lid lid--bottom" />
    </div>
  );
});
