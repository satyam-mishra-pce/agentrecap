import { NextRequest, NextResponse } from "next/server";
import { waitlistRequestSchema } from "@agentrecap/shared";
import { enforceRateLimit, getClientIpHash } from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";

function sanitizeSourceSlug(raw?: string): string | null {
  if (!raw) return null;
  // Never store an unlisted recap's decryption key in the waitlist database
  if (raw.startsWith("u_")) {
    const parts = raw.split("_");
    if (parts.length >= 2 && parts[1]) {
      return `u_${parts[1]}`;
    }
    return null;
  }
  return raw;
}

export async function POST(req: NextRequest) {
  const ipHash = getClientIpHash(req);
  const hourBucket = new Date().toISOString().slice(0, 13);
  const rl = await enforceRateLimit(`waitlist:${ipHash}:${hourBucket}`, 5, 3600);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many signups. Try again later." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const parsed = waitlistRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from("agentrecap_waitlist_signups")
    .upsert(
      {
        email: parsed.data.email.toLowerCase(),
        source_slug: sanitizeSourceSlug(parsed.data.sourceSlug),
      },
      { onConflict: "email", ignoreDuplicates: true },
    );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
