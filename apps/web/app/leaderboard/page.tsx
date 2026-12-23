import type { Metadata } from "next";
import { LeaderboardClient } from "@/components/LeaderboardClient";
import { getCachedGalleryFeed } from "@/lib/recaps-store";

export const revalidate = 30;

export const metadata: Metadata = {
  title: "2026 Hall of Fame — AgentRecap Leaderboard",
  description: "Yearbook superlatives across tokens, curses, politeness, harness hopping, streaks, and 3 AM coding.",
};

export default async function LeaderboardPage() {
  const feed = await getCachedGalleryFeed({ sort: "tokens", limit: 25 }).catch(() => ({
    items: [],
    nextCursor: null,
  }));

  return (
    <div>
      <h1>2026 AI Coding Hall of Fame</h1>
      <p className="muted">
        Yearbook superlatives across public, plausibility-checked recaps.
      </p>
      <LeaderboardClient initialRows={feed.items} />
    </div>
  );
}
