import { useLayoutEffect, useRef } from "react";

/**
 * Sets a paragraph as large as its box allows, for text of any length. The box is the element
 * itself and the text is its only child. Nothing marked `data-word` may be wider than the box.
 */
export function useFill<T extends HTMLElement>(most: (width: number) => number) {
  const box = useRef<T>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const inner = el.firstElementChild as HTMLElement;
    const words = Array.from(el.querySelectorAll<HTMLElement>("[data-word]"));
    const fit = () => {
      const [w, h] = [el.clientWidth, el.clientHeight];
      if (!w || !h) return;
      let [lo, hi] = [11, most(w)];
      for (let i = 0; i < 10; i++) {
        const mid = (lo + hi) / 2;
        el.style.fontSize = `${mid}px`;
        // Offsets ignore transforms, so this holds while the words are being thrown around.
        if (inner.offsetHeight <= h && words.every((word) => word.offsetWidth <= w)) lo = mid;
        else hi = mid;
      }
      el.style.fontSize = `${lo}px`;
      // What follows may close up on a short text.
      el.style.setProperty("--used", `${inner.offsetHeight}px`);
    };
    fit();
    let live = true;
    void document.fonts.ready.then(() => live && fit());
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => {
      live = false;
      watch.disconnect();
    };
    // The text of a scene never changes while it is up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return box;
}
