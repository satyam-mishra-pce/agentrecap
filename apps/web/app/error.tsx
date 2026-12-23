"use client";

import { Actor } from "@/components/Actor";
import { AGENT } from "@/lib/cast";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="waiting">
      <div className="waiting__agent">
        <Actor member={AGENT} mood="shut" legs />
      </div>
      <h1 className="line">It fell asleep.</h1>
      <button type="button" className="key key--big" onClick={reset}>
        Wake it up
      </button>
    </main>
  );
}
