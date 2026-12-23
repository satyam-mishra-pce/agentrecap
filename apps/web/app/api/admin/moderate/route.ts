import { NextRequest, NextResponse } from "next/server";
import { adminModerateRequestSchema } from "@agentrecap/shared";
import { moderatePublicRecap } from "@/lib/atproto-write";
import { extractBearerToken } from "@/lib/security";
import { parseRecapSlug } from "@/lib/recap-crypto";
import { revalidateRecapCaches } from "@/lib/recaps-store";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const adminSecret = process.env.ADMIN_SECRET;
  const bearer = extractBearerToken(req);

  if (!adminSecret || !bearer || bearer !== adminSecret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = adminModerateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid moderation payload", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const { slug, moderationStatus, isFeatured, isPlausible } = parsed.data;
  const parsedSlug = parseRecapSlug(slug);
  if (!parsedSlug || parsedSlug.kind !== "public") {
    return NextResponse.json({ error: "Only public recap TID slugs can be moderated." }, { status: 400 });
  }

  try {
    const result = await moderatePublicRecap(parsedSlug.rkey, {
      moderationStatus,
      isFeatured,
      isPlausible,
    });

    if (!result) {
      return NextResponse.json({ error: "Recap not found" }, { status: 404 });
    }

    revalidateRecapCaches(slug, { touchGallery: true });
    return NextResponse.json({ ok: true, recap: result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to moderate recap";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
