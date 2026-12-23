"use client";

import { buildShareTweet, type RecapPayloadV1 } from "@agentrecap/shared";
import gsap from "gsap";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { Command } from "@/components/home/Command";
import { Go } from "@/components/stage/Stage";
import { AGENT, CAST } from "@/lib/cast";
import { possessive } from "@/lib/text";
import { Card } from "../Card";
import { INK, useScene, type SceneProps } from "../kit";
import type { Take, Takes } from "../variants";

export interface LiveRecap {
  slug: string;
  url: string;
  visibility: "public" | "unlisted";
  /** Present only in the owner's own browser. */
  ownerKey: string | null;
}

export interface FinaleExtra {
  payload: RecapPayloadV1;
  live: LiveRecap | null;
  /** The character is still a secret, so reveal it. */
  reveal: boolean;
  /** Fewer moves were asked for, so there is no reveal to stand on. */
  reduced: boolean;
  onName: (name: string) => void;
  onPublish: (visibility: "public" | "unlisted") => Promise<string | null>;
  onVisibility: (visibility: "public" | "unlisted") => Promise<string | null>;
  onDelete: () => Promise<string | null>;
  onReplay: () => void;
}

type FinaleProps = SceneProps & FinaleExtra;

const REEL = 17;
/** Ground for the line-up. Every character reads against it, the ghost included. */
export const LINEUP = "#8fe3ff";

export function Finale(props: FinaleProps) {
  const { data, name, live, reveal } = props;
  const star = useRef<ActorHandle>(null);
  const card = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLDivElement>(null);
  const wasLive = useRef(Boolean(live));

  const reel = useMemo(() => {
    const others = CAST.filter((m) => m !== AGENT && m !== data.character);
    return Array.from({ length: REEL }, (_, i) => (i === REEL - 1 ? data.character : others[(i * 5 + 3) % others.length]!));
  }, [data.character]);

  const root = useScene((tl, el, clock) => {
    let at = 0;
    if (reveal && !clock.reduced) {
      const track = el.querySelector<HTMLElement>(".lineup__track")!;
      const mugs = gsap.utils.toArray<HTMLElement>(".mug");
      const travel = mugs[REEL - 1]!.offsetLeft - mugs[0]!.offsetLeft;
      tl.fromTo(".lineup__cue", { yPercent: 80, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 0.6, ease: "elastic.out(1, 0.6)" }, 0.1)
        .fromTo(track, { x: travel * 0.06 }, { x: -travel, duration: 3, ease: "power3.out" }, 0.15)
        .fromTo(mugs, { rotate: 13 }, { rotate: 0, duration: 1.5, ease: "elastic.out(1, 0.3)" }, 2.1)
        .to(mugs.slice(0, -1), { yPercent: 190, rotate: () => gsap.utils.random(-50, 50), duration: 0.6, ease: "power3.in", stagger: { each: 0.02, from: "end" } }, 3.15)
        .to(".lineup__cue", { yPercent: -160, autoAlpha: 0, duration: 0.35, ease: "power2.in" }, 3.3)
        .to(mugs[REEL - 1]!, { scaleY: 0.78, scaleX: 1.16, duration: 0.16, ease: "power2.out" }, 3.45)
        .to(mugs[REEL - 1]!, { scaleY: 1.3, scaleX: 0.84, y: "-=80", duration: 0.2, ease: "power2.in" }, 3.61)
        // The line-up irises out on the culprit.
        .fromTo(".lineup", { clipPath: "circle(120% at 50% 62%)" }, { clipPath: "circle(0% at 50% 48%)", duration: 0.42, ease: "power3.in" }, 3.56)
        .set(".lineup", { display: "none" });
      at = 3.86;
    } else tl.set(".lineup", { display: "none" }, 0);

    tl.fromTo(".finale__card", { y: () => window.innerHeight, rotate: -16, scale: 0.8 }, { y: 0, rotate: 0, scale: 1, duration: 1.25, ease: "elastic.out(1, 0.72)" }, at)
      .fromTo(".card__line", { scaleY: 0 }, { scaleY: 1, transformOrigin: "50% 100%", duration: 0.85, ease: "elastic.out(1, 0.5)", stagger: 0.1 }, at + 0.35)
      .fromTo(".card__star", { yPercent: 110, scaleY: 1.3 }, { yPercent: 0, scaleY: 1, duration: 1, ease: "elastic.out(1, 0.55)" }, at + 0.5)
      .call(() => star.current?.mood("wide"), [], at + 0.6)
      .call(() => star.current?.mood("rest"), [], at + 1.7)
      .fromTo(".card__stats > div", { yPercent: 130 }, { yPercent: 0, duration: 0.6, ease: "back.out(1.7)", stagger: 0.07 }, at + 0.75)
      .fromTo(".card__roast", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 }, at + 0.9)
      .fromTo(".finale__side", { autoAlpha: 0, y: 40 }, { autoAlpha: 1, y: 0, duration: 0.8, ease: "elastic.out(1, 0.7)" }, at + 1);
  });

  // The poster leans toward the pointer.
  useEffect(() => {
    const tilt = card.current;
    if (!tilt || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rx = gsap.quickTo(tilt, "rotationX", { duration: 0.7, ease: "power3.out" });
    const ry = gsap.quickTo(tilt, "rotationY", { duration: 0.7, ease: "power3.out" });
    const move = (e: PointerEvent) => {
      const r = tilt.getBoundingClientRect();
      ry(gsap.utils.clamp(-14, 14, ((e.clientX - r.left - r.width / 2) / window.innerWidth) * 26));
      rx(gsap.utils.clamp(-12, 12, ((e.clientY - r.top - r.height / 2) / window.innerHeight) * -22));
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);

  // Published: the poster gets its stamp and the whole cast turns up to see it.
  useLayoutEffect(() => {
    if (!live || wasLive.current) return;
    wasLive.current = true;
    const el = root.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = gsap.context(() => {
      gsap.timeline()
        .to(".finale__card", { scale: 0.9, rotate: -3, duration: 0.16, ease: "power2.in" })
        .to(".finale__card", { keyframes: { y: [0, -90, 0], rotationY: [0, 180, 360] }, duration: 0.85, ease: "power2.inOut" })
        .to(".finale__card", { scale: 1, rotate: 0, duration: 0.9, ease: "elastic.out(1, 0.4)" }, "-=0.1")
        .fromTo(".finale__side > *", { autoAlpha: 0, y: 26 }, { autoAlpha: 1, y: 0, duration: 0.7, ease: "elastic.out(1, 0.7)", stagger: 0.07 }, 0.75)
        .fromTo(".curtain__mug", { yPercent: 130 }, { yPercent: 0, duration: 0.8, ease: "elastic.out(1, 0.5)", stagger: { each: 0.045, from: "center" } }, 0.85)
        // Repeating inside the stagger keeps each dance to itself, so all of them end before the exit.
        .to(".curtain__mug", { yPercent: -34, duration: 0.24, ease: "power2.out", stagger: { each: 0.04, from: "center", repeat: 5, yoyo: true } }, 1.6)
        // With room to spare they stay and peek. On a phone they would sit on the buttons, so they go.
        .to(".curtain__mug", { yPercent: window.innerWidth > 900 && window.innerHeight > 700 ? 12 : 150, duration: 0.7, ease: "back.inOut(1.4)", stagger: { each: 0.03, from: "edges" } }, 3.4);
    }, el);
    star.current?.mood("happy");
    const t = window.setTimeout(() => star.current?.mood("rest"), 3600);
    return () => {
      window.clearTimeout(t);
      ctx.revert();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  const signature = `${name ? possessive(name) : live ? "Somebody's" : "Your"} ${data.year}`;

  return (
    <section ref={root} className="scene finale">
      <div className="finale__card">
        <div ref={card} className="finale__tilt">
          <Card ref={star} data={data} signature={signature} />
        </div>
      </div>
      <div ref={side} className="finale__side" data-solid="">
        {live ? live.ownerKey ? <OwnerSide {...props} live={live} /> : <VisitorSide {...props} live={live} /> : <DraftSide {...props} />}
      </div>
      {reveal ? (
        <div className="lineup" aria-hidden="true" style={{ background: LINEUP }}>
          <p className="lineup__cue">You are</p>
          <div className="lineup__track">
            {reel.map((member, i) => (
              <div key={i} className="mug">
                <Actor member={member} legs />
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {reveal && live ? (
        <div className="curtain" aria-hidden="true">
          {CAST.filter((m) => m !== AGENT).map((member) => (
            <div key={member.id} className="curtain__mug">
              <Actor member={member} mood="happy" />
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

/** One field, already filled in. One button. */
function DraftSide({ name, payload, onName, onPublish }: FinaleProps) {
  const [busy, setBusy] = useState<"public" | "unlisted" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);

  async function send(visibility: "public" | "unlisted") {
    if (busy) return;
    if (visibility === "public" && !name?.trim()) {
      setError("Sign it first.");
      field.current?.focus();
      if (field.current) gsap.fromTo(field.current, { x: 0 }, { keyframes: { x: [0, -12, 10, -7, 4, 0] }, duration: 0.4 });
      return;
    }
    setError(null);
    setBusy(visibility);
    const problem = await onPublish(visibility);
    if (problem) {
      setError(problem);
      setBusy(null);
    }
  }

  return (
    <>
      <form
        className="sign"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void send("public");
        }}
      >
        <label className="sign__field">
          <span>Signed,</span>
          <input
            ref={field}
            value={name ?? ""}
            // Long names shrink to stay in one piece.
            style={{ "--squeeze": Math.max(0.36, Math.min(1, 9.5 / Math.max(1, name?.length ?? 0))) } as CSSProperties}
            onChange={(e) => onName(e.target.value)}
            maxLength={40}
            placeholder="your name"
            autoComplete="nickname"
            spellCheck={false}
            enterKeyHint="go"
          />
        </label>
        <button type="submit" className="key key--big" disabled={busy !== null} data-busy={busy === "public" ? "" : undefined}>
          {busy === "public" ? "Hanging it" : "Put it on the wall"}
        </button>
      </form>
      {error ? (
        <p className="finale__error" role="alert">
          {error}
        </p>
      ) : null}
      <p className="finale__small">
        <button type="button" onClick={() => void send("unlisted")} disabled={busy !== null}>
          {busy === "unlisted" ? "Making a link" : "Just get a private link"}
        </button>
        <button type="button" onClick={() => sheet.current?.showModal()}>
          See what gets sent
        </button>
      </p>
      <dialog ref={sheet} className="sheet" onClick={(e) => e.target === e.currentTarget && sheet.current?.close()}>
        <div>
          <p>{payload.highlightQuote ? "This is all of it, with the quote you kept. No code, no file names." : "This is all of it. No prompts, no code, no file names."}</p>
          <pre tabIndex={0}>{JSON.stringify(payload, null, 2)}</pre>
          <button type="button" className="key" onClick={() => sheet.current?.close()}>
            Fine
          </button>
        </div>
      </dialog>
    </>
  );
}

function useCopied(): [boolean, (text: string) => void] {
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return [
    copied,
    (text) => {
      navigator.clipboard.writeText(text).then(
        () => {
          setCopied(true);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setCopied(false), 2200);
        },
        () => window.prompt("Copy this link", text),
      );
    },
  ];
}

const tweet = (text: string) => `https://x.com/intent/tweet?text=${encodeURIComponent(text)}`;

function OwnerSide({ live, payload, onVisibility, onDelete, onReplay }: FinaleProps & { live: LiveRecap }) {
  const [copied, copy] = useCopied();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(job: () => Promise<string | null>) {
    setBusy(true);
    setError(await job());
    setBusy(false);
    setSure(false);
  }

  return (
    <>
      <h2 className="line">{live.visibility === "public" ? "It's on the wall." : "It's yours to share."}</h2>
      <div className="finale__keys">
        <a className="key key--big" href={tweet(buildShareTweet(payload, live.url))} target="_blank" rel="noopener">
          Post it on X
        </a>
        <button type="button" className="key key--quiet" onClick={() => copy(live.url)}>
          {copied ? "Copied" : "Copy link"}
        </button>
        <a className="key key--quiet" href={`/api/og/${live.slug}?format=story&download=1`}>
          Save image
        </a>
      </div>
      <p className="finale__small">
        <button type="button" onClick={onReplay}>
          Replay
        </button>
        <Go href="/" color="#ffffff" prefetch={false}>
          See the wall
        </Go>
        <button type="button" disabled={busy} onClick={() => run(() => onVisibility(live.visibility === "public" ? "unlisted" : "public"))}>
          {live.visibility === "public" ? "Take it down" : "Put it on the wall"}
        </button>
        <button type="button" disabled={busy} data-sure={sure ? "" : undefined} onClick={() => (sure ? run(onDelete) : setSure(true))}>
          {sure ? "Really?" : "Delete"}
        </button>
      </p>
      {error ? (
        <p className="finale__error" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}

function VisitorSide({ live, name, data, onReplay }: FinaleProps & { live: LiveRecap }) {
  const [copied, copy] = useCopied();
  const [reported, setReported] = useState(false);
  return (
    <>
      <h2 className="line">Your turn.</h2>
      <Command />
      <p className="finale__small">
        <button type="button" onClick={onReplay}>
          Replay
        </button>
        <button type="button" onClick={() => copy(live.url)}>
          {copied ? "Copied" : "Copy link"}
        </button>
        <a href={tweet(`${possessive(name ?? "Somebody")} ${data.year} coding agents have a verdict: ${data.title}\n\n${live.url}`)} target="_blank" rel="noopener">
          Post on X
        </a>
        {live.visibility === "public" ? (
          <button
            type="button"
            disabled={reported}
            onClick={() => {
              setReported(true);
              void fetch(`/api/recaps/${live.slug}/report`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
            }}
          >
            {reported ? "Reported" : "Report"}
          </button>
        ) : null}
      </p>
    </>
  );
}

const finale0: Take<FinaleExtra> = {
  color: ({ reveal, reduced }) => (reveal && !reduced ? LINEUP : "#ffffff"),
  ink: () => INK,
  hold: () => Infinity,
  said: () => null,
  View: Finale,
};

export const finaleTakes: Takes<FinaleExtra> = [finale0, finale0, finale0];
