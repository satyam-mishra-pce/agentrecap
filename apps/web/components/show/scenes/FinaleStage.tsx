"use client";

import { buildShareTweet, type PromoLink, type RecapPayloadV1 } from "@agentrecap/shared";
import gsap from "gsap";
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type CSSProperties, type FormEvent, type RefObject } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { Command } from "@/components/home/Command";
import { Go } from "@/components/stage/Stage";
import { AGENT, CAST } from "@/lib/cast";
import { finaleWords, type FinaleWords } from "@/lib/show-late";
import { possessive } from "@/lib/text";
import { Card } from "../Card";
import { BEAT, sound } from "@/lib/sound";
import { useScene, when, type SceneProps } from "../kit";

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
  /** Where else to find them, as given when publishing. */
  links: PromoLink[];
  /** They signed in with GitHub, so the name gets a blue check. */
  verified: boolean;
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

/** Eight bars in full. After that the music goes next door, and comes back for whoever copies the command or publishes. */
const ENCORE = BEAT * 32;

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
    const at = show ? staging.unmask(tl, el) : 0;
    if (show) {
      // The drum roll ends where the poster begins, however long this curtain takes.
      const drop = sound.rollInto(at, "finale");
      when(tl, at - 0.1, () => {
        drop();
        sound.sinkLater(ENCORE);
      });
    }
    staging.arrive(tl, el, at, star, show);
  });

  // Nobody to unmask, so the music is on already. It gets its eight bars either way.
  useEffect(() => {
    if (reveal && !props.reduced) return;
    const t = window.setTimeout(() => sound.sinkLater(ENCORE), 300);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    sound.lift();
    sound.sfx("tada");
    sound.sfx("whoosh", { in: 0.2 });
    sound.sfx("applause", { in: 0.75 });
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

  const signature = (
    <>
      {`${name ? possessive(name) : live ? "Somebody's" : "Your"} ${data.year}`}
      {live && props.verified ? <BlueCheck /> : null}
    </>
  );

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

function BlueCheck() {
  return (
    <svg className="check" viewBox="0 0 24 24" role="img" aria-label="Verified on GitHub">
      <path fill="#1d9bf0" d="M12 1l2.900 2.200 3.600-.300 1 3.500 3.100 1.900L21.300 12l1.300 3.700-3.100 1.900-1 3.500-3.600-.300L12 23l-2.900-2.200-3.600.300-1-3.500-3.100-1.900L2.700 12 1.400 8.300l3.100-1.900 1-3.500 3.600.300z" />
      <path fill="none" stroke="#fff" strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round" d="M7.500 12.300l3 3 6-6.300" />
    </svg>
  );
}

const SOCIALS: Record<PromoLink["platform"], { label: string; icon: string }> = {
  x: { label: "X", icon: "M18.901 1.153h3.680l-8.040 9.190L24 22.846h-7.406l-5.800-7.584-6.638 7.584H.474l8.600-9.830L0 1.154h7.594l5.243 6.932ZM17.610 20.644h2.039L6.486 3.240H4.298Z" },
  github: { label: "GitHub", icon: "M12 .297c-6.630 0-12 5.373-12 12 0 5.303 3.438 9.800 8.205 11.385.600.113.820-.258.820-.577 0-.285-.010-1.040-.015-2.040-3.338.724-4.042-1.610-4.042-1.610C4.422 18.070 3.633 17.700 3.633 17.700c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.070 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.760-1.605-2.665-.300-5.466-1.332-5.466-5.930 0-1.310.465-2.380 1.235-3.220-.135-.303-.540-1.523.105-3.176 0 0 1.005-.322 3.300 1.230.960-.267 1.980-.399 3-.405 1.020.006 2.040.138 3 .405 2.280-1.552 3.285-1.230 3.285-1.230.645 1.653.240 2.873.120 3.176.765.840 1.230 1.910 1.230 3.220 0 4.610-2.805 5.625-5.475 5.920.420.360.810 1.096.810 2.220 0 1.606-.015 2.896-.015 3.286 0 .315.210.690.825.570C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" },
  linkedin: { label: "LinkedIn", icon: "M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.900 1.637-1.850 3.370-1.850 3.601 0 4.267 2.370 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125zM7.119 20.452H3.555V9h3.564zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.200 24 24 23.227 24 22.271V1.729C24 .774 23.200 0 22.222 0z" },
  producthunt: { label: "Product Hunt", icon: "M13.604 8.400h-3.405V12h3.405a1.800 1.800 0 0 0 0-3.600ZM12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24Zm1.604 14.400h-3.405V18H7.801V6h5.804a4.200 4.200 0 0 1 0 8.400Z" },
  website: { label: "Website", icon: "M10.600 13.400a1 1 0 0 1 0-1.400l3.500-3.500a1 1 0 0 1 1.400 1.400L12 13.400a1 1 0 0 1-1.400 0ZM11 17.800l-1.600 1.600a3.400 3.400 0 0 1-4.800-4.800l3.200-3.200a1.200 1.200 0 0 0-1.700-1.700l-3.200 3.200a5.800 5.800 0 0 0 8.200 8.200l1.600-1.600a1.200 1.200 0 0 0-1.700-1.700ZM21.100 2.900a5.800 5.800 0 0 0-8.200 0l-1.600 1.600A1.200 1.200 0 0 0 13 6.200l1.600-1.600a3.400 3.400 0 0 1 4.800 4.800l-3.200 3.200a1.200 1.200 0 0 0 1.700 1.700l3.200-3.200a5.800 5.800 0 0 0 0-8.200Z" },
};

/** "@ada" for a profile. A website, or an address with no name in it, goes by its domain. */
function handle({ platform, url }: PromoLink): string {
  const { hostname, pathname } = new URL(url);
  const last = pathname.split("/").filter(Boolean).pop();
  return platform === "website" || !last ? hostname.replace(/^www\./, "") : `@${last.replace(/^@/, "")}`;
}

function Socials({ links }: { links: PromoLink[] }) {
  if (links.length === 0) return null;
  return (
    <ul className="finale__socials">
      {links.map((link) => (
        <li key={link.url}>
          <a href={link.url} target="_blank" rel="noopener nofollow ugc" aria-label={`${SOCIALS[link.platform].label}: ${handle(link)}`}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d={SOCIALS[link.platform].icon} />
            </svg>
            {handle(link)}
          </a>
        </li>
      ))}
    </ul>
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
      sound.sfx("error");
      field.current?.focus();
      if (field.current) gsap.fromTo(field.current, { x: 0 }, { keyframes: { x: [0, -12, 10, -7, 4, 0] }, duration: 0.4 });
      return;
    }
    setError(null);
    setBusy(visibility);
    sound.sfx("click");
    const problem = await onPublish(visibility);
    if (problem) {
      sound.sfx("error");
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
          sound.sfx("good");
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setCopied(false), 2200);
        },
        () => window.prompt("Copy this link", text),
      );
    },
  ];
}

const tweet = (text: string) => `https://x.com/intent/tweet?text=${encodeURIComponent(text)}`;

function OwnerSide({ words, live, links, verified, payload, onVisibility, onDelete, onReplay }: FinaleProps & { live: LiveRecap; words: FinaleWords }) {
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
      <Socials links={links} />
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
      <p className="finale__small finale__small--stack">
        <button type="button" onClick={onReplay}>
          Replay
        </button>
        <Go href="/" color="#ffffff" prefetch={false}>
          {words.see}
        </Go>
        {verified ? null : (
          <a href={`/api/auth/github/start?slug=${encodeURIComponent(live.slug)}&token=${encodeURIComponent(live.ownerKey ?? "")}`} rel="noreferrer">
            Get the blue check
          </a>
        )}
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

function VisitorSide({ words, live, links, name, data, onReplay }: FinaleProps & { live: LiveRecap; words: FinaleWords }) {
  const [copied, copy] = useCopied();
  const [reported, setReported] = useState(false);
  return (
    <>
      <h2 className="line">{words.visitor}</h2>
      <Socials links={links} />
      <Command />
      <p className="finale__small finale__small--stack">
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
