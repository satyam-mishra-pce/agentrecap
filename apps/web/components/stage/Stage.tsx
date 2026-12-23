"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { Actor } from "@/components/Actor";
import type { Opening } from "@/components/wall/engine";
import { sound } from "@/lib/sound";
import { Lids, type LidsHandle } from "./Lids";

interface StageApi {
  /** Blink to another page. */
  blink: (href: string, color: string) => void;
  /** Let a poster swallow the screen and become the page behind it. */
  open: (href: string, opening: Opening) => void;
  prefetch: (href: string) => void;
  /** The poster this page was reached through, if any. Lifts it once the page is ready. */
  land: () => Opening | null;
}

const StageContext = createContext<StageApi | null>(null);

export function useStage(): StageApi {
  const api = useContext(StageContext);
  if (!api) throw new Error("useStage outside Stage");
  return api;
}

export function Stage({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const lids = useRef<LidsHandle>(null);
  const shut = useRef(false);
  const busy = useRef(false);
  const [poster, setPoster] = useState<Opening | null>(null);
  const posterRef = useRef<Opening | null>(null);

  // The route changed behind closed lids: open them on whatever is there now.
  useEffect(() => {
    busy.current = false;
    if (!shut.current) return;
    shut.current = false;
    const id = requestAnimationFrame(() => void lids.current?.open());
    return () => cancelAnimationFrame(id);
  }, [pathname]);

  const blink = useCallback(
    (href: string, color: string) => {
      if (busy.current) return;
      busy.current = true;
      sound.sfx("whoosh", { gain: 0.5 });
      router.prefetch(href);
      void lids.current?.shut(color).then(() => {
        shut.current = true;
        router.push(href);
        // Same page, or a navigation that never landed: do not leave the visitor in the dark.
        window.setTimeout(() => {
          if (!shut.current) return;
          shut.current = false;
          busy.current = false;
          void lids.current?.open();
        }, 9000);
      });
    },
    [router],
  );

  const open = useCallback(
    (href: string, opening: Opening) => {
      if (busy.current) return;
      busy.current = true;
      sound.sfx("whoosh", { gain: 0.9, semi: -5 });
      sound.sfx("slam", { in: 0.5 });
      router.prefetch(href);
      posterRef.current = opening;
      setPoster(opening);
      window.setTimeout(() => router.push(href), 560);
    },
    [router],
  );

  const land = useCallback(() => {
    const landed = posterRef.current;
    if (!landed) return null;
    posterRef.current = null;
    requestAnimationFrame(() => requestAnimationFrame(() => setPoster(null)));
    return landed;
  }, []);

  const prefetch = useCallback((href: string) => router.prefetch(href), [router]);
  const api = useMemo(() => ({ blink, open, prefetch, land }), [blink, open, prefetch, land]);

  // The effects are fetched at the first sign of life, never for a visitor who only loads the page.
  useEffect(() => {
    const signs = ["pointermove", "pointerdown", "keydown"] as const;
    const warm = () => {
      for (const s of signs) window.removeEventListener(s, warm);
      sound.warm();
    };
    for (const s of signs) window.addEventListener(s, warm, { passive: true });
    return () => {
      for (const s of signs) window.removeEventListener(s, warm);
    };
  }, []);

  // Back button while a poster is up.
  useEffect(() => {
    const clear = () => {
      posterRef.current = null;
      busy.current = false;
      setPoster(null);
    };
    window.addEventListener("popstate", clear);
    return () => window.removeEventListener("popstate", clear);
  }, []);

  return (
    <StageContext.Provider value={api}>
      {children}
      {poster ? <Poster key={poster.slug + poster.rect.x} opening={poster} /> : null}
      <Lids ref={lids} />
    </StageContext.Provider>
  );
}

function Poster({ opening }: { opening: Opening }) {
  const root = useRef<HTMLDivElement>(null);
  const star = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = root.current;
    const actor = star.current;
    if (!el || !actor) return;
    const { rect } = opening;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const from = `inset(${rect.y}px ${vw - rect.x - rect.w}px ${vh - rect.y - rect.h}px ${rect.x}px round ${rect.w * 0.085}px)`;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      el.animate({ opacity: [0, 1] }, { duration: 200 });
      return;
    }
    el.animate({ clipPath: [from, "inset(0px 0px 0px 0px round 0px)"] }, { duration: 620, easing: "cubic-bezier(0.62, 0, 0.12, 1)" });
    const end = actor.getBoundingClientRect();
    const scale = rect.w / end.width;
    const dx = rect.x + rect.w / 2 - (end.left + end.width / 2);
    const dy = rect.y + rect.h * 0.82 - (end.top + end.height / 2);
    actor.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
        { transform: "translate(0, 2%) scale(1.06, 0.95)", offset: 0.82 },
        { transform: "none" },
      ],
      { duration: 780, easing: "cubic-bezier(0.5, 0, 0.14, 1)" },
    );
  }, [opening]);

  return (
    <div ref={root} className="poster" style={{ background: opening.bg }} aria-hidden="true">
      <div ref={star} className="star">
        <Actor member={opening.member} />
      </div>
    </div>
  );
}

/** A link that blinks. Modified clicks and new tabs behave like any other link. */
export function Go({ href, color = "#ffffff", onClick, ...rest }: ComponentProps<typeof Link> & { href: string; color?: string }) {
  const stage = useStage();
  const pathname = usePathname();
  return (
    <Link
      {...rest}
      href={href}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        if (href !== pathname) stage.blink(href, color);
      }}
    />
  );
}
