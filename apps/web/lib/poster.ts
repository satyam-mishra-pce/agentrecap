import type { CastMember } from "./cast";
import type { Pick } from "./mix";

/** Numbers the poster on screen and the share image both need. All lengths are shares of the poster's width. */

/** Every poster is printed on one of the character's own papers. The sideways one takes the second. */
export function posterPaper(member: CastMember, pick: Pick): [string, string] {
  return (pick === 2 ? member.paper[1] : undefined) ?? member.paper[0]!;
}

/** How large the face is on the close-up, and how far up it goes for the eyes to land at the same height. */
export const CLOSE = 1.44;
export function closeUpTop(member: CastMember, eyeLine = 0.37): number {
  const y = (member.eyes[0].y + member.eyes[1].y) / 2;
  return eyeLine - (y / 240) * CLOSE;
}

/** Most figures are figures. Now and then one is the name of a tool, and has to be set smaller to fit its column. */
export const figureScale = (value: string): number => (/\d/.test(value) ? 1 : Math.min(1, 6 / value.length));
