import { AGENT, type CastMember } from "@/lib/cast";

/** Somebody else's agent: a ball in its own colour, with eyes. */
export function headOf(color: string, id: string): CastMember {
  return {
    ...AGENT,
    id,
    body: `<circle cx="120" cy="120" r="118" fill="${color}"/>`,
    skin: color,
    eyes: [
      { x: 80, y: 98, r: 32 },
      { x: 160, y: 98, r: 32 },
    ],
  };
}

/** Ink or white, whichever reads on a colour. */
export function inkOn(color: string): string {
  const n = parseInt(color.slice(1), 16);
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 125 ? "#17110f" : "#ffffff";
}
