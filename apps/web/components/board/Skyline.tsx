"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { useStage } from "@/components/stage/Stage";
import { AGENT, castFor } from "@/lib/cast";
import { BOARDS, type Entry } from "@/lib/boards";

/** Always at least this many towers, so an empty board reads as open positions. */
const SLOTS = 7;
const GRAVITY = 4600;

interface Tower {
  h: number;
  v: number;
  to: number;
}

interface Climber {
  slot: number;
  x: number;
  vx: number;
  y: number;
  vy: number;
  squash: number;
  vs: number;
  lean: number;
  vl: number;
  hidden: boolean;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/**
 * The ranking as a skyline. Everyone stands on their number. Change the category and the
 * towers drop, people jump to their new spot, and the towers throw them back up.
 */
export function Skyline({ boards, children }: { boards: Entry[][]; children: ReactNode }) {
  const stage = useStage();
  const [at, setAt] = useState(0);
  const [shown, setShown] = useState(0);
  const root = useRef<HTMLElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const faces = useRef(new Map<string, ActorHandle | null>());
  const world = useRef<{ towers: Tower[]; people: Map<string, Climber>; wide: number; pitch: number } | null>(null);
  const board = BOARDS[shown]!;
  const entries = boards[shown]!;

  const people = useMemo(() => {
    const seen = new Map<string, Entry>();
    for (const list of boards) for (const e of list) if (!seen.has(e.slug)) seen.set(e.slug, e);
    return Array.from(seen.values());
  }, [boards]);
  const most = Math.max(SLOTS, ...boards.map((b) => b.length + 1));
  const slots = Math.max(SLOTS, entries.length + 1);
  const api = useRef<{ settle: (index: number, jump: boolean) => void; drop: () => void; rise: (index: number) => void } | null>(null);

  useLayoutEffect(() => {
    const el = root.current!;
    const scroller = strip.current!;
    const ground = field.current!;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const bars = Array.from(ground.querySelectorAll<HTMLElement>("[data-tower]"));
    const bodies = new Map(Array.from(ground.querySelectorAll<HTMLElement>("[data-climber]"), (n) => [n.dataset.climber!, n] as const));

    let H = 0;
    let wide = 0;
    let pitch = 0;
    let size = 0;
    const towers: Tower[] = bars.map(() => ({ h: 0, v: 0, to: 0 }));
    const crowd = new Map<string, Climber>();
    for (const slug of bodies.keys()) crowd.set(slug, { slot: -1, x: 0, vx: 0, y: -999, vy: 0, squash: 0, vs: 0, lean: 0, vl: 0, hidden: true });
    world.current = { towers, people: crowd, wide, pitch };

    const measure = () => {
      H = ground.clientHeight;
      wide = parseFloat(getComputedStyle(ground).getPropertyValue("--tower")) || 140;
      const probe = bars[0]!.offsetWidth;
      wide = probe || wide;
      pitch = wide + Math.max(6, wide * 0.07);
      size = wide * 0.94;
      for (const node of bodies.values()) {
        node.style.width = `${size}px`;
        node.style.height = `${size}px`;
      }
    };
    measure();

    // A podium, not a chart: rank sets the step, the gap to the leader sets how far down it is.
    // The slope is what leaves the upper right free for the title.
    const heightOf = (index: number, i: number) => {
      const list = boards[index]!;
      const room = H - size * 1.06 - 92;
      const entry = list[i];
      if (entry) {
        const share = Math.pow(entry.weight / (list[0]?.weight || 1), 0.5);
        return Math.max(118, room * (0.2 + 0.8 * Math.pow(0.8, i) * (0.72 + 0.28 * share)));
      }
      const tail = list.length ? 0.44 : 0.62;
      return Math.max(84, room * tail * Math.pow(0.86, i - list.length));
    };
    const slotOf = (index: number, slug: string) => (slug === YOU ? boards[index]!.length : boards[index]!.findIndex((e) => e.slug === slug));

    const place = () => {
      bars.forEach((bar, i) => {
        bar.style.transform = `translate(${i * pitch}px, ${H - towers[i]!.h}px)`;
      });
      for (const [slug, c] of crowd) {
        const node = bodies.get(slug)!;
        const hide = c.y < -size * 1.4;
        if (hide !== c.hidden) {
          c.hidden = hide;
          node.style.visibility = hide ? "hidden" : "visible";
        }
        if (hide) continue;
        node.style.transform = `translate(${c.x + (wide - size) / 2}px, ${H - c.y - size}px) rotate(${c.lean}rad) scale(${1 + c.squash * 0.55}, ${1 - c.squash})`;
      }
    };

    api.current = {
      drop: () => {
        for (const t of towers) t.to = Math.min(t.h, 58);
      },
      settle: (index, jump) => {
        for (const [slug, c] of crowd) {
          const next = slotOf(index, slug);
          const from = c.slot;
          c.slot = next;
          if (next === -1) continue;
          if (from === -1) {
            c.x = next * pitch;
            c.y = H + size + next * 46;
            c.vy = 0;
            c.vx = 0;
          } else if (jump) {
            c.vy = 900 + Math.min(900, Math.abs(next - from) * 150);
          }
        }
      },
      rise: (index) => {
        towers.forEach((t, i) => {
          const live = i < Math.max(SLOTS, boards[index]!.length + 1);
          t.to = live ? heightOf(index, i) : -20;
        });
      },
    };

    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.026, (now - last) / 1000);
      last = now;
      towers.forEach((t, i) => {
        const stiff = 150 - i * 3;
        t.v += ((t.to - t.h) * stiff - t.v * 15.5) * dt;
        t.h += t.v * dt;
      });
      for (const c of crowd.values()) {
        if (c.slot >= 0) {
          c.vx += ((c.slot * pitch - c.x) * 88 - c.vx * 15) * dt;
          c.x += c.vx * dt;
        }
        c.vy -= GRAVITY * dt;
        c.y += c.vy * dt;
        const under = c.slot >= 0 ? towers[c.slot] : undefined;
        if (under && Math.abs(c.x - c.slot * pitch) < wide * 0.75 && c.y <= under.h) {
          const hit = under.v - c.vy;
          c.y = under.h;
          // Carried up at tower speed, let go gently, or the leaders end up in orbit.
          c.vy = clamp(under.v, 0, 1050);
          if (hit > 260) c.vs += Math.min(7, hit * 0.0034);
        }
        if (c.y < -4000) c.y = -4000;
        c.vs += (-c.squash * 420 - c.vs * 15) * dt;
        c.squash = clamp(c.squash + c.vs * dt, -0.3, 0.45);
        c.vl += ((clamp(-c.vx * 0.00035 + sway.v * 0.00022, -0.4, 0.4) - c.lean) * 170 - c.vl * 8) * dt;
        c.lean += c.vl * dt;
      }
      sway.v *= Math.exp(-dt * 6);
      place();
    };
    const sway = { v: 0, last: scroller.scrollLeft, at: performance.now() };
    const scrolled = () => {
      const now = performance.now();
      const dt = Math.max(8, now - sway.at) / 1000;
      sway.v = clamp((scroller.scrollLeft - sway.last) / dt, -2600, 2600);
      sway.last = scroller.scrollLeft;
      sway.at = now;
    };
    scroller.addEventListener("scroll", scrolled, { passive: true });

    api.current.settle(0, false);
    if (reduced) {
      api.current.rise(0);
      for (const t of towers) t.h = t.to;
      for (const c of crowd.values()) if (c.slot >= 0) c.y = towers[c.slot]!.h;
      place();
    } else {
      for (const t of towers) t.h = -30;
      place();
      window.setTimeout(() => api.current?.rise(0), 160);
      raf = requestAnimationFrame(frame);
    }
    ground.style.visibility = "visible";

    const resized = () => {
      measure();
      api.current?.rise(atRef.current);
      for (const c of crowd.values()) if (c.slot >= 0) c.x = c.slot * pitch;
      if (reduced) {
        for (const t of towers) t.h = t.to;
        for (const c of crowd.values()) if (c.slot >= 0) c.y = towers[c.slot]!.h;
        place();
      }
    };
    const watch = new ResizeObserver(resized);
    watch.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      scroller.removeEventListener("scroll", scrolled);
      watch.disconnect();
      api.current = null;
    };
  }, [boards]);

  const atRef = useRef(at);
  atRef.current = at;
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(window.clearTimeout), []);

  function choose(index: number) {
    if (index === at) return;
    setAt(index);
    timers.current.forEach(window.clearTimeout);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(index);
      api.current?.settle(index, false);
      window.dispatchEvent(new Event("resize"));
      api.current?.rise(index);
      return;
    }
    api.current?.drop();
    strip.current?.scrollTo({ left: 0, behavior: "smooth" });
    timers.current = [
      window.setTimeout(() => {
        setShown(index);
        api.current?.settle(index, true);
      }, 230),
      window.setTimeout(() => api.current?.rise(index), 620),
    ];
  }

  // Drag the skyline with a mouse. Touch already scrolls it.
  useEffect(() => {
    const el = strip.current!;
    let grab: { x: number; left: number; id: number; far: number } | null = null;
    let v = 0;
    let raf = 0;
    const glide = () => {
      v *= 0.95;
      el.scrollLeft -= v;
      if (Math.abs(v) > 0.3) raf = requestAnimationFrame(glide);
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      cancelAnimationFrame(raf);
      grab = { x: e.clientX, left: el.scrollLeft, id: e.pointerId, far: 0 };
      v = 0;
    };
    const move = (e: PointerEvent) => {
      if (!grab) return;
      const dx = e.clientX - grab.x;
      grab.far = Math.max(grab.far, Math.abs(dx));
      v = e.movementX;
      if (grab.far > 5) {
        el.dataset.dragging = "";
        el.scrollLeft = grab.left - dx;
      }
    };
    const up = () => {
      if (!grab) return;
      const dragged = grab.far > 5;
      grab = null;
      if (dragged) {
        raf = requestAnimationFrame(glide);
        window.setTimeout(() => delete el.dataset.dragging, 0);
      }
    };
    const click = (e: MouseEvent) => {
      if (el.dataset.dragging !== undefined) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    el.addEventListener("click", click, true);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      el.removeEventListener("click", click, true);
      el.removeEventListener("wheel", wheel);
    };
  }, []);

  function visit(e: React.MouseEvent<HTMLAnchorElement>, slug: string, archetypeId: string) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const member = castFor(archetypeId);
    const r = e.currentTarget.getBoundingClientRect();
    stage.open(`/r/${slug}`, { slug, bg: member.paper[0]![0], ink: member.paper[0]![1], member, rect: { x: r.left, y: r.top, w: r.width, h: Math.min(r.height, window.innerHeight - r.top) } });
  }

  const tabs = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const to = (at + step + BOARDS.length) % BOARDS.length;
    choose(to);
    (e.currentTarget.children[to] as HTMLElement | undefined)?.focus();
  };

  return (
    <main ref={root} className="skyline" style={{ background: BOARDS[at]!.ground, color: BOARDS[at]!.ink }}>
      {children}
      <h1 className="line skyline__title">
        {board.title.split(" ").map((word, i) => (
          <span key={`${shown}${i}`}>
            <span className="word" style={{ "--i": i } as React.CSSProperties}>
              {word}
            </span>{" "}
          </span>
        ))}
      </h1>
      <div ref={strip} className="skyline__strip" role="tabpanel" id="skyline" aria-label={board.title}>
        <div ref={field} className="skyline__field" style={{ "--count": slots } as React.CSSProperties}>
          {Array.from({ length: most }, (_, i) => {
            const entry = entries[i];
            const paper = entry ? castFor(entry.archetypeId).paper[0]! : null;
            const inside = (
              <>
                <span className="tower__rank">{i + 1}</span>
                {entry ? (
                  <>
                    <span className="tower__name">{entry.name}</span>
                    <span className="tower__value">{entry.value}</span>
                    <span className="tower__unit">{entry.unit}</span>
                  </>
                ) : i === entries.length ? (
                  <span className="tower__name">You?</span>
                ) : null}
              </>
            );
            return entry ? (
              <a
                key={i}
                data-tower=""
                className="tower"
                href={`/r/${entry.slug}`}
                style={{ background: paper![0], color: paper![1] }}
                onClick={(e) => visit(e, entry.slug, entry.archetypeId)}
                onPointerEnter={() => faces.current.get(entry.slug)?.mood("happy")}
                onPointerLeave={() => faces.current.get(entry.slug)?.mood("rest")}
                draggable={false}
              >
                {inside}
              </a>
            ) : (
              <a key={i} data-tower="" className="tower tower--open" href="/" aria-hidden={i > entries.length} tabIndex={i > entries.length ? -1 : 0} draggable={false}
                onClick={(e) => { e.preventDefault(); stage.blink("/", "#ffffff"); }}>
                {inside}
              </a>
            );
          })}
          {[...people.map((p) => ({ id: p.slug, member: castFor(p.archetypeId) })), { id: YOU, member: AGENT }].map(({ id, member }) => (
            <div key={id} data-climber={id} className="climber" aria-hidden="true">
              <Actor
                ref={(h) => {
                  faces.current.set(id, h);
                }}
                member={member}
                legs
              />
            </div>
          ))}
        </div>
      </div>
      <div className="dock" role="tablist" aria-label="Boards" onKeyDown={tabs} style={{ "--at": at } as React.CSSProperties}>
        {BOARDS.map((b, i) => (
          <button key={b.key} type="button" role="tab" aria-selected={i === at} aria-controls="skyline" tabIndex={i === at ? 0 : -1} onClick={() => choose(i)}>
            {b.tab}
          </button>
        ))}
      </div>
    </main>
  );
}

const YOU = "you";
