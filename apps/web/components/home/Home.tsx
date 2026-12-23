"use client";

import gsap from "gsap";
import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { useStage } from "@/components/stage/Stage";
import { Wall } from "@/components/wall/engine";
import { buildFaces, type WallRecap } from "@/components/wall/faces";
import { AGENT } from "@/lib/cast";
import { anybody } from "@/lib/fonts";
import { takeNewcomer } from "@/lib/owner";
import { Command } from "./Command";

const TITLE = [
  ["Your", "agents"],
  ["saw", "everything."],
];

export function Home({ recaps, children }: { recaps: WallRecap[]; children: ReactNode }) {
  const stage = useStage();
  const host = useRef<HTMLElement>(null);
  const pitch = useRef<HTMLDivElement>(null);
  const agent = useRef<ActorHandle>(null);
  const wall = useRef<Wall | null>(null);
  const faces = useMemo(() => buildFaces(recaps), [recaps]);

  useEffect(() => {
    const root = host.current;
    const middle = pitch.current;
    if (!root || !middle || faces.length === 0) return;

    const clearing = { x: 0, y: 0, a: 1, b: 1 };
    const measure = () => {
      const r = root.getBoundingClientRect();
      const m = middle.getBoundingClientRect();
      clearing.x = m.left - r.left + m.width / 2;
      clearing.y = m.top - r.top + m.height / 2;
      clearing.a = m.width / 2 + Math.min(34, r.width * 0.03);
      clearing.b = m.height / 2 + 14;
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(root);
    watch.observe(middle);

    let engine: Wall;
    try {
      engine = new Wall(root, faces, {
        family: anybody.style.fontFamily,
        clearing: () => clearing,
        still: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        newcomer: takeNewcomer(),
        onOpen: (opening, newTab) => {
          const href = `/r/${opening.slug}`;
          if (newTab) window.open(href, "_blank", "noopener");
          else stage.open(href, opening);
        },
      });
    } catch {
      // No WebGL2. The page still works, it is just quieter.
      watch.disconnect();
      return;
    }
    wall.current = engine;
    engine.start().catch(() => engine.destroy());
    return () => {
      watch.disconnect();
      wall.current = null;
      engine.destroy();
    };
  }, [faces, stage]);

  function copied() {
    wall.current?.wink();
    agent.current?.mood("happy");
    agent.current?.blink();
    const el = agent.current?.el;
    if (el && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.timeline()
        .to(el, { y: -34, scaleY: 1.12, scaleX: 0.92, duration: 0.2, ease: "power2.out" })
        .to(el, { y: 0, scaleY: 1, scaleX: 1, duration: 0.8, ease: "bounce.out" });
    }
    window.setTimeout(() => agent.current?.mood("rest"), 2400);
  }

  return (
    <main ref={host} className="home">
      {children}
      <div ref={pitch} className="pitch">
        <div className="pitch__perch">
          <div className="pitch__agent">
            <Actor ref={agent} member={AGENT} />
          </div>
        </div>
        <h1 className="pitch__title">
          {TITLE.map((line, i) => (
            <span key={i} className="pitch__line">
              {line.map((word, k) => (
                <span key={word} className="pitch__word" style={{ "--i": i * 2 + k } as CSSProperties}>
                  {word}{" "}
                </span>
              ))}
            </span>
          ))}
        </h1>
        <Command onCopy={copied} />
      </div>
    </main>
  );
}
