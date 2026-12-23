import { NextRequest, NextResponse } from "next/server";
import {
  computeAgiVerdictId,
  computeArchetypeId,
  computeBadges,
  containsBlockedContent,
  createRecapRequestSchema,
  isPayloadPlausible,
  type GallerySort,
} from "@agentrecap/shared";
import { AtprotoUpstreamUnavailableError } from "@/lib/atproto-read";
import { createPublicRecap, createUnlistedRecap } from "@/lib/atproto-write";
import {
  enforceRateLimit,
  enforceReadRateLimit,
  getAppOrigin,
  getClientIpHash,
  getRateLimitConfig,
} from "@/lib/security";
import { toLogBucket } from "@/lib/stats";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getCachedGalleryFeed, revalidateRecapCaches } from "@/lib/recaps-store";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const { createsPerHr } = getRateLimitConfig();
    const ipHash = getClientIpHash(req);
    const hourBucket = new Date().toISOString().slice(0, 13);
    const rl = await enforceRateLimit(`create:${ipHash}:${hourBucket}`, createsPerHr, 3600);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Rate limit exceeded. Please try again in an hour." },
        { status: 429 },
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = createRecapRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid recap payload", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const { payload, visibility, displayName, promoLinks, cliVersion } = parsed.data;

    // Server-side content moderation on displayName and optional quote
    if (displayName && containsBlockedContent(displayName, { checkSecretsAndPii: false })) {
      return NextResponse.json(
        { error: "Display name contains disallowed content." },
        { status: 400 },
      );
    }
    if (payload.highlightQuote) {
      if (containsBlockedContent(payload.highlightQuote.text, { checkSecretsAndPii: true })) {
        return NextResponse.json(
          { error: "Quote rejected by safety/PII filter. Please remove secrets, URLs, PII, or slurs." },
          { status: 400 },
        );
      }
    }

    // Recompute deterministic classifications server-side so they cannot be spoofed
    const agiVerdictId = computeAgiVerdictId(payload);
    const archetypeId = computeArchetypeId(payload);
    const badgeIds = computeBadges(payload, 5).map((b) => b.id);
    const normalizedPayload = {
      ...payload,
      agiVerdictId,
      archetypeId,
      badgeIds,
    };

    const plausible = isPayloadPlausible(normalizedPayload);
    const harnessIds = normalizedPayload.harnesses.map((h) => h.id);

    const created =
      visibility === "public"
        ? await createPublicRecap({
            payload: normalizedPayload,
            displayName: displayName?.trim() || null,
            promoLinks,
            cliVersion,
            isPlausible: plausible,
          })
        : await createUnlistedRecap({
            payload: normalizedPayload,
            displayName: displayName?.trim() || null,
            promoLinks,
            cliVersion,
            isPlausible: plausible,
          });

    // Atomically update global stats & log-bucket histograms in Supabase
    const supabase = getSupabaseAdmin();
    await supabase.rpc("agentrecap_record_recap_stats", {
      p_year: normalizedPayload.year,
      p_is_public: visibility === "public",
      p_prompts: normalizedPayload.totals.prompts,
      p_sessions: normalizedPayload.totals.sessions,
      p_tokens: normalizedPayload.totals.totalTokens,
      p_curses: normalizedPayload.behavior.curseCount,
      p_polite: normalizedPayload.behavior.politeCount,
      p_harness_ids: harnessIds,
      p_token_bucket: toLogBucket(normalizedPayload.totals.totalTokens),
      p_curse_bucket: toLogBucket(normalizedPayload.behavior.curseCount),
      p_prompt_bucket: toLogBucket(normalizedPayload.totals.prompts),
    });

    if (visibility === "public") {
      revalidateRecapCaches(created.slug, { touchGallery: true });
    }

    const origin = getAppOrigin(req);
    return NextResponse.json(
      {
        slug: created.slug,
        url: `${origin}/r/${created.slug}`,
        manageToken: created.manageToken,
        visibility,
      },
      { status: 201 },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unexpected server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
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

    const sp = req.nextUrl.searchParams;
    const sort = (sp.get("sort") || "featured") as GallerySort;
    const harness = sp.get("harness");
    const archetype = sp.get("archetype");
    const hasQuote = sp.get("hasQuote") === "1" || sp.get("hasQuote") === "true";
    const verifiedOnly = sp.get("verified") === "1" || sp.get("verified") === "true";
    const limit = Math.min(50, Math.max(1, Number(sp.get("limit")) || 24));
    const cursor = sp.get("cursor");

    const feed = await getCachedGalleryFeed({
      sort,
      harness,
      archetype,
      hasQuote,
      verifiedOnly,
      limit,
      cursor,
    });

    return NextResponse.json(
      {
        items: feed.items,
        nextCursor: feed.nextCursor,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=300",
        },
      },
    );
  } catch (err) {
    if (err instanceof AtprotoUpstreamUnavailableError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    const msg = err instanceof Error ? err.message : "Unexpected server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
