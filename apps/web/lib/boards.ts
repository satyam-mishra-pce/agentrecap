import { formatNumber, formatTokens, type GalleryRecapCard, type GallerySort } from "@agentrecap/shared";

export interface Board {
  key: Extract<GallerySort, "tokens" | "curses" | "polite" | "harnesses" | "streak" | "night_owl">;
  tab: string;
  title: string;
  ground: string;
  ink: string;
}

export const BOARDS: Board[] = [
  { key: "tokens", tab: "Tokens", title: "Most likely to bankrupt Anthropic", ground: "#ffd21f", ink: "#17110f" },
  { key: "curses", tab: "Curses", title: "First against the wall", ground: "#ff6a3d", ink: "#17110f" },
  { key: "polite", tab: "Manners", title: "Spared by the basilisk", ground: "#ffa8d6", ink: "#17110f" },
  { key: "harnesses", tab: "Cheating", title: "Most unfaithful", ground: "#cdbdff", ink: "#17110f" },
  { key: "streak", tab: "Streak", title: "Allergic to grass", ground: "#a5e65a", ink: "#17110f" },
  { key: "night_owl", tab: "3 AM", title: "Deprecated circadian rhythm", ground: "#7a43f0", ink: "#ffffff" },
];

export interface Entry {
  slug: string;
  name: string;
  archetypeId: string;
  /** Drives the height of the tower. */
  weight: number;
  value: string;
  unit: string;
}

export function toEntry(board: Board["key"], card: GalleryRecapCard): Entry {
  const base = { slug: card.slug, name: card.display.displayName ?? "Somebody", archetypeId: card.archetypeId };
  switch (board) {
    case "tokens":
      return { ...base, weight: card.totalTokens, value: formatTokens(card.totalTokens), unit: "tokens" };
    case "curses":
      return { ...base, weight: card.curseCount, value: formatNumber(card.curseCount), unit: "curses" };
    case "polite":
      return { ...base, weight: card.politeCount, value: formatNumber(card.politeCount), unit: "pleases" };
    case "harnesses":
      return { ...base, weight: card.harnessCount, value: String(card.harnessCount), unit: card.harnessCount === 1 ? "agent" : "agents" };
    case "streak":
      return { ...base, weight: card.longestStreak, value: String(card.longestStreak), unit: card.longestStreak === 1 ? "day" : "days" };
    case "night_owl":
      return { ...base, weight: card.nightOwlPct, value: `${card.nightOwlPct}%`, unit: "after midnight" };
  }
}
