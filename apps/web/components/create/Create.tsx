"use client";

import type { Handoff } from "@agentrecap/shared";
import { useEffect, useState } from "react";
import { Actor } from "@/components/Actor";
import { Command } from "@/components/home/Command";
import { HANDOFF_KEY, Show } from "@/components/show/Show";
import { Go } from "@/components/stage/Stage";
import { AGENT } from "@/lib/cast";
import { readHandoff } from "@/lib/handoff";

type State = { at: "reading" } | { at: "nothing"; cut: boolean } | { at: "show"; handoff: Handoff };

/**
 * Where the terminal drops you. The recap arrives in the URL fragment, gets lifted out of
 * the address bar, and starts playing. There is nothing to fill in.
 */
export function Create() {
  const [state, setState] = useState<State>({ at: "reading" });

  useEffect(() => {
    let live = true;
    const take = async () => {
      // Publishing rewrites the address to /r/<slug> in place. Coming back to that entry later
      // lands on this component with nothing to play, so ask the server for the real page.
      if (window.location.pathname !== "/create") {
        window.location.reload();
        return;
      }
      const fresh = window.location.hash.slice(1);
      let packed = fresh;
      try {
        if (fresh) window.sessionStorage.setItem(HANDOFF_KEY, fresh);
        else packed = window.sessionStorage.getItem(HANDOFF_KEY) ?? "";
      } catch {
        // No storage: a refresh will need the link again.
      }
      if (fresh) window.history.replaceState(null, "", window.location.pathname);
      const handoff = packed ? await readHandoff(packed) : null;
      if (!live) return;
      setState(handoff ? { at: "show", handoff } : { at: "nothing", cut: Boolean(packed) });
    };
    void take();
    window.addEventListener("hashchange", take);
    return () => {
      live = false;
      window.removeEventListener("hashchange", take);
    };
  }, []);

  if (state.at === "show") {
    const { handoff } = state;
    return (
      <Show
        key={handoff.payload.generatedAt}
        payload={handoff.payload}
        name={handoff.name}
        draft={{ quote: handoff.quotes[0] ?? null, cliVersion: handoff.cli }}
      />
    );
  }

  return (
    <main className="waiting">
      {state.at === "nothing" ? (
        <>
          <Go href="/" color="#ffffff" className="mark waiting__mark" aria-label="AgentRecap, home">
            <Actor member={AGENT} />
          </Go>
          <div className="waiting__agent">
            <Actor member={AGENT} mood="drowsy" legs />
          </div>
          <h1 className="line">{state.cut ? "That one got cut off." : "Nothing to show yet."}</h1>
          <Command />
        </>
      ) : null}
    </main>
  );
}
