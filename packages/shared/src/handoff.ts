import { z } from "zod";
import { recapPayloadV1Schema } from "./schema.js";
import { QUOTE_CATEGORIES, HARNESS_IDS, type HighlightQuote, type RecapPayloadV1 } from "./types.js";

/**
 * What the CLI hands to the browser: `/create#<deflated, base64url JSON>`.
 * It travels in the URL fragment, which browsers never send to a server, so opening the
 * page uploads nothing.
 */
export interface Handoff {
  v: 1;
  cli: string;
  /** Best guess at a display name, from the local git config. */
  name: string | null;
  /** Scrubbed candidates, best first. None is part of the payload until its owner keeps it. */
  quotes: HighlightQuote[];
  payload: RecapPayloadV1;
}

const quoteSchema = z.object({
  text: z.string().trim().min(1).max(180),
  harness: z.enum(HARNESS_IDS),
  hour: z.number().int().min(0).max(23),
  month: z.number().int().min(0).max(11),
  category: z.enum(QUOTE_CATEGORIES),
});

const handoffSchema = z.object({
  v: z.literal(1),
  cli: z.string().min(1).max(32),
  name: z.string().trim().max(40).nullable(),
  quotes: z.array(quoteSchema).max(8),
  payload: recapPayloadV1Schema,
});

export function parseHandoff(json: string): Handoff | null {
  try {
    const parsed = handoffSchema.safeParse(JSON.parse(json));
    return parsed.success ? (parsed.data as Handoff) : null;
  } catch {
    return null;
  }
}
