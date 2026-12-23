import type { Metadata } from "next";
import { GalleryClient } from "@/components/GalleryClient";
import { getCachedGalleryFeed } from "@/lib/recaps-store";

export const revalidate = 30;

export const metadata: Metadata = {
  title: "Public Gallery — AgentRecap 2026",
  description: "Browse public 2026 AI coding agent receipts, archetypes, and scrubbed crashouts.",
};

export default async function GalleryPage() {
  const feed = await getCachedGalleryFeed({ sort: "featured", limit: 24 }).catch(() => ({
    items: [],
    nextCursor: null,
  }));

  return (
    <div>
      <h1>Public Wall</h1>
      <p className="muted">
        Opt-in 2026 AgentRecap cards from developers across Claude Code, Codex, Antigravity, Pi,
        Cursor, and more.
      </p>
      <GalleryClient initialItems={feed.items} initialNextCursor={feed.nextCursor} />
    </div>
  );
}
