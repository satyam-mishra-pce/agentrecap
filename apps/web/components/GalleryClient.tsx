"use client";

import { useEffect, useRef, useState } from "react";
import {
  ARCHETYPES,
  HARNESS_IDS,
  HARNESS_META,
  type GallerySort,
  type GalleryRecapCard,
} from "@agentrecap/shared";
import { RecapCardPreview } from "./RecapCardPreview";

const SORT_OPTIONS: Array<{ key: GallerySort; label: string }> = [
  { key: "featured", label: "Featured" },
  { key: "recent", label: "Newest" },
  { key: "tokens", label: "Most Tokens" },
  { key: "curses", label: "Most Curses" },
  { key: "polite", label: "Most Polite" },
  { key: "harnesses", label: "Poly-Agentic" },
  { key: "streak", label: "Longest Streak" },
];

export function GalleryClient({
  initialItems,
  initialNextCursor,
}: {
  initialItems: GalleryRecapCard[];
  initialNextCursor: string | null;
}) {
  const [items, setItems] = useState<GalleryRecapCard[]>(initialItems);
  const [sort, setSort] = useState<GallerySort>("featured");
  const [harness, setHarness] = useState<string>("");
  const [archetype, setArchetype] = useState<string>("");
  const [hasQuote, setHasQuote] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor);
  const [loading, setLoading] = useState(false);
  const didMountRef = useRef(false);

  async function fetchFeed(cursor: string | null, append: boolean) {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ sort, limit: "24" });
      if (cursor) qs.set("cursor", cursor);
      if (harness) qs.set("harness", harness);
      if (archetype) qs.set("archetype", archetype);
      if (hasQuote) qs.set("hasQuote", "1");
      if (verifiedOnly) qs.set("verified", "1");

      const res = await fetch(`/api/recaps?${qs.toString()}`);
      const data = (await res.json()) as {
        items?: GalleryRecapCard[];
        nextCursor?: string | null;
      };
      const fetched = data.items ?? [];
      setItems((prev) => (append ? [...prev, ...fetched] : fetched));
      setNextCursor(data.nextCursor ?? null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    void fetchFeed(null, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sort, harness, archetype, hasQuote, verifiedOnly]);

  return (
    <div>
      <div className="card">
        <div className="row" style={{ marginBottom: 10 }}>
          {SORT_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              className={`btn ${sort === opt.key ? "" : "btn-secondary"}`}
              onClick={() => setSort(opt.key)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="row">
          <select
            className="select"
            value={harness}
            onChange={(e) => setHarness(e.target.value)}
          >
            <option value="">All Harnesses</option>
            {HARNESS_IDS.map((hid) => (
              <option key={hid} value={hid}>
                {HARNESS_META[hid].displayName}
              </option>
            ))}
          </select>

          <select
            className="select"
            value={archetype}
            onChange={(e) => setArchetype(e.target.value)}
          >
            <option value="">All Archetypes</option>
            {Object.values(ARCHETYPES).map((a) => (
              <option key={a.id} value={a.id}>
                {a.title}
              </option>
            ))}
          </select>

          <label className="row" style={{ gap: 6 }}>
            <input
              type="checkbox"
              checked={hasQuote}
              onChange={(e) => setHasQuote(e.target.checked)}
            />
            <span>With Crashout Quote</span>
          </label>

          <label className="row" style={{ gap: 6 }}>
            <input
              type="checkbox"
              checked={verifiedOnly}
              onChange={(e) => setVerifiedOnly(e.target.checked)}
            />
            <span>Verified GitHub Only ✓</span>
          </label>
        </div>
      </div>

      {loading && items.length === 0 ? (
        <p className="muted">Loading public recaps...</p>
      ) : items.length === 0 ? (
        <div className="card">
          <p style={{ margin: 0 }}>
            No public recaps match these filters yet. Be the first: run{" "}
            <code>npx agentrecap-cli</code>!
          </p>
        </div>
      ) : (
        <div className="grid-2">
          {items.map((card) => (
            <RecapCardPreview key={card.slug} card={card} />
          ))}
        </div>
      )}

      {nextCursor !== null ? (
        <div style={{ marginTop: 16 }}>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={loading}
            onClick={() => fetchFeed(nextCursor, true)}
          >
            {loading ? "Loading..." : "Load More"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
