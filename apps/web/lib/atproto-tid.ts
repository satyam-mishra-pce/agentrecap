import { randomInt } from "node:crypto";
import { COLLECTIONS, type AtpPublicRecapRecord } from "./atproto-types";

const BASE32_SORTABLE = "234567abcdefghijklmnopqrstuvwxyz";
const TID_LENGTH = 13;
const CLOCK_ID_BITS = 10n;
const CLOCK_ID_MASK = (1n << CLOCK_ID_BITS) - 1n;

// Random 10-bit clock ID per process instance (0..1023)
const PROCESS_CLOCK_ID = BigInt(randomInt(0, 1024)) & CLOCK_ID_MASK;
let lastTimestampUs = 0n;

function encodeBase32Sortable(value: bigint, length = TID_LENGTH): string {
  const chars = new Array<string>(length);
  let remaining = value;
  for (let i = length - 1; i >= 0; i--) {
    chars[i] = BASE32_SORTABLE[Number(remaining & 31n)];
    remaining >>= 5n;
  }
  return chars.join("");
}

/**
 * Generates a strictly monotonic, RFC-compliant 13-character ATProto TID.
 * Top bit is 0, followed by 53-bit microsecond Unix timestamp and 10-bit clock ID.
 */
export function nextTid(nowMs?: number): string {
  const candidateUs = BigInt(nowMs ?? Date.now()) * 1000n;
  if (candidateUs > lastTimestampUs) {
    lastTimestampUs = candidateUs;
  } else {
    lastTimestampUs += 1n;
  }

  // Mask timestamp to 53 bits so top bit (bit 63) is always 0
  const ts53 = lastTimestampUs & ((1n << 53n) - 1n);
  const tidInt = (ts53 << CLOCK_ID_BITS) | PROCESS_CLOCK_ID;
  return encodeBase32Sortable(tidInt, TID_LENGTH);
}

/**
 * Zero-pads a non-negative integer to a fixed ASCII width, clamped to [0, 10^width - 1].
 * Guarantees ASCII lexicographical sorting matches numerical ordering.
 */
export function padInt(n: number, width: number): string {
  const safeWidth = Math.max(1, Math.min(15, Math.floor(width)));
  const maxVal = 10 ** safeWidth - 1;
  const floored = Number.isFinite(n) ? Math.floor(n) : 0;
  const clamped = Math.max(0, Math.min(maxVal, floored));
  return String(clamped).padStart(safeWidth, "0");
}

export interface RankEntrySpec {
  collection:
    | typeof COLLECTIONS.rankTokens
    | typeof COLLECTIONS.rankCurses
    | typeof COLLECTIONS.rankPolite
    | typeof COLLECTIONS.rankHarnesses
    | typeof COLLECTIONS.rankStreak
    | typeof COLLECTIONS.rankNightOwl;
  rkey: string;
}

export interface RankFloors {
  tokens?: number;
  curses?: number;
  polite?: number;
  harnesses?: number;
  streak?: number;
  nightOwl?: number;
}

function readEnvFloor(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback;
}

export type RankMetricSource = Pick<
  AtpPublicRecapRecord,
  | "isPlausible"
  | "totalTokens"
  | "curseCount"
  | "politeCount"
  | "harnessCount"
  | "sameRepoSwitches"
  | "longestStreak"
  | "nightOwlPct"
  | "totalPrompts"
>;

/**
 * Pure deterministic mapper from immutable recap metrics + TID to its zero-padded
 * lexicographical `dev.agentrecap.rank.*` record keys.
 */
export function computeRankEntries(
  record: RankMetricSource,
  tid: string,
  options?: { ignorePlausible?: boolean; ignoreFloors?: boolean; floors?: RankFloors },
): RankEntrySpec[] {
  if (!options?.ignorePlausible && !record.isPlausible) {
    return [];
  }

  const fTokens = options?.ignoreFloors
    ? 0
    : (options?.floors?.tokens ?? readEnvFloor("RANK_FLOOR_TOKENS", 1));
  const fCurses = options?.ignoreFloors
    ? 0
    : (options?.floors?.curses ?? readEnvFloor("RANK_FLOOR_CURSES", 1));
  const fPolite = options?.ignoreFloors
    ? 0
    : (options?.floors?.polite ?? readEnvFloor("RANK_FLOOR_POLITE", 1));
  const fHarnesses = options?.ignoreFloors
    ? 0
    : (options?.floors?.harnesses ?? readEnvFloor("RANK_FLOOR_HARNESSES", 1));
  const fStreak = options?.ignoreFloors
    ? 0
    : (options?.floors?.streak ?? readEnvFloor("RANK_FLOOR_STREAK", 1));
  const fNightOwl = options?.ignoreFloors
    ? 0
    : (options?.floors?.nightOwl ?? readEnvFloor("RANK_FLOOR_NIGHTOWL", 1));

  const entries: RankEntrySpec[] = [];

  if (options?.ignoreFloors || record.totalTokens >= fTokens) {
    entries.push({
      collection: COLLECTIONS.rankTokens,
      rkey: `${padInt(record.totalTokens, 15)}-${tid}`,
    });
  }
  if (options?.ignoreFloors || record.curseCount >= fCurses) {
    entries.push({
      collection: COLLECTIONS.rankCurses,
      rkey: `${padInt(record.curseCount, 8)}-${tid}`,
    });
  }
  if (options?.ignoreFloors || record.politeCount >= fPolite) {
    entries.push({
      collection: COLLECTIONS.rankPolite,
      rkey: `${padInt(record.politeCount, 8)}-${tid}`,
    });
  }
  if (options?.ignoreFloors || record.harnessCount >= fHarnesses) {
    entries.push({
      collection: COLLECTIONS.rankHarnesses,
      rkey: `${padInt(record.harnessCount, 2)}-${padInt(record.sameRepoSwitches, 6)}-${tid}`,
    });
  }
  if (options?.ignoreFloors || record.longestStreak >= fStreak) {
    entries.push({
      collection: COLLECTIONS.rankStreak,
      rkey: `${padInt(record.longestStreak, 4)}-${tid}`,
    });
  }
  if (options?.ignoreFloors || record.nightOwlPct >= fNightOwl) {
    entries.push({
      collection: COLLECTIONS.rankNightOwl,
      rkey: `${padInt(record.nightOwlPct, 3)}-${padInt(record.totalPrompts, 8)}-${tid}`,
    });
  }

  return entries;
}
