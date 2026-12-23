"use client";

import { formatHour, formatNumber, type HighlightQuote, type HydratedRecapResponse, type RecapPayloadV1 } from "@agentrecap/shared";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Actor } from "@/components/Actor";
import { Lids, type LidsHandle } from "@/components/stage/Lids";
import { Go, useStage } from "@/components/stage/Stage";
import type { Opening } from "@/components/wall/engine";
import { AGENT, groundFor } from "@/lib/cast";
import { dropOwnerKey, pointOut, readOwnerKey, saveOwnerKey } from "@/lib/owner";
import { buildShow, quoteCaption } from "@/lib/show";
import { possessive } from "@/lib/text";
import { ClockContext, createClock, pauseClock, type SceneProps } from "./kit";
import { Affair } from "./scenes/Affair";
import { Damage } from "./scenes/Damage";
import { Bill, Exhibit } from "./scenes/Exhibit";
import { Finale, LINEUP, type LiveRecap } from "./scenes/Finale";
import { Hours } from "./scenes/Hours";
import { Intake, intakeLength } from "./scenes/Intake";
import { Manners } from "./scenes/Manners";
import { ReportCard } from "./scenes/Report";
import { Title } from "./scenes/Title";
import { Trust } from "./scenes/Trust";
import { Voice, voiceTones } from "./scenes/Voice";

const INK = "#17110f";

export interface ShowProps {
  payload: RecapPayloadV1;
  name: string | null;
  live?: { slug: string; url: string; visibility: "public" | "unlisted" };
  /** Straight from the terminal. Nothing has been uploaded and the ending is still a surprise. */
  draft?: { quote: HighlightQuote | null; cliVersion: string };
}

interface Scene {
  id: string;
  /** Colour of the lids that close on the scene before. */
  color: string;
  ink: string;
  /** Seconds before moving on. The finale stays. */
  hold: number;
  /** The scene in words, for screen readers. Null when its own markup has to be reachable. */
  said: string | null;
  view: (props: SceneProps) => ReactNode;
}

async function readError(res: Response): Promise<string> {
  if (res.status >= 500) return "The wall is not answering. Give it a minute and try again.";
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  return body.error ?? "That did not work. Try again.";
}

export function Show({ payload: given, name: givenName, live: givenLive, draft }: ShowProps) {
  const stage = useStage();
  const lids = useRef<LidsHandle>(null);
  const root = useRef<HTMLDivElement>(null);
  const [name, setName] = useState(givenName);
  const [kept, setKept] = useState(false);
  const [live, setLive] = useState<LiveRecap | null>(givenLive ? { ...givenLive, ownerKey: null } : null);
  const [index, setIndex] = useState(0);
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
  const data = useMemo(() => buildShow(given), [given]);
  const lead = draft ? AGENT : data.character;
  const quote = draft ? draft.quote : (given.highlightQuote ?? null);

  // A poster may have carried its character here. Take over from it before it lifts.
  useLayoutEffect(() => {
    const poster = stage.land();
    if (poster) setLanded(poster);
  }, [stage]);

  useEffect(() => {
    if (!givenLive) return;
    // Same as in Create: the address moved on without this page.
    if (window.location.pathname !== `/r/${givenLive.slug}`) {
      window.location.reload();
      return;
    }
    const ownerKey = readOwnerKey(givenLive.slug);
    if (ownerKey) setLive({ ...givenLive, ownerKey });
  }, [givenLive]);

  const actions = {
    async publish(visibility: "public" | "unlisted"): Promise<string | null> {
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
      const res = await fetch(`/api/recaps/${live.slug}`, { method: "DELETE", headers: { Authorization: `Bearer ${live.ownerKey}` } }).catch(() => null);
      if (!res) return "No connection. Try again.";
      if (!res.ok) return await readError(res);
      dropOwnerKey(live.slug);
      stage.blink("/", "#ffffff");
      return null;
    },
  };

  const scenes: Scene[] = [];
  const add = (id: string, color: string, ink: string, hold: number, said: string | null, view: Scene["view"]) =>
    scenes.push({ id, color, ink, hold, said, view });
  const { damage, affair, voice, trust, clock: hours, manners, receipt, report } = data;
  const pick = (...options: string[]) => groundFor(lead, options);

  if (draft) add("intake", "#ffd21f", INK, intakeLength(data), `Your year: ${data.meal.join(", ")}.`, (p) => <Intake {...p} />);
  else {
    add("title", landed?.bg ?? lead.paper[0]![0], landed?.ink ?? lead.paper[0]![1], 5.2, `${possessive(name ?? "Somebody")} ${data.year}. We need to talk.`, (p) => (
      <Title {...p} landed={Boolean(landed)} />
    ));
  }
  add("damage", pick(INK, "#1c1ad8"), "#ffffff", 8, `${damage.value} ${damage.unit}. ${damage.line} ${damage.note}`, (p) => <Damage {...p} />);
  if (affair) add("affair", pick("#ff9ad2", "#8fe3ff"), INK, affair.hops > 6 ? 8.6 : 7.4, `${affair.line} ${affair.note}`, (p) => <Affair {...p} />);
  if (voice) add("voice", voiceTones(lead)[0]!, INK, 7, `${voice.line} ${voice.note}`, (p) => <Voice {...p} />);
  if (trust) add("trust", pick("#2b3bff", "#0c7a66"), "#ffffff", 7.6, `${formatNumber(trust.count)} ${trust.line} ${trust.note}`, (p) => <Trust {...p} />);
  if (hours) {
    add("hours", "#0b1238", hours.peak > 6 && hours.peak < 19 ? INK : "#ffffff", 8, `Busiest at ${formatHour(hours.peak)}. ${hours.line} ${hours.note}`, (p) => <Hours {...p} />);
  }
  if (manners) {
    add("manners", pick("#cdbdff", "#b8f0c8"), INK, 8, `The machines have voted. ${manners.verdict}. ${manners.polite} kind words, ${manners.curses} curses. ${manners.note}`, (p) => (
      <Manners {...p} />
    ));
  }
  if (quote) {
    const deciding = draft && !live;
    const decide = (keep: boolean) => {
      setKept(keep);
      window.setTimeout(next, 420);
    };
    const caption = quoteCaption(quote);
    add("exhibit", pick("#ff3b30", "#3350ff"), "#ffffff", deciding ? 14 : 7.4, deciding ? null : `"${quote.text}" ${caption.said}. ${caption.ruling}`, (p) => (
      <Exhibit {...p} quote={quote} choice={deciding ? { kept, decide } : undefined} />
    ));
  } else if (receipt) {
    add("bill", pick("#8ce0c0", "#ffb4da"), INK, 7.4, `${receipt.items.map((i) => `${i.name}, ${i.qty}, ${i.price}`).join(". ")}. Total ${receipt.total}. ${receipt.note}`, (p) => (
      <Bill {...p} />
    ));
  }
  if (report) {
    add("report", pick("#0f5a45", "#3a0a5c"), "#ffffff", 9, `${report.grades.map((g) => `${g.subject}, ${g.grade}`).join(". ")}. ${report.verdict}. ${report.remark}`, (p) => (
      <ReportCard {...p} />
    ));
  }
  add("finale", draft && !reduced ? LINEUP : "#ffffff", INK, Infinity, null, (p) => (
    <Finale
      {...p}
      payload={payload}
      live={live}
      reveal={Boolean(draft)}
      onName={setName}
      onPublish={actions.publish}
      onVisibility={actions.visibility}
      onDelete={actions.remove}
      onReplay={() => cut(draft ? 1 : 0)}
    />
  ));

  const at = Math.min(index, scenes.length - 1);
  const scene = scenes[at]!;
  const count = scenes.length;

  const cut = useCallback(
    (to: number) => {
      const target = scenesRef.current[to];
      if (busy.current || !target) return;
      busy.current = true;
      void lids.current?.shut(target.color, 340).then(() => {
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
  }, [clock, frozen, take]);

  // The bar at the top is the only timer: when it fills, the show moves on.
  useEffect(() => {
    if (reduced || !Number.isFinite(scene.hold)) return;
    let raf = 0;
    let spent = 0;
    let last = performance.now();
    const fill = root.current?.querySelector<HTMLElement>(`[data-tick="${at}"]`);
    const run = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!clock.paused && !busy.current) spent += dt;
      if (fill) fill.style.transform = `scaleX(${Math.min(1, spent / scene.hold)})`;
      if (spent >= scene.hold) next();
      else raf = requestAnimationFrame(run);
    };
    raf = requestAnimationFrame(run);
    return () => {
      cancelAnimationFrame(raf);
      if (fill) fill.style.transform = "";
    };
  }, [at, take, clock, next, reduced, scene.hold]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input,textarea,dialog[open]")) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") next();
      else if (e.key === "ArrowLeft" || e.key === "PageUp") back();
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
        <div key={`${scene.id}${take}`} className="show__scene" aria-hidden={scene.said ? true : undefined}>
          {scene.view({ data, lead, name })}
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
