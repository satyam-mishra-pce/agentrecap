import { unstable_cache } from "next/cache";
import type {
  GalleryRecapCard,
  GlobalStatsResponse,
  HighlightQuote,
  HydratedRecapResponse,
  PromoLink,
  RecapPercentiles,
  RecapPayloadV1,
} from "@agentrecap/shared";
import type {
  AtpGalleryCardRecord,
  AtpPublicRecapRecord,
  UnlistedRecapEnvelope,
} from "./atproto-types";
import { getSupabaseAdmin } from "./supabase";

export interface GlobalStatsDbRow {
  year: number;
  total_recaps: number;
  public_recaps: number;
  total_prompts: number;
  total_sessions: number;
  total_tokens: number;
  total_curses: number;
  total_polite: number;
  harness_totals: Record<string, number> | null;
  token_buckets: Record<string, number> | null;
  curse_buckets: Record<string, number> | null;
  prompt_buckets: Record<string, number> | null;
  updated_at: string;
}

/**
 * Maps a numeric metric into a compact log2 bucket key ("0", "1", ... "40")
 * for O(1) percentile computation without table scans.
 */
export function toLogBucket(value: number): string {
  const n = Math.max(0, Math.floor(value));
  if (n === 0) return "0";
  return String(Math.min(40, Math.floor(Math.log2(n)) + 1));
}

export function computeTopPct(
  buckets: Record<string, number> | null | undefined,
  value: number,
): number | undefined {
  if (!buckets) return undefined;
  const targetBucket = Number(toLogBucket(value));
  let total = 0;
  let strictlyHigher = 0;
  let sameBucket = 0;

  for (const [k, rawCount] of Object.entries(buckets)) {
    const count = Number(rawCount) || 0;
    if (count <= 0) continue;
    total += count;
    const b = Number(k);
    if (b > targetBucket) strictlyHigher += count;
    else if (b === targetBucket) sameBucket += count;
  }

  if (total === 0) return undefined;
  const rankFraction = (strictlyHigher + sameBucket * 0.5) / total;
  return Math.max(1, Math.min(99, Math.round(rankFraction * 100)));
}

export function computePercentiles(
  payload: RecapPayloadV1,
  stats: GlobalStatsDbRow | null,
): RecapPercentiles {
  const sampleSize = Number(stats?.total_recaps ?? 0);
  if (!stats || sampleSize < 50) {
    return { sampleSize };
  }
  return {
    sampleSize,
    tokensTopPct: computeTopPct(stats.token_buckets, payload.totals.totalTokens),
    cursesTopPct: computeTopPct(stats.curse_buckets, payload.behavior.curseCount),
    promptsTopPct: computeTopPct(stats.prompt_buckets, payload.totals.prompts),
  };
}

async function fetchGlobalStatsRowUncached(year: number): Promise<GlobalStatsDbRow | null> {
  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("agentrecap_global_stats")
    .select("*")
    .eq("year", year)
    .maybeSingle();
  return (data as GlobalStatsDbRow | null) ?? null;
}

export async function fetchGlobalStatsRow(year = 2026): Promise<GlobalStatsDbRow | null> {
  try {
    const runner = unstable_cache(
      () => fetchGlobalStatsRowUncached(year),
      ["ar-stats", String(year)],
      { revalidate: 60, tags: [`stats:${year}`] },
    );
    return await runner();
  } catch {
    // Fallback when invoked outside Next.js request/cache context (e.g. unit tests)
    return fetchGlobalStatsRowUncached(year);
  }
}

export function toGlobalStatsResponse(
  row: GlobalStatsDbRow | null,
  year = 2026,
): GlobalStatsResponse {
  return {
    year: row?.year ?? year,
    totalRecaps: Number(row?.total_recaps ?? 0),
    publicRecaps: Number(row?.public_recaps ?? 0),
    totalPrompts: Number(row?.total_prompts ?? 0),
    totalSessions: Number(row?.total_sessions ?? 0),
    totalTokens: Number(row?.total_tokens ?? 0),
    totalCurses: Number(row?.total_curses ?? 0),
    totalPolite: Number(row?.total_polite ?? 0),
    harnessTotals: row?.harness_totals ?? {},
    updatedAt: row?.updated_at ?? new Date().toISOString(),
  };
}

function safeParseJson<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function hydratePublicRecapRecord(
  slug: string,
  record: AtpPublicRecapRecord,
  stats: GlobalStatsDbRow | null,
): HydratedRecapResponse {
  const payload = JSON.parse(record.payloadJson) as RecapPayloadV1;
  const promoLinks = safeParseJson<PromoLink[]>(record.promoLinksJson, []);
  return {
    slug,
    visibility: "public",
    createdAt: record.createdAt,
    display: {
      displayName: record.displayName || null,
      githubVerified: Boolean(record.githubVerified),
      githubUsername: record.githubVerified ? (record.githubUsername ?? null) : null,
      githubAvatarUrl: record.githubVerified ? (record.githubAvatarUrl ?? null) : null,
      promoLinks: Array.isArray(promoLinks) ? promoLinks : [],
    },
    payload,
    percentiles: computePercentiles(payload, stats),
  };
}

export function hydrateUnlistedEnvelope(
  slug: string,
  envelope: UnlistedRecapEnvelope,
  stats: GlobalStatsDbRow | null,
): HydratedRecapResponse {
  return {
    slug,
    visibility: "unlisted",
    createdAt: envelope.createdAt,
    display: {
      displayName: envelope.displayName,
      githubVerified: Boolean(envelope.githubVerified),
      githubUsername: envelope.githubVerified ? envelope.githubUsername : null,
      githubAvatarUrl: envelope.githubVerified ? envelope.githubAvatarUrl : null,
      promoLinks: Array.isArray(envelope.promoLinks) ? envelope.promoLinks : [],
    },
    payload: envelope.payload,
    percentiles: computePercentiles(envelope.payload, stats),
  };
}

export function mapPublicRecordToGalleryCard(
  slug: string,
  record: AtpPublicRecapRecord,
): GalleryRecapCard {
  const promoLinks = safeParseJson<PromoLink[]>(record.promoLinksJson, []);
  const highlightQuote = record.highlightQuoteJson
    ? safeParseJson<HighlightQuote | undefined>(record.highlightQuoteJson, undefined)
    : undefined;

  return {
    slug,
    createdAt: record.createdAt,
    isFeatured: Boolean(record.isFeatured),
    display: {
      displayName: record.displayName || null,
      githubVerified: Boolean(record.githubVerified),
      githubUsername: record.githubVerified ? (record.githubUsername ?? null) : null,
      githubAvatarUrl: record.githubVerified ? (record.githubAvatarUrl ?? null) : null,
      promoLinks: Array.isArray(promoLinks) ? promoLinks : [],
    },
    archetypeId: record.archetypeId,
    agiVerdictId: record.agiVerdictId,
    primaryHarness: record.primaryHarness,
    harnessIds: Array.isArray(record.harnessIds) ? record.harnessIds : [],
    harnessCount: Number(record.harnessCount ?? 0),
    totalPrompts: Number(record.totalPrompts ?? 0),
    totalSessions: Number(record.totalSessions ?? 0),
    totalTokens: Number(record.totalTokens ?? 0),
    estimatedUsd: Number(record.estimatedUsdCents ?? 0) / 100,
    curseCount: Number(record.curseCount ?? 0),
    politeCount: Number(record.politeCount ?? 0),
    apologyCount: Number(record.apologyCount ?? 0),
    sameRepoSwitches: Number(record.sameRepoSwitches ?? 0),
    longestStreak: Number(record.longestStreak ?? 0),
    nightOwlPct: Number(record.nightOwlPct ?? 0),
    hasQuote: Boolean(record.hasQuote),
    badgeIds: Array.isArray(record.badgeIds) ? record.badgeIds : [],
    highlightQuote,
  };
}

export function mapAtpGalleryCard(record: AtpGalleryCardRecord): GalleryRecapCard {
  const promoLinks = safeParseJson<PromoLink[]>(record.promoLinksJson, []);
  const highlightQuote = record.highlightQuoteJson
    ? safeParseJson<HighlightQuote | undefined>(record.highlightQuoteJson, undefined)
    : undefined;

  return {
    slug: record.slug,
    createdAt: record.createdAt,
    isFeatured: Boolean(record.isFeatured),
    display: {
      displayName: record.displayName || null,
      githubVerified: Boolean(record.githubVerified),
      githubUsername: record.githubVerified ? (record.githubUsername ?? null) : null,
      githubAvatarUrl: record.githubVerified ? (record.githubAvatarUrl ?? null) : null,
      promoLinks: Array.isArray(promoLinks) ? promoLinks : [],
    },
    archetypeId: record.archetypeId,
    agiVerdictId: record.agiVerdictId,
    primaryHarness: record.primaryHarness,
    harnessIds: Array.isArray(record.harnessIds) ? record.harnessIds : [],
    harnessCount: Number(record.harnessCount ?? 0),
    totalPrompts: Number(record.totalPrompts ?? 0),
    totalSessions: Number(record.totalSessions ?? 0),
    totalTokens: Number(record.totalTokens ?? 0),
    estimatedUsd: Number(record.estimatedUsdCents ?? 0) / 100,
    curseCount: Number(record.curseCount ?? 0),
    politeCount: Number(record.politeCount ?? 0),
    apologyCount: Number(record.apologyCount ?? 0),
    sameRepoSwitches: Number(record.sameRepoSwitches ?? 0),
    longestStreak: Number(record.longestStreak ?? 0),
    nightOwlPct: Number(record.nightOwlPct ?? 0),
    hasQuote: Boolean(record.hasQuote),
    badgeIds: Array.isArray(record.badgeIds) ? record.badgeIds : [],
    highlightQuote,
  };
}
