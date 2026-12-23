import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { OgPoster, ogFonts, ogSize } from "@/lib/og";
import { parseRecapSlug } from "@/lib/recap-crypto";
import { getCachedRecapBySlug, hydrateLoadedRecap } from "@/lib/recaps-store";
import { buildShow } from "@/lib/show";
import { possessive } from "@/lib/text";

export const runtime = "nodejs";

const DOMAIN = (process.env.NEXT_PUBLIC_APP_URL || "agentrecap.vercel.app").replace(/^https?:\/\//, "").replace(/\/$/, "");

export async function GET(req: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  if (!parseRecapSlug(slug)) return new Response("Invalid slug", { status: 400 });

  const format = req.nextUrl.searchParams.get("format") === "story" ? "story" : "landscape";
  const download = req.nextUrl.searchParams.get("download") === "1";

  let loaded = await getCachedRecapBySlug(slug);
  if (loaded?.kind === "moved") loaded = await getCachedRecapBySlug(loaded.movedToSlug);
  if (!loaded || loaded.kind === "moved") return new Response("Recap not found", { status: 404 });

  const recap = hydrateLoadedRecap(loaded, null);
  const data = buildShow(recap.payload);
  const sign = `${possessive(recap.display.displayName ?? "Somebody")} ${data.year}`;

  const img = new ImageResponse(<OgPoster data={data} sign={sign} format={format} domain={DOMAIN} />, { ...ogSize(format), fonts: await ogFonts() });

  img.headers.set("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=604800");
  if (loaded.kind === "unlisted") img.headers.set("X-Robots-Tag", "noindex, nofollow");
  if (download) {
    // An unlisted slug carries its own key, so it stays out of the file name.
    const name = loaded.kind === "unlisted" ? loaded.slug.split("_").slice(0, 2).join("_") : loaded.slug;
    img.headers.set("Content-Disposition", `attachment; filename="agentrecap-${data.year}-${name}.png"`);
  }
  return img;
}
