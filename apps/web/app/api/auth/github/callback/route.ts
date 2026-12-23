import { NextRequest, NextResponse } from "next/server";
import { updatePublicRecapMetadata, updateUnlistedRecapMetadata } from "@/lib/atproto-write";
import { getAppOrigin, sha256Hex, timingSafeHexEqual, verifyOAuthState } from "@/lib/security";
import { deriveManageToken, parseRecapSlug } from "@/lib/recap-crypto";
import { getCachedRecapBySlug, revalidateRecapCaches } from "@/lib/recaps-store";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  const code = req.nextUrl.searchParams.get("code");
  const stateRaw = req.nextUrl.searchParams.get("state");
  const origin = getAppOrigin(req);

  if (!clientId || !clientSecret || !code || !stateRaw) {
    return NextResponse.redirect(`${origin}/?github_error=missing_params`);
  }

  const state = verifyOAuthState(stateRaw);
  if (!state) {
    return NextResponse.redirect(`${origin}/?github_error=invalid_state`);
  }

  const parsedSlug = parseRecapSlug(state.slug);
  if (!parsedSlug) {
    return NextResponse.redirect(`${origin}/?github_error=invalid_slug`);
  }

  const expectedTokenHash = sha256Hex(deriveManageToken(parsedSlug.rkey));
  if (!timingSafeHexEqual(state.manageTokenHash, expectedTokenHash)) {
    return NextResponse.redirect(`${origin}/r/${state.slug}?github_error=unauthorized`);
  }

  const loaded = await getCachedRecapBySlug(state.slug);
  if (!loaded || loaded.kind === "moved") {
    return NextResponse.redirect(`${origin}/r/${state.slug}?github_error=not_found`);
  }

  // Exchange OAuth code for access token
  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
    }),
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
  if (!tokenJson.access_token) {
    return NextResponse.redirect(`${origin}/r/${state.slug}?github_error=token_exchange_failed`);
  }

  // Fetch GitHub user profile
  const userRes = await fetch("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${tokenJson.access_token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "AgentRecap-2026",
    },
  });
  const ghUser = (await userRes.json().catch(() => ({}))) as {
    login?: string;
    name?: string;
    avatar_url?: string;
  };
  if (!ghUser.login) {
    return NextResponse.redirect(`${origin}/r/${state.slug}?github_error=user_fetch_failed`);
  }

  const existingDisplayName =
    loaded.kind === "public" ? loaded.record.displayName : loaded.envelope.displayName;
  const nextDisplayName = existingDisplayName || ghUser.name || ghUser.login;

  if (parsedSlug.kind === "public") {
    await updatePublicRecapMetadata(parsedSlug.rkey, {
      githubVerified: true,
      githubUsername: ghUser.login,
      githubAvatarUrl: ghUser.avatar_url || null,
      displayName: nextDisplayName,
    });
    revalidateRecapCaches(state.slug, { touchGallery: true });
  } else {
    await updateUnlistedRecapMetadata(parsedSlug.rkey, parsedSlug.keyBytes, {
      githubVerified: true,
      githubUsername: ghUser.login,
      githubAvatarUrl: ghUser.avatar_url || null,
      displayName: nextDisplayName,
    });
    revalidateRecapCaches(state.slug);
  }

  return NextResponse.redirect(`${origin}/r/${state.slug}?verified=1`);
}
