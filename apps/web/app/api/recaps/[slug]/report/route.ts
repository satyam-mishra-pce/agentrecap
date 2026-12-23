import { NextRequest, NextResponse } from "next/server";
import { reportRecapRequestSchema } from "@agentrecap/shared";
import { moderatePublicRecap } from "@/lib/atproto-write";
import { enforceRateLimit, getClientIpHash } from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase";
import { parseRecapSlug } from "@/lib/recap-crypto";
import { getCachedRecapBySlug, revalidateRecapCaches } from "@/lib/recaps-store";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const parsedSlug = parseRecapSlug(slug);
  if (!parsedSlug || parsedSlug.kind !== "public") {
    return NextResponse.json(
      { error: "Only public recaps can be reported." },
      { status: 400 },
    );
  }

  const ipHash = getClientIpHash(req);
  const hourBucket = new Date().toISOString().slice(0, 13);

  const rl = await enforceRateLimit(`report:${ipHash}:${hourBucket}`, 10, 3600);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many reports. Try again later." }, { status: 429 });
  }

  const body = await req.json().catch(() => ({}));
  const parsed = reportRecapRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid report payload" }, { status: 400 });
  }

  const existing = await getCachedRecapBySlug(slug);
  if (!existing || existing.kind !== "public") {
    return NextResponse.json({ error: "Recap not found" }, { status: 404 });
  }

  const supabase = getSupabaseAdmin();

  // Dedupe per (slug, ip_hash)
  const { error: repErr } = await supabase.from("agentrecap_recap_reports").insert({
    slug,
    ip_hash: ipHash,
    reason: parsed.data.reason || null,
  });

  if (repErr) {
    // Already reported by this IP today
    if (repErr.code === "23505") {
      return NextResponse.json({ reported: true, duplicate: true });
    }
    return NextResponse.json({ error: repErr.message }, { status: 500 });
  }

  const { count } = await supabase
    .from("agentrecap_recap_reports")
    .select("*", { count: "exact", head: true })
    .eq("slug", slug);

  const totalReports = Number(count ?? 1);
  const shouldHide = totalReports >= 3;

  if (shouldHide) {
    await moderatePublicRecap(parsedSlug.rkey, { moderationStatus: "hidden" });
    revalidateRecapCaches(slug, { touchGallery: true });
  }

  return NextResponse.json({ reported: true, flagged: shouldHide });
}
