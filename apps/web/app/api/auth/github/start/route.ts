import { NextRequest, NextResponse } from "next/server";
import { getAppOrigin, sha256Hex, signOAuthState } from "@/lib/security";
import { parseRecapSlug, verifyManageToken } from "@/lib/recap-crypto";
import { getCachedRecapBySlug } from "@/lib/recaps-store";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  const slug = req.nextUrl.searchParams.get("slug");
  const token = req.nextUrl.searchParams.get("token");

  if (!slug || !token) {
    return NextResponse.json({ error: "Missing slug or token" }, { status: 400 });
  }

  const parsedSlug = parseRecapSlug(slug);
  if (!parsedSlug) {
    return NextResponse.json({ error: "Invalid slug" }, { status: 400 });
  }

  if (!clientId || !clientSecret) {
    return NextResponse.json(
      {
        error:
          "GitHub OAuth is not configured yet (set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in environment variables).",
      },
      { status: 503 },
    );
  }

  if (!verifyManageToken(parsedSlug.rkey, token)) {
    return NextResponse.json({ error: "Invalid management token" }, { status: 403 });
  }

  const loaded = await getCachedRecapBySlug(slug);
  if (!loaded || loaded.kind === "moved") {
    return NextResponse.json({ error: "Recap not found" }, { status: 404 });
  }

  const state = signOAuthState({
    slug,
    manageTokenHash: sha256Hex(token),
    exp: Date.now() + 10 * 60_000,
  });

  const origin = getAppOrigin(req);
  const redirectUri = `${origin}/api/auth/github/callback`;
  const githubUrl = new URL("https://github.com/login/oauth/authorize");
  githubUrl.searchParams.set("client_id", clientId);
  githubUrl.searchParams.set("redirect_uri", redirectUri);
  githubUrl.searchParams.set("scope", "read:user");
  githubUrl.searchParams.set("state", state);

  return NextResponse.redirect(githubUrl.toString());
}
