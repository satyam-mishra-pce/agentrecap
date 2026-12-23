"use client";

import { buildShareTweet, type RecapPayloadV1 } from "@agentrecap/shared";
import gsap from "gsap";
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type CSSProperties, type FormEvent, type RefObject } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { Command } from "@/components/home/Command";
import { Go } from "@/components/stage/Stage";
import { AGENT, CAST } from "@/lib/cast";
import { finaleWords, type FinaleWords } from "@/lib/show-late";
import { possessive } from "@/lib/text";
import { Card } from "../Card";
import { useScene, type SceneProps } from "../kit";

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

export type FinaleProps = SceneProps & FinaleExtra;

/** What makes one finale different from another. The poster, the buttons and what they do are the same everywhere. */
export interface Staging {
  className: string;
  /** Stands in front of everything until the character is out. */
  Curtain: ComponentType<{ data: SceneProps["data"]; cue: string }>;
  /** Unmasks them. Returns when the poster may come on. */
  unmask: (tl: gsap.core.Timeline, el: HTMLElement) => number;
  /** Brings the poster and the buttons on from `at`. `reveal` says whether the curtain was there. */
  arrive: (tl: gsap.core.Timeline, el: HTMLElement, at: number, star: RefObject<ActorHandle | null>, reveal: boolean) => void;
}

export function FinaleStage({ staging, ...props }: FinaleProps & { staging: Staging }) {
  const { data, name, live, reveal } = props;
  const words = finaleWords(data.mix.finale);
  const star = useRef<ActorHandle>(null);
  const card = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLDivElement>(null);
  const wasLive = useRef(Boolean(live));

  const root = useScene((tl, el, clock) => {
    const curtain = el.querySelector<HTMLElement>("[data-curtain]");
    const show = reveal && !clock.reduced && curtain !== null;
    if (curtain && !show) curtain.style.display = "none";
    staging.arrive(tl, el, show ? staging.unmask(tl, el) : 0, star, show);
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
    <section ref={root} className={staging.className}>
      <div className="finale__card">
        <div ref={card} className="finale__tilt">
          <Card ref={star} data={data} signature={signature} />
        </div>
      </div>
      <div ref={side} className="finale__side" data-solid="">
        {live ? live.ownerKey ? <OwnerSide {...props} words={words} live={live} /> : <VisitorSide {...props} words={words} live={live} /> : <DraftSide {...props} words={words} />}
      </div>
      {reveal ? (
        <div data-curtain="" style={{ display: "contents" }}>
          <staging.Curtain data={data} cue={words.cue} />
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
function DraftSide({ words, name, payload, onName, onPublish }: FinaleProps & { words: FinaleWords }) {
  const [busy, setBusy] = useState<"public" | "unlisted" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);

  async function send(visibility: "public" | "unlisted") {
    if (busy) return;
    if (visibility === "public" && !name?.trim()) {
      setError(words.unsigned);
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
          <span>{words.field}</span>
          <input
            ref={field}
            value={name ?? ""}
            // Long names shrink to stay in one piece.
            style={{ "--squeeze": Math.max(0.36, Math.min(1, 9.5 / Math.max(1, name?.length ?? 0))) } as CSSProperties}
            onChange={(e) => onName(e.target.value)}
            maxLength={40}
            placeholder={words.placeholder}
            autoComplete="nickname"
            spellCheck={false}
            enterKeyHint="go"
          />
        </label>
        <button type="submit" className="key key--big" disabled={busy !== null} data-busy={busy === "public" ? "" : undefined}>
          {busy === "public" ? words.publishing : words.publish}
        </button>
      </form>
      {error ? (
        <p className="finale__error" role="alert">
          {error}
        </p>
      ) : null}
      <p className="finale__small">
        <button type="button" onClick={() => void send("unlisted")} disabled={busy !== null}>
          {busy === "unlisted" ? words.linking : words.unlisted}
        </button>
        <button type="button" onClick={() => sheet.current?.showModal()}>
          {words.inspect}
        </button>
      </p>
      <dialog ref={sheet} className="sheet" onClick={(e) => e.target === e.currentTarget && sheet.current?.close()}>
        <div>
          <p>{payload.highlightQuote ? words.sentQuote : words.sent}</p>
          <pre tabIndex={0}>{JSON.stringify(payload, null, 2)}</pre>
          <button type="button" className="key" onClick={() => sheet.current?.close()}>
            {words.close}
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

function OwnerSide({ words, live, payload, onVisibility, onDelete, onReplay }: FinaleProps & { live: LiveRecap; words: FinaleWords }) {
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
      <h2 className="line">{live.visibility === "public" ? words.wall : words.link}</h2>
      <div className="finale__keys">
        <a className="key key--big" href={tweet(buildShareTweet(payload, live.url))} target="_blank" rel="noopener">
          {words.post}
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
          {words.see}
        </Go>
        <button type="button" disabled={busy} onClick={() => run(() => onVisibility(live.visibility === "public" ? "unlisted" : "public"))}>
          {live.visibility === "public" ? words.takeDown : words.putUp}
        </button>
        <button type="button" disabled={busy} data-sure={sure ? "" : undefined} onClick={() => (sure ? run(onDelete) : setSure(true))}>
          {sure ? words.sure : "Delete"}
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

function VisitorSide({ words, live, name, data, onReplay }: FinaleProps & { live: LiveRecap; words: FinaleWords }) {
  const [copied, copy] = useCopied();
  const [reported, setReported] = useState(false);
  return (
    <>
      <h2 className="line">{words.visitor}</h2>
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
