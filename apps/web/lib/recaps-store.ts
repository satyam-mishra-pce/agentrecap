import { revalidatePath, revalidateTag, unstable_cache } from "next/cache";
import type {
  GallerySort,
  GalleryRecapCard,
  HydratedRecapResponse,
} from "@agentrecap/shared";
import { fetchRecord, listCollectionRecords } from "./atproto-read";
import {
  COLLECTIONS,
  type AtpGalleryCardRecord,
  type AtpPublicRecapRecord,
  type AtpUnlistedRecapRecord,
  type UnlistedRecapEnvelope,
} from "./atproto-types";
import {
  hydratePublicRecapRecord,
  hydrateUnlistedEnvelope,
  mapAtpGalleryCard,
  mapPublicRecordToGalleryCard,
  type GlobalStatsDbRow,
} from "./stats";
import { decryptUnlistedEnvelope, parseRecapSlug } from "./recap-crypto";

const MAX_FILTER_PAGES = 3;

export type LoadedRecapResult =
  | {
      kind: "public";
      slug: string;
      year: number;
      record: AtpPublicRecapRecord;
    }
  | {
      kind: "unlisted";
      slug: string;
      year: number;
      envelope: UnlistedRecapEnvelope;
    }
  | {
      kind: "moved";
      movedToSlug: string;
    };

async function runWithCache<T>(
  fn: () => Promise<T>,
  keyParts: string[],
  options: { revalidate: number; tags: string[] },
): Promise<T> {
  try {
    const cached = unstable_cache(fn, keyParts, options);
    return await cached();
  } catch (err) {
    // Graceful fallback outside Next.js incremental cache context (tests/scripts)
    if (
      err instanceof Error &&
      (err.message.includes("incrementalCache") || err.message.includes("static generation"))
    ) {
      return fn();
    }
    throw err;
  }
}

async function loadRecapBySlugUncached(slug: string): Promise<LoadedRecapResult | null> {
  const parsed = parseRecapSlug(slug);
  if (!parsed) return null;

  if (parsed.kind === "public") {
    const rec = await fetchRecord<AtpPublicRecapRecord>(COLLECTIONS.recap, parsed.rkey);
    if (!rec) return null;
    return {
      kind: "public",
      slug,
      year: rec.value.year,
      record: rec.value,
    };
  }

  const rec = await fetchRecord<AtpUnlistedRecapRecord>(COLLECTIONS.unlisted, parsed.rkey);
  if (!rec) return null;

  let envelope: UnlistedRecapEnvelope;
  try {
    envelope = decryptUnlistedEnvelope(parsed.rkey, parsed.keyBytes, rec.value);
  } catch {
    // Wrong key or tampered AAD/tag -> treat as not found
    return null;
  }

  if (envelope.movedToPublicSlug) {
    return {
      kind: "moved",
      movedToSlug: envelope.movedToPublicSlug,
    };
  }

  return {
    kind: "unlisted",
    slug,
    year: envelope.year,
    envelope,
  };
}

export async function getCachedRecapBySlug(slug: string): Promise<LoadedRecapResult | null> {
  if (!parseRecapSlug(slug)) return null;
  return runWithCache(() => loadRecapBySlugUncached(slug), ["ar-recap", slug], {
    revalidate: 3600,
    tags: [`recap:${slug}`],
  });
}

export function hydrateLoadedRecap(
  loaded: Exclude<LoadedRecapResult, { kind: "moved" }>,
  stats: GlobalStatsDbRow | null,
): HydratedRecapResponse {
  if (loaded.kind === "public") {
    return hydratePublicRecapRecord(loaded.slug, loaded.record, stats);
  }
  return hydrateUnlistedEnvelope(loaded.slug, loaded.envelope, stats);
}

export interface GalleryFeedParams {
  sort: GallerySort;
  harness?: string | null;
  archetype?: string | null;
  hasQuote?: boolean;
  verifiedOnly?: boolean;
  limit?: number;
  cursor?: string | null;
}

export interface GalleryFeedResult {
  items: GalleryRecapCard[];
  nextCursor: string | null;
}

function matchesFilters(
  card: GalleryRecapCard,
  filters: Pick<GalleryFeedParams, "harness" | "archetype" | "hasQuote" | "verifiedOnly">,
): boolean {
  if (filters.harness && !card.harnessIds.includes(filters.harness as never)) {
    return false;
  }
  if (filters.archetype && card.archetypeId !== filters.archetype) {
    return false;
  }
  if (filters.hasQuote && !card.hasQuote) {
    return false;
  }
  if (filters.verifiedOnly && !card.display.githubVerified) {
    return false;
  }
  return true;
}

function hasActiveFilters(
  params: Pick<GalleryFeedParams, "harness" | "archetype" | "hasQuote" | "verifiedOnly">,
): boolean {
  return Boolean(params.harness || params.archetype || params.hasQuote || params.verifiedOnly);
}

function collectionForSort(sort: GallerySort): string {
  switch (sort) {
    case "recent":
      return COLLECTIONS.recap;
    case "tokens":
      return COLLECTIONS.rankTokens;
    case "curses":
      return COLLECTIONS.rankCurses;
    case "polite":
      return COLLECTIONS.rankPolite;
    case "harnesses":
      return COLLECTIONS.rankHarnesses;
    case "streak":
      return COLLECTIONS.rankStreak;
    case "night_owl":
      return COLLECTIONS.rankNightOwl;
    case "featured":
    default:
      return COLLECTIONS.featured;
  }
}

async function scanCollectionFeed(options: {
  collection: string;
  limit: number;
  cursor?: string;
  filters: Pick<GalleryFeedParams, "harness" | "archetype" | "hasQuote" | "verifiedOnly">;
  skipSlugs?: Set<string>;
  skipFeatured?: boolean;
  maxPages?: number;
}): Promise<{ items: GalleryRecapCard[]; nextCursor: string | null; exhausted: boolean }> {
  const filtering =
    hasActiveFilters(options.filters) ||
    Boolean(options.skipFeatured) ||
    Boolean(options.skipSlugs && options.skipSlugs.size > 0);
  const maxPages = filtering ? (options.maxPages ?? MAX_FILTER_PAGES) : 1;

  const collected: GalleryRecapCard[] = [];
  let pageCursor = options.cursor;
  let lastConsumedRkey: string | null = null;
  let exhausted = false;

  for (let page = 0; page < maxPages; page++) {
    const batchLimit = filtering ? 100 : options.limit;
    const res = await listCollectionRecords<AtpPublicRecapRecord | AtpGalleryCardRecord>(
      options.collection,
      {
        limit: batchLimit,
        reverse: true,
        cursor: pageCursor,
      },
    );

    if (res.records.length === 0) {
      exhausted = true;
      lastConsumedRkey = null;
      break;
    }

    let stoppedEarly = false;
    for (let i = 0; i < res.records.length; i++) {
      const rec = res.records[i];
      lastConsumedRkey = rec.rkey;

      const card =
        options.collection === COLLECTIONS.recap
          ? mapPublicRecordToGalleryCard(rec.rkey, rec.value as AtpPublicRecapRecord)
          : mapAtpGalleryCard(rec.value as AtpGalleryCardRecord);

      if (options.skipSlugs?.has(card.slug)) continue;
      if (options.skipFeatured && card.isFeatured) continue;
      if (!matchesFilters(card, options.filters)) continue;

      collected.push(card);
      if (collected.length >= options.limit) {
        // If we haven't reached the end of this page OR the server has more pages, there's more to fetch
        if (i < res.records.length - 1 || Boolean(res.cursor)) {
          stoppedEarly = true;
        } else {
          exhausted = true;
        }
        break;
      }
    }

    if (stoppedEarly) {
      return {
        items: collected,
        nextCursor: lastConsumedRkey,
        exhausted: false,
      };
    }

    if (!res.cursor) {
      exhausted = true;
      break;
    }

    pageCursor = res.cursor;
    lastConsumedRkey = res.cursor;
  }

  return {
    items: collected,
    nextCursor: exhausted ? null : lastConsumedRkey,
    exhausted,
  };
}

async function fetchGalleryFeedUncached(params: GalleryFeedParams): Promise<GalleryFeedResult> {
  const limit = Math.min(50, Math.max(1, params.limit ?? 24));
  const filters = {
    harness: params.harness || null,
    archetype: params.archetype || null,
    hasQuote: Boolean(params.hasQuote),
    verifiedOnly: Boolean(params.verifiedOnly),
  };

  if (params.sort === "featured") {
    const rawCursor = params.cursor || null;

    // Continuing backfill from canonical recent recaps
    if (rawCursor && rawCursor.startsWith("r:")) {
      const recapCursor = rawCursor.slice(2) || undefined;
      const recapRes = await scanCollectionFeed({
        collection: COLLECTIONS.recap,
        limit,
        cursor: recapCursor,
        filters,
        skipFeatured: true,
      });
      return {
        items: recapRes.items,
        nextCursor: recapRes.nextCursor ? `r:${recapRes.nextCursor}` : null,
      };
    }

    const featuredCursor =
      rawCursor && rawCursor.startsWith("f:") ? rawCursor.slice(2) || undefined : rawCursor || undefined;
    const featuredRes = await scanCollectionFeed({
      collection: COLLECTIONS.featured,
      limit,
      cursor: featuredCursor,
      filters,
    });

    if (!featuredRes.exhausted && featuredRes.nextCursor) {
      return {
        items: featuredRes.items,
        nextCursor: `f:${featuredRes.nextCursor}`,
      };
    }

    // Featured collection exhausted — backfill remaining slots from canonical recent recaps
    const remaining = limit - featuredRes.items.length;
    if (remaining <= 0) {
      return {
        items: featuredRes.items,
        nextCursor: "r:",
      };
    }

    const seenSlugs = new Set(featuredRes.items.map((c) => c.slug));
    const backfillRes = await scanCollectionFeed({
      collection: COLLECTIONS.recap,
      limit: remaining,
      filters,
      skipSlugs: seenSlugs,
      skipFeatured: true,
    });

    return {
      items: [...featuredRes.items, ...backfillRes.items],
      nextCursor: backfillRes.nextCursor ? `r:${backfillRes.nextCursor}` : null,
    };
  }

  const collection = collectionForSort(params.sort);
  const res = await scanCollectionFeed({
    collection,
    limit,
    cursor: params.cursor || undefined,
    filters,
  });

  return {
    items: res.items,
    nextCursor: res.nextCursor,
  };
}

export async function getCachedGalleryFeed(
  params: GalleryFeedParams,
): Promise<GalleryFeedResult> {
  const key = [
    "ar-gallery",
    params.sort,
    params.harness || "",
    params.archetype || "",
    params.hasQuote ? "1" : "0",
    params.verifiedOnly ? "1" : "0",
    String(params.limit ?? 24),
    params.cursor || "",
  ];

  return runWithCache(() => fetchGalleryFeedUncached(params), key, {
    revalidate: 30,
    tags: ["gallery"],
  });
}

export async function getCachedFeaturedStrip(limit = 8): Promise<GalleryRecapCard[]> {
  const res = await runWithCache(
    () => fetchGalleryFeedUncached({ sort: "featured", limit }),
    ["ar-featured-strip", String(limit)],
    {
      revalidate: 60,
      tags: ["gallery"],
    },
  );
  return res.items;
}

export function revalidateRecapCaches(
  slug: string,
  options?: { touchGallery?: boolean },
): void {
  try {
    revalidateTag(`recap:${slug}`);
    revalidatePath(`/r/${slug}`);
    revalidatePath(`/api/og/${slug}`);

    if (options?.touchGallery) {
      revalidateTag("gallery");
      revalidatePath("/");
      revalidatePath("/gallery");
      revalidatePath("/leaderboard");
    }
  } catch {
    // Safe no-op outside Next.js request lifecycle
  }
}
