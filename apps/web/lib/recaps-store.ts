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

async function readCollection(collection: string, limit: number): Promise<GalleryRecapCard[]> {
  // listRecords returns the highest rkey first, which is newest for recaps and best for ranks.
  // Its `reverse` flag flips that to lowest first, so it stays off.
  const { records } = await listCollectionRecords<AtpPublicRecapRecord | AtpGalleryCardRecord>(collection, { limit });
  return records.map((rec) =>
    collection === COLLECTIONS.recap
      ? mapPublicRecordToGalleryCard(rec.rkey, rec.value as AtpPublicRecapRecord)
      : mapAtpGalleryCard(rec.value as AtpGalleryCardRecord),
  );
}

/** Public recaps for the wall or one leaderboard. "featured" is topped up with the newest. */
export async function fetchFeed(sort: GallerySort, limit: number): Promise<GalleryRecapCard[]> {
  const picked = await readCollection(collectionForSort(sort), limit);
  if (sort !== "featured" || picked.length >= limit) return picked;
  const seen = new Set(picked.map((card) => card.slug));
  const recent = await readCollection(COLLECTIONS.recap, limit);
  return [...picked, ...recent.filter((card) => !seen.has(card.slug))].slice(0, limit);
}

/**
 * The feed as pages read it. During a build an unreachable repo means an empty wall. After
 * that it throws, so ISR keeps serving the last page that worked.
 */
export async function getCachedFeed(sort: GallerySort, limit: number): Promise<GalleryRecapCard[]> {
  try {
    return await runWithCache(() => fetchFeed(sort, limit), ["ar-feed", sort, String(limit)], {
      revalidate: 30,
      tags: ["gallery"],
    });
  } catch (err) {
    if (process.env.NEXT_PHASE === "phase-production-build") return [];
    throw err;
  }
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
      revalidatePath("/leaderboard");
    }
  } catch {
    // Safe no-op outside Next.js request lifecycle
  }
}
