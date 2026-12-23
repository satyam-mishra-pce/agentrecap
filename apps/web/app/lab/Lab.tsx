"use client";

import type { HighlightQuote, RecapPayloadV1 } from "@agentrecap/shared";
import { useEffect, useState } from "react";
import { Show } from "@/components/show/Show";
import { useStage } from "@/components/stage/Stage";
import { castFor } from "@/lib/cast";
import type { Mix, SlideId } from "@/lib/mix";

interface LabProps {
  payload: RecapPayloadV1;
  name: string | null;
  quote: HighlightQuote | null;
  draft: boolean;
  mix: Mix;
  only?: SlideId;
  stopAt?: number;
  /** Start from a stand-in for a wall poster, to watch it hand its character over. */
  poster?: string;
}

export function Lab({ payload, name, quote, draft, mix, only, stopAt, poster }: LabProps) {
  // A visitor's page is rendered on the server, a draft never is. Same here, so mismatches show up.
  const [ready, setReady] = useState(!draft && (!only || only === "title"));
  const [rehearsal] = useState({ mix, only, stopAt });
  const stage = useStage();

  useEffect(() => {
    setReady(true);
    const real = window.fetch;
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      return new URL(url, window.location.href).pathname.startsWith("/api/") ? Promise.resolve(Response.json({ ok: true })) : real(input, init);
    };
    return () => {
      window.fetch = real;
    };
  }, []);

  if (poster) {
    const member = castFor(poster);
    // The second pair, so a take that ignores the poster's colours gives itself away.
    const [bg, ink] = member.paper[1] ?? member.paper[0]!;
    return (
      <button
        type="button"
        style={{ position: "fixed", left: "12vw", top: "20dvh", width: 220, height: 275, borderRadius: 19, background: bg, color: ink, fontSize: 24, fontWeight: 900 }}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const next = new URLSearchParams(window.location.search);
          next.delete("poster");
          stage.open(`/lab?${next}`, { slug: "lab", bg, ink, member, rect: { x: r.x, y: r.y, w: r.width, h: r.height } });
        }}
      >
        Open the poster
      </button>
    );
  }
  if (!ready) return null;
  return (
    <Show
      payload={payload}
      name={name}
      live={draft ? undefined : { slug: "lab", url: "https://agentrecap.vercel.app/r/lab", visibility: "public" }}
      links={[{ platform: "github", url: "https://github.com/satyam-mishra-pce" }, { platform: "x", url: "https://x.com/satyam" }, { platform: "linkedin", url: "https://www.linkedin.com/in/satyam/" }, { platform: "producthunt", url: "https://www.producthunt.com/@satyam" }, { platform: "website", url: "https://satyam.blr" }]}
      verified
      draft={draft ? { quote, cliVersion: "lab" } : undefined}
      rehearsal={rehearsal}
    />
  );
}
