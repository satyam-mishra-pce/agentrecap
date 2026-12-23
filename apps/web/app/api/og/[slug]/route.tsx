import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { OgLine, OgStar, ogFonts } from "@/lib/og";
import { parseRecapSlug } from "@/lib/recap-crypto";
import { getCachedRecapBySlug, hydrateLoadedRecap } from "@/lib/recaps-store";
import { buildShow, type ShowData } from "@/lib/show";
import { possessive } from "@/lib/text";
import { titleLines } from "@/lib/title";

export const runtime = "nodejs";

const DOMAIN = (process.env.NEXT_PUBLIC_APP_URL || "agentrecap.vercel.app").replace(/^https?:\/\//, "").replace(/\/$/, "");

/** The poster from the end of the show, at 4:5. */
function story(data: ShowData, sign: string) {
  const [bg, ink] = data.character.paper[0]!;
  const w = 1080;
  const pad = w * 0.068;
  return (
    <div style={{ display: "flex", width: "100%", height: "100%", position: "relative", background: bg, color: ink, fontFamily: "Bold" }}>
      <div style={{ position: "absolute", top: w * 0.062, left: pad, display: "flex", fontSize: w * 0.05, letterSpacing: -1 }}>{sign}</div>
      <div style={{ position: "absolute", top: w * 0.16, left: pad, display: "flex", flexDirection: "column", gap: w * 0.032 }}>
        {titleLines(data.title).map((line) => (
          <OgLine key={line} text={line} width={w - pad * 2} height={w * 0.155} />
        ))}
      </div>
      <div style={{ position: "absolute", top: w * 0.548, left: pad, display: "flex", width: w * 0.8, fontSize: w * 0.04, lineHeight: 1.24, letterSpacing: -0.5 }}>{data.roast}</div>
      <OgStar member={data.character} size={w * 0.68} look={[0.1, -0.1]} style={{ left: w * 0.16, top: w * 0.65 }} />
      {stats(data, ink, bg, { height: w * 0.2, pad, label: w * 0.029, value: w * 0.066 })}
    </div>
  );
}

/** What X, Slack and iMessage unfurl. */
function landscape(data: ShowData, sign: string) {
  const [bg, ink] = data.character.paper[0]!;
  const pad = 56;
  return (
    <div style={{ display: "flex", width: "100%", height: "100%", position: "relative", background: bg, color: ink, fontFamily: "Bold" }}>
      <OgStar member={data.character} size={540} look={[-0.7, 0]} style={{ left: 688, top: 74 }} />
      <div style={{ position: "absolute", top: 50, left: pad, display: "flex", fontSize: 36, letterSpacing: -0.8 }}>{sign}</div>
      <div style={{ position: "absolute", top: 122, left: pad, display: "flex", flexDirection: "column", gap: 24 }}>
        {titleLines(data.title).map((line) => (
          <OgLine key={line} text={line} width={640} height={122} />
        ))}
      </div>
      <div style={{ position: "absolute", top: 416, left: pad, display: "flex", width: 600, fontSize: 28, lineHeight: 1.24, letterSpacing: -0.4 }}>{data.roast}</div>
      {stats(data, ink, bg, { height: 118, pad, label: 20, value: 44 })}
    </div>
  );
}

function stats(data: ShowData, bg: string, ink: string, s: { height: number; pad: number; label: number; value: number }) {
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        height: s.height,
        padding: `0 ${s.pad}px`,
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        background: bg,
        color: ink,
      }}
    >
      {data.stats.map((stat) => (
        <div key={stat.label} style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: s.label }}>{stat.label}</span>
          <span style={{ fontSize: s.value, fontFamily: "Cut88", lineHeight: 1.12, letterSpacing: s.value * -0.03 }}>{stat.value}</span>
        </div>
      ))}
      {s.height < 150 ? <span style={{ fontSize: 24, fontFamily: "Bold" }}>{DOMAIN}</span> : null}
    </div>
  );
}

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

  const img = new ImageResponse(format === "story" ? story(data, sign) : landscape(data, sign), {
    ...(format === "story" ? { width: 1080, height: 1350 } : { width: 1200, height: 630 }),
    fonts: await ogFonts(),
  });

  img.headers.set("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=604800");
  if (loaded.kind === "unlisted") img.headers.set("X-Robots-Tag", "noindex, nofollow");
  if (download) {
    // An unlisted slug carries its own key, so it stays out of the file name.
    const name = loaded.kind === "unlisted" ? loaded.slug.split("_").slice(0, 2).join("_") : loaded.slug;
    img.headers.set("Content-Disposition", `attachment; filename="agentrecap-${data.year}-${name}.png"`);
  }
  return img;
}
