"use client";

import { type HighlightQuote, type HydratedRecapResponse, type PromoLink, type RecapPayloadV1 } from "@agentrecap/shared";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent, type ReactNode } from "react";
import { Actor } from "@/components/Actor";
import { Lids, type LidsHandle } from "@/components/stage/Lids";
import { Go, useStage } from "@/components/stage/Stage";
import type { Opening } from "@/components/wall/engine";
import { AGENT } from "@/lib/cast";
import { dropOwnerKey, pointOut, readOwnerKey, saveOwnerKey } from "@/lib/owner";
import { buildShow } from "@/lib/show";
import { holdFor, sectionFor, sound, type Section, type SoundStatus } from "@/lib/sound";
import { ClockContext, createClock, pauseClock, type SceneProps } from "./kit";
import { affairTakes } from "./scenes/Affair";
import { damageTakes } from "./scenes/Damage";
import { billTakes, exhibitTakes } from "./scenes/Exhibit";
import { finaleTakes, type LiveRecap } from "./scenes/Finale";
import { hoursTakes } from "./scenes/Hours";
import { intakeTakes } from "./scenes/Intake";
import { mannersTakes } from "./scenes/Manners";
import { reportTakes } from "./scenes/Report";
import { titleTakes } from "./scenes/Title";
import { trustTakes } from "./scenes/Trust";
import { voiceTakes } from "./scenes/Voice";
import type { Mix, SlideId, Takes } from "./variants";

export interface ShowProps {
  payload: RecapPayloadV1;
  name: string | null;
  live?: { slug: string; url: string; visibility: "public" | "unlisted" };
  links?: PromoLink[];
  verified?: boolean;
  /** Straight from the terminal. Nothing has been uploaded and the ending is still a surprise. */
  draft?: { quote: HighlightQuote | null; cliVersion: string };
  /** The lab: takes chosen by hand, one scene held if asked for, and nothing leaves the page. */
  rehearsal?: { mix: Mix; only?: SlideId; /** Seconds in, at which everything freezes. */ stopAt?: number };
}

interface Scene {
  id: SlideId;
  color: string;
  ink: string;
  hold: number;
  said: string | null;
  view: ReactNode;
}

async function readError(res: Response): Promise<string> {
  if (res.status >= 500) return "The wall is not answering. Give it a minute and try again.";
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  return body.error ?? "That did not work. Try again.";
}

export function Show({ payload: given, name: givenName, live: givenLive, links = [], verified = false, draft, rehearsal }: ShowProps) {
  const stage = useStage();
  const lids = useRef<LidsHandle>(null);
  const root = useRef<HTMLDivElement>(null);
  const [name, setName] = useState(givenName);
  const [kept, setKept] = useState(false);
  const [live, setLive] = useState<LiveRecap | null>(givenLive ? { ...givenLive, ownerKey: null } : null);
  const [index, setIndex] = useState<number | null>(null);
  const [take, setTake] = useState(0);
  const [held, setHeld] = useState(false);
  const [paused, setPaused] = useState(false);
  const [reduced] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [clock] = useState(() => createClock(reduced));
  const [landed, setLanded] = useState<Opening | null>(null);
  const busy = useRef(false);

  const payload = useMemo<RecapPayloadV1>(
    () => (draft?.quote ? { ...given, highlightQuote: kept ? draft.quote : undefined } : given),
    [given, draft, kept],
  );
  const data = useMemo(() => buildShow(given, rehearsal?.mix), [given, rehearsal]);
  const lead = draft ? AGENT : data.character;
  const quote = draft ? draft.quote : (given.highlightQuote ?? null);

  // A poster may have carried its character here. Take over from it before it lifts.
  useLayoutEffect(() => {
    const poster = stage.land();
    if (poster) setLanded(poster);
  }, [stage]);

  useEffect(() => {
    if (!givenLive || rehearsal) return;
    // Same as in Create: the address moved on without this page.
    if (window.location.pathname !== `/r/${givenLive.slug}`) {
      window.location.reload();
      return;
    }
    const ownerKey = readOwnerKey(givenLive.slug);
    if (ownerKey) setLive({ ...givenLive, ownerKey });
  }, [givenLive, rehearsal]);

  const actions = {
    async publish(visibility: "public" | "unlisted"): Promise<string | null> {
      if (rehearsal) return setLive({ slug: "lab", url: window.location.href, visibility, ownerKey: "lab" }), null;
      try {
        const res = await fetch("/api/recaps", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ payload, visibility, displayName: name?.trim() || null, cliVersion: draft?.cliVersion ?? "web" }),
        });
        if (!res.ok) return await readError(res);
        const made = (await res.json()) as { slug: string; url: string; manageToken: string };
        saveOwnerKey(made.slug, made.manageToken);
        clearHandoff();
        if (visibility === "public") pointOut(made.slug);
        window.history.replaceState(null, "", `/r/${made.slug}`);
        setLive({ slug: made.slug, url: made.url, visibility, ownerKey: made.manageToken });
        return null;
      } catch {
        return "No connection. Your recap is still here, try again.";
      }
    },
    async visibility(visibility: "public" | "unlisted"): Promise<string | null> {
      if (!live?.ownerKey) return null;
      if (visibility === "public" && !name?.trim()) return "The wall needs a name. This one was published without.";
      if (rehearsal) return setLive({ ...live, visibility }), null;
      const res = await fetch(`/api/recaps/${live.slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${live.ownerKey}` },
        body: JSON.stringify({ visibility }),
      }).catch(() => null);
      if (!res) return "No connection. Try again.";
      if (!res.ok) return await readError(res);
      const next = (await res.json()) as HydratedRecapResponse & { manageToken?: string };
      const ownerKey = next.manageToken ?? live.ownerKey;
      dropOwnerKey(live.slug);
      saveOwnerKey(next.slug, ownerKey);
      window.history.replaceState(null, "", `/r/${next.slug}`);
      setLive({ slug: next.slug, url: `${new URL(live.url).origin}/r/${next.slug}`, visibility: next.visibility, ownerKey });
      return null;
    },
    async remove(): Promise<string | null> {
      if (!live?.ownerKey) return null;
      if (rehearsal) return "Nothing to delete in the lab.";
      const res = await fetch(`/api/recaps/${live.slug}`, { method: "DELETE", headers: { Authorization: `Bearer ${live.ownerKey}` } }).catch(() => null);
      if (!res) return "No connection. Try again.";
      if (!res.ok) return await readError(res);
      dropOwnerKey(live.slug);
      stage.blink("/", "#ffffff");
      return null;
    },
  };

  const scenes: Scene[] = [];
  const ctx: SceneProps = { data, lead, name };
  /** A take brings its own colour, timing and words. Nothing about a slide is decided here. */
  const add = <X extends object>(id: SlideId, takes: Takes<X>, extra: X) => {
    const { color, ink, hold, said, View } = takes[data.mix[id]];
    const props = { ...ctx, ...extra };
    scenes.push({ id, color: color(props), ink: ink(props), hold: hold(props), said: said(props), view: <View {...props} /> });
  };

  if (draft) add("intake", intakeTakes, {});
  else add("title", titleTakes, { landed });
  add("damage", damageTakes, {});
  if (data.affair) add("affair", affairTakes, {});
  if (data.voice) add("voice", voiceTakes, {});
  if (data.trust) add("trust", trustTakes, {});
  if (data.clock) add("hours", hoursTakes, {});
  if (data.manners) add("manners", mannersTakes, {});
  if (quote) {
    const decide = (keep: boolean) => {
      setKept(keep);
      sound.sfx(keep ? "good" : (["paper", "switch", "shred"] as const)[data.mix.exhibit]);
      window.setTimeout(next, 420);
    };
    add("exhibit", exhibitTakes, { quote, choice: draft && !live ? { kept, decide } : undefined });
  } else if (data.receipt) add("bill", billTakes, {});
  if (data.report) add("report", reportTakes, {});
  add("finale", finaleTakes, {
    payload,
    live,
    links,
    verified,
    reveal: Boolean(draft),
    reduced,
    onName: setName,
    onPublish: actions.publish,
    onVisibility: actions.visibility,
    onDelete: actions.remove,
    onReplay: () => cut(draft ? 1 : 0),
  });

  const start = Math.max(0, scenes.findIndex((s) => s.id === rehearsal?.only));
  const at = Math.min(index ?? start, scenes.length - 1);
  const scene = scenes[at]!;
  const count = scenes.length;

  const heard = useSyncExternalStore(sound.subscribe, sound.status, () => "on" as SoundStatus);
  const unmasks = Boolean(draft) && !reduced;
  /** The music of scene `i`. A finale with somebody to unmask starts its own. */
  const music = (i: number): Section | null => {
    const slide = scenes[i]?.id;
    return slide ? sectionFor(slide, unmasks) : null;
  };
  const upNext = (i: number): Section | null => (scenes[i + 1]?.id === "finale" && unmasks ? "reveal" : music(i + 1));
  const musicRef = useRef({ music, upNext });
  musicRef.current = { music, upNext };

  useEffect(() => {
    const { music: of, upNext: after } = musicRef.current;
    const first = scenesRef.current.findIndex((s) => s.id === rehearsal?.only);
    const from = Math.max(0, first);
    const rest = scenesRef.current.slice(from).map((_, i) => of(from + i));
    const leave = sound.enter([...rest.filter((s) => s !== null), ...(unmasks ? (["reveal", "finale"] as const) : [])]);
    if (of(from)) sound.scene(of(from), after(from));
    return leave;
  }, [rehearsal, unmasks]);

  const cut = useCallback(
    (to: number) => {
      const target = scenesRef.current[to];
      if (busy.current || !target) return;
      busy.current = true;
      // With sound on, the lids take as long as it is to the next beat, and the scene opens on it.
      const ms = sound.cut(musicRef.current.music(to), musicRef.current.upNext(to));
      void lids.current?.shut(target.color, ms).then(() => {
        setIndex(to);
        setTake((n) => n + 1);
      });
    },
    [],
  );
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;

  // The new scene is standing on the lids' own colour, so they can vanish without being seen to.
  useEffect(() => {
    if (take === 0) return;
    lids.current?.clear();
    busy.current = false;
  }, [take]);

  // Both ends are ends: cut() ignores a scene that does not exist.
  const next = useCallback(() => cut(atRef.current + 1), [cut]);
  const back = useCallback(() => cut(atRef.current - 1), [cut]);
  const atRef = useRef(at);
  atRef.current = at;

  const frozen = held || paused;
  useEffect(() => {
    pauseClock(clock, frozen);
    sound.freeze(frozen);
  }, [clock, frozen, take]);

  const stopAt = rehearsal?.stopAt;
  useEffect(() => {
    if (!stopAt) return;
    const t = window.setTimeout(() => setPaused(true), stopAt * 1000);
    return () => window.clearTimeout(t);
  }, [stopAt]);

  // The bar at the top is the only timer: when it fills, the show moves on.
  useEffect(() => {
    if (reduced || rehearsal?.only || !Number.isFinite(scene.hold)) return;
    let raf = 0;
    let spent = 0;
    let last = performance.now();
    const hold = heard === "on" ? holdFor(scene.hold) : scene.hold;
    const fill = root.current?.querySelector<HTMLElement>(`[data-tick="${at}"]`);
    const run = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!clock.paused && !busy.current) spent += dt;
      if (fill) fill.style.transform = `scaleX(${Math.min(1, spent / hold)})`;
      if (spent >= hold) next();
      else raf = requestAnimationFrame(run);
    };
    raf = requestAnimationFrame(run);
    return () => {
      cancelAnimationFrame(raf);
      if (fill) fill.style.transform = "";
    };
    // Turning sound on or off halfway does not restart the bar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, take, clock, next, reduced, rehearsal, scene.hold]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input,textarea,dialog[open]")) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") next();
      else if (e.key === "ArrowLeft" || e.key === "PageUp") back();
      else if (e.key === "m" && !e.metaKey && !e.ctrlKey && !e.altKey) sound.toggle();
      else if (e.key === " " && !el.closest("button,a")) {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    let pulled = 0;
    let rest = 0;
    const wheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest("dialog[open]")) return;
      const now = performance.now();
      if (now < rest) return;
      pulled += Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (Math.abs(pulled) < 50) return;
      if (pulled > 0) next();
      else back();
      pulled = 0;
      rest = now + 950;
    };
    window.addEventListener("keydown", key);
    window.addEventListener("wheel", wheel, { passive: true });
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("wheel", wheel);
    };
  }, [next, back]);

  // Tap the sides to move, hold anywhere to stop time, swipe if you prefer.
  const press = useRef<{ x: number; y: number; at: number; timer: number } | null>(null);
  const zone = {
    onPointerDown: (e: PointerEvent) => {
      press.current = { x: e.clientX, y: e.clientY, at: performance.now(), timer: window.setTimeout(() => setHeld(true), 240) };
    },
    onPointerUp: (e: PointerEvent) => {
      const p = press.current;
      press.current = null;
      if (!p) return;
      window.clearTimeout(p.timer);
      setHeld(false);
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      if (Math.hypot(dx, dy) > 46) {
        const forward = Math.abs(dx) > Math.abs(dy) ? dx < 0 : dy < 0;
        (forward ? next : back)();
      } else if (performance.now() - p.at < 240) (e.clientX < window.innerWidth * 0.28 ? back : next)();
    },
    onPointerCancel: () => {
      if (press.current) window.clearTimeout(press.current.timer);
      press.current = null;
      setHeld(false);
    },
  };

  const last = at === count - 1;

  return (
    <ClockContext.Provider value={clock}>
      <main
        ref={root}
        className="show"
        style={{ background: scene.color, color: scene.ink, "--ground": scene.color } as React.CSSProperties}
        data-frozen={frozen ? "" : undefined}
        data-scene={scene.id}
      >
        <p className="hush" role="status">
          {scene.said}
        </p>
        {/* The poster is only known once the title has mounted, so the title starts over on it, before anything is painted. */}
        <div key={`${scene.id}${take}${landed && scene.id === "title" ? "landed" : ""}`} className="show__scene" aria-hidden={scene.said ? true : undefined}>
          {scene.view}
        </div>
        {last ? null : <div className="show__zone" {...zone} />}
        <header className="show__bar">
          {/* Not prefetched: publishing changes the wall, and a copy fetched earlier would not show it. */}
          <Go href="/" color="#ffffff" prefetch={false} className="mark" aria-label="AgentRecap, home">
            <Actor member={AGENT} />
          </Go>
          <div className="ticks" role="group" aria-label="Scenes">
            {scenes.map((s, i) => (
              <button key={s.id} type="button" aria-label={`Scene ${i + 1} of ${count}`} aria-current={i === at ? "step" : undefined} data-past={i < at ? "" : undefined} onClick={() => cut(i)}>
                <i>
                  <b data-tick={i} />
                </i>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="show__sound"
            data-waiting={heard === "waiting" ? "" : undefined}
            aria-label={heard === "waiting" ? undefined : heard === "off" ? "Turn sound on" : "Turn sound off"}
            onClick={() => {
              // Whoever asks for sound on the first scene gets that scene again, this time with it.
              if (sound.toggle() && at === 0 && !frozen) cut(0);
            }}
          >
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
              <path fill="currentColor" d="M3 9.200v5.600a1 1 0 0 0 1 1h3.200l4.700 4a.900.900 0 0 0 1.500-.700V4.900a.900.900 0 0 0-1.500-.700l-4.700 4H4a1 1 0 0 0-1 1Z" />
              {heard === "off" ? (
                <path d="M17 9.500l5 5m0-5l-5 5" fill="none" stroke="currentColor" strokeWidth="2.600" strokeLinecap="round" />
              ) : (
                <path className="show__waves" d="M16.800 9.200a4 4 0 0 1 0 5.600M19.400 6.600a7.600 7.600 0 0 1 0 10.800" fill="none" stroke="currentColor" strokeWidth="2.600" strokeLinecap="round" />
              )}
            </svg>
            {heard === "waiting" ? <span><i>Tap for </i>sound</span> : null}
          </button>
          <button type="button" className="show__pause" onClick={() => setPaused((p) => !p)} aria-label={paused ? "Play" : "Pause"} data-hidden={last ? "" : undefined}>
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
              {paused ? <path fill="currentColor" d="M7 4.5v15a1.2 1.2 0 0 0 1.8 1l12-7.500a1.200 1.200 0 0 0 0-2l-12-7.500A1.200 1.200 0 0 0 7 4.500Z" /> : <path fill="currentColor" d="M6 4h4.500v16H6zM13.500 4H18v16h-4.500z" />}
            </svg>
          </button>
        </header>
        <Lids ref={lids} />
      </main>
    </ClockContext.Provider>
  );
}

export const HANDOFF_KEY = "ar_handoff";

function clearHandoff() {
  try {
    window.sessionStorage.removeItem(HANDOFF_KEY);
  } catch {
    // Nothing stored.
  }
}
