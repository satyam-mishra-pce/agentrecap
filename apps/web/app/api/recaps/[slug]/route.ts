import { NextRequest, NextResponse } from "next/server";
import { containsBlockedContent, patchRecapRequestSchema } from "@agentrecap/shared";
import { AtprotoUpstreamUnavailableError } from "@/lib/atproto-read";
import {
  deletePublicRecap,
  deleteUnlistedRecap,
  demotePublicToUnlisted,
  promoteUnlistedToPublic,
  updatePublicRecapMetadata,
  updateUnlistedRecapMetadata,
} from "@/lib/atproto-write";
import {
  enforceRateLimit,
  enforceReadRateLimit,
  extractBearerToken,
  getClientIpHash,
  getRateLimitConfig,
} from "@/lib/security";
import {
  fetchGlobalStatsRow,
  hydratePublicRecapRecord,
  hydrateUnlistedEnvelope,
} from "@/lib/stats";
import { getSupabaseAdmin } from "@/lib/supabase";
import { parseRecapSlug, verifyManageToken } from "@/lib/recap-crypto";
import {
  getCachedRecapBySlug,
  hydrateLoadedRecap,
  revalidateRecapCaches,
} from "@/lib/recaps-store";

export const runtime = "nodejs";

async function adjustPublicRecapsCounter(year: number, delta: 1 | -1): Promise<void> {
  try {
    const supabase = getSupabaseAdmin();
    const { data } = await supabase
      .from("agentrecap_global_stats")
      .select("public_recaps")
      .eq("year", year)
      .maybeSingle();
    if (data) {
      await supabase
        .from("agentrecap_global_stats")
        .update({
          public_recaps: Math.max(0, Number(data.public_recaps ?? 0) + delta),
          updated_at: new Date().toISOString(),
        })
        .eq("year", year);
    }
  } catch {
    // Best-effort counter sync
  }
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const parsed = parseRecapSlug(slug);
  if (!parsed) {
    return NextResponse.json({ error: "Invalid slug" }, { status: 400 });
  }

  try {
    const rl = await enforceReadRateLimit(req);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please slow down." },
        {
          status: 429,
          headers: { "Retry-After": "60" },
        },
      );
    }

    let loaded = await getCachedRecapBySlug(slug);
    if (!loaded) {
      return NextResponse.json({ error: "Recap not found" }, { status: 404 });
    }

    if (loaded.kind === "moved") {
      loaded = await getCachedRecapBySlug(loaded.movedToSlug);
      if (!loaded || loaded.kind === "moved") {
        return NextResponse.json({ error: "Recap not found" }, { status: 404 });
      }
    }

    const stats = await fetchGlobalStatsRow(loaded.year);
    const hydrated = hydrateLoadedRecap(loaded, stats);

    const headers: Record<string, string> = {
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
    };
    if (loaded.kind === "unlisted") {
      headers["X-Robots-Tag"] = "noindex, nofollow";
    }

    return NextResponse.json(hydrated, { headers });
  } catch (err) {
    if (err instanceof AtprotoUpstreamUnavailableError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    const msg = err instanceof Error ? err.message : "Unexpected server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const parsedSlug = parseRecapSlug(slug);
  if (!parsedSlug) {
    return NextResponse.json({ error: "Invalid slug" }, { status: 400 });
  }

  const bearer = extractBearerToken(req);
  if (!bearer) {
    return NextResponse.json({ error: "Missing Authorization Bearer token" }, { status: 401 });
  }
  if (!verifyManageToken(parsedSlug.rkey, bearer)) {
    return NextResponse.json({ error: "Invalid management token" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsedBody = patchRecapRequestSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Invalid update payload", issues: parsedBody.error.issues },
      { status: 400 },
    );
  }

  const { visibility: reqVisibility, displayName: reqDisplayName, promoLinks: reqPromoLinks } =
    parsedBody.data;
  const trimmedDisplayName =
    reqDisplayName !== undefined ? reqDisplayName?.trim() || null : undefined;

  if (trimmedDisplayName && containsBlockedContent(trimmedDisplayName, { checkSecretsAndPii: false })) {
    return NextResponse.json(
      { error: "Display name contains disallowed content." },
      { status: 400 },
    );
  }

  const currentVisibility: "public" | "unlisted" = parsedSlug.kind;
  const nextVisibility = reqVisibility ?? currentVisibility;

  try {
    // Transition: Unlisted -> Public
    if (parsedSlug.kind === "unlisted" && nextVisibility === "public") {
      const { publicPerDay } = getRateLimitConfig();
      const ipHash = getClientIpHash(req);
      const dayBucket = new Date().toISOString().slice(0, 10);
      const rl = await enforceRateLimit(`public:${ipHash}:${dayBucket}`, publicPerDay, 86400);
      if (!rl.allowed) {
        return NextResponse.json(
          { error: "Daily public publishing limit reached." },
          { status: 429 },
        );
      }

      const promoted = await promoteUnlistedToPublic(parsedSlug.rkey, parsedSlug.keyBytes, {
        displayName: trimmedDisplayName,
        promoLinks: reqPromoLinks,
      });
      if (!promoted) {
        return NextResponse.json({ error: "Recap not found" }, { status: 404 });
      }

      await adjustPublicRecapsCounter(promoted.record.year, 1);
      revalidateRecapCaches(slug);
      revalidateRecapCaches(promoted.slug, { touchGallery: true });

      const stats = await fetchGlobalStatsRow(promoted.record.year);
      return NextResponse.json({
        ...hydratePublicRecapRecord(promoted.slug, promoted.record, stats),
        manageToken: promoted.manageToken,
      });
    }

    // Transition: Public -> Unlisted
    if (parsedSlug.kind === "public" && nextVisibility === "unlisted") {
      const demoted = await demotePublicToUnlisted(parsedSlug.rkey, {
        displayName: trimmedDisplayName,
        promoLinks: reqPromoLinks,
      });
      if (!demoted) {
        return NextResponse.json({ error: "Recap not found" }, { status: 404 });
      }

      await adjustPublicRecapsCounter(demoted.envelope.year, -1);
      revalidateRecapCaches(slug, { touchGallery: true });
      revalidateRecapCaches(demoted.slug);

      const stats = await fetchGlobalStatsRow(demoted.envelope.year);
      return NextResponse.json({
        ...hydrateUnlistedEnvelope(demoted.slug, demoted.envelope, stats),
        manageToken: demoted.manageToken,
      });
    }

    // In-place update: Public
    if (parsedSlug.kind === "public") {
      if (trimmedDisplayName === null) {
        return NextResponse.json(
          { error: "Display name is required when visibility is public." },
          { status: 400 },
        );
      }
      const updated = await updatePublicRecapMetadata(parsedSlug.rkey, {
        displayName: trimmedDisplayName,
        promoLinks: reqPromoLinks,
      });
      if (!updated) {
        return NextResponse.json({ error: "Recap not found" }, { status: 404 });
      }

      revalidateRecapCaches(slug, { touchGallery: true });
      const stats = await fetchGlobalStatsRow(updated.year);
      return NextResponse.json(hydratePublicRecapRecord(slug, updated, stats));
    }

    // In-place update: Unlisted
    const updated = await updateUnlistedRecapMetadata(parsedSlug.rkey, parsedSlug.keyBytes, {
      displayName: trimmedDisplayName,
      promoLinks: reqPromoLinks,
    });
    if (!updated) {
      return NextResponse.json({ error: "Recap not found" }, { status: 404 });
    }

    revalidateRecapCaches(slug);
    const stats = await fetchGlobalStatsRow(updated.year);
    return NextResponse.json(hydrateUnlistedEnvelope(slug, updated, stats));
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update recap";
    const status = msg.includes("Display name is required") ? 400 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const parsedSlug = parseRecapSlug(slug);
  if (!parsedSlug) {
    return NextResponse.json({ error: "Invalid slug" }, { status: 400 });
  }

  const bearer = extractBearerToken(req);
  if (!bearer) {
    return NextResponse.json({ error: "Missing Authorization Bearer token" }, { status: 401 });
  }
  if (!verifyManageToken(parsedSlug.rkey, bearer)) {
    return NextResponse.json({ error: "Invalid management token" }, { status: 403 });
  }

  try {
    const deleted =
      parsedSlug.kind === "public"
        ? await deletePublicRecap(parsedSlug.rkey)
        : await deleteUnlistedRecap(parsedSlug.rkey);

    if (!deleted) {
      return NextResponse.json({ error: "Recap not found" }, { status: 404 });
    }

    revalidateRecapCaches(slug, { touchGallery: parsedSlug.kind === "public" });
    return NextResponse.json({ deleted: true, slug });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to delete recap";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
