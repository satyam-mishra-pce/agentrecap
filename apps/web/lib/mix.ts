import type { RecapPayloadV1 } from "@agentrecap/shared";

/** Every scene exists in three takes. A mix says which one of each a recap gets. */
export type Pick = 0 | 1 | 2;
export type SlideId = "title" | "intake" | "damage" | "affair" | "voice" | "trust" | "hours" | "manners" | "exhibit" | "bill" | "report" | "finale";
export type Mix = Record<SlideId, Pick>;

export const SLIDES: readonly SlideId[] = ["title", "intake", "damage", "affair", "voice", "trust", "hours", "manners", "exhibit", "bill", "report", "finale"];

const mixOf = (pick: (id: SlideId) => Pick) => Object.fromEntries(SLIDES.map((id) => [id, pick(id)])) as Mix;

/** The original take of everything. */
export const FIRST_MIX: Mix = mixOf(() => 0);

/** FNV-1a with a final stir, because neighbouring inputs have to land far apart. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * The same recap always gets the same mix, before and after it is published. The server works out
 * the archetype again on the way in and the quote is optional, so neither may count here.
 */
export function mixFor({ generatedAt, totals }: RecapPayloadV1): Mix {
  const recap = [generatedAt, totals.sessions, totals.prompts, totals.totalTokens, totals.activeDays].join("|");
  return mixOf((id) => (hash(`${id}|${recap}`) % 3) as Pick);
}
