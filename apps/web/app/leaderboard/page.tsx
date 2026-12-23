import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Skyline } from "@/components/board/Skyline";
import { BOARDS, toEntry } from "@/lib/boards";
import { getCachedFeed } from "@/lib/recaps-store";

export const revalidate = 30;

export const metadata: Metadata = {
  title: "Leaderboard, AgentRecap",
  description: "Who burned the most tokens, swore the most, and slept the least with their coding agents in 2026.",
};

export default async function LeaderboardPage() {
  const boards = await Promise.all(
    BOARDS.map(async (board) => (await getCachedFeed(board.key, 15)).map((card) => toEntry(board.key, card))),
  );
  return (
    <Skyline boards={boards}>
      <Header at="leaderboard" />
    </Skyline>
  );
}
