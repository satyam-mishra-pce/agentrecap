import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import {
  AGI_VERDICTS,
  buildAdaptiveStatTiles,
  computeBadges,
  getArchetype,
  harnessShortName,
  type RecapPayloadV1,
} from "@agentrecap/shared";
import { parseRecapSlug } from "@/lib/recap-crypto";
import { getCachedRecapBySlug } from "@/lib/recaps-store";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const parsedSlug = parseRecapSlug(slug);
  if (!parsedSlug) {
    return new Response("Invalid slug", { status: 400 });
  }

  const format = req.nextUrl.searchParams.get("format") === "story" ? "story" : "landscape";
  const download = req.nextUrl.searchParams.get("download") === "1";

  let loaded = await getCachedRecapBySlug(slug);
  if (loaded?.kind === "moved") {
    loaded = await getCachedRecapBySlug(loaded.movedToSlug);
  }
  if (!loaded || loaded.kind === "moved") {
    return new Response("Recap not found", { status: 404 });
  }

  const payload: RecapPayloadV1 =
    loaded.kind === "public"
      ? (JSON.parse(loaded.record.payloadJson) as RecapPayloadV1)
      : loaded.envelope.payload;
  const rawDisplayName =
    loaded.kind === "public" ? loaded.record.displayName : loaded.envelope.displayName;
  const githubVerified =
    loaded.kind === "public" ? loaded.record.githubVerified : loaded.envelope.githubVerified;

  const archetype = getArchetype(payload.archetypeId);
  const agi = AGI_VERDICTS[payload.agiVerdictId] ?? AGI_VERDICTS.probation;
  const tiles = buildAdaptiveStatTiles(payload);
  const badges = computeBadges(payload, format === "story" ? 4 : 3);
  const totalPrompts = Math.max(1, payload.totals.prompts);
  const top3Harnesses = payload.harnesses.slice(0, 3).map((h) => ({
    name: harnessShortName(h.id),
    pct: Math.round((h.prompts / totalPrompts) * 100),
  }));

  const displayName = rawDisplayName || `${payload.year} DEVELOPER`;
  const width = format === "story" ? 1080 : 1200;
  const height = format === "story" ? 1350 : 630;
  const domain = (process.env.NEXT_PUBLIC_APP_URL || "agentrecap.vercel.app").replace(/^https?:\/\//, "");

  const storyExtra =
    payload.highlightQuote?.text
      ? `“${payload.highlightQuote.text.slice(0, 140)}”`
      : payload.behavior.topCatchphrases.length > 0
        ? payload.behavior.topCatchphrases
            .slice(0, 3)
            .map((c) => `"${c.phrase}" ${c.count}×`)
            .join(" · ")
        : null;

  const img = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#0b0b0c",
          color: "#f4f4f5",
          padding: format === "story" ? "64px" : "48px 56px",
          fontFamily: "sans-serif",
        }}
      >
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", fontSize: 22, letterSpacing: 2, color: "#a1a1aa" }}>
            {`AGENTRECAP ${payload.year}`}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 24, color: "#e4e4e7" }}>
            <span>{displayName}</span>
            {githubVerified ? (
              <span style={{ color: "#22c55e", fontWeight: 700 }}>✓</span>
            ) : null}
          </div>
        </div>

        {/* Archetype Hero */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: format === "story" ? 72 : 56, fontWeight: 800, lineHeight: 1.05 }}>
            {archetype.title}
          </div>
          <div style={{ fontSize: format === "story" ? 30 : 24, color: "#a1a1aa" }}>
            {archetype.roast}
          </div>
        </div>

        {/* 4 Adaptive Stat Tiles */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 16,
          }}
        >
          {tiles.map((tile) => (
            <div
              key={tile.label}
              style={{
                display: "flex",
                flexDirection: "column",
                border: "1px solid #27272a",
                backgroundColor: "#141416",
                borderRadius: 12,
                padding: "18px 22px",
                width: format === "story" ? "48%" : "23%",
              }}
            >
              <div style={{ fontSize: 16, color: "#a1a1aa", textTransform: "uppercase" }}>
                {tile.label}
              </div>
              <div style={{ fontSize: 36, fontWeight: 700, marginTop: 6 }}>{tile.value}</div>
            </div>
          ))}
        </div>

        {/* Harness Stack + Badges + AGI Verdict */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {top3Harnesses.map((h) => (
              <div
                key={h.name}
                style={{
                  display: "flex",
                  border: "1px solid #3f3f46",
                  borderRadius: 8,
                  padding: "6px 14px",
                  fontSize: 18,
                }}
              >
                {`${h.name} ${h.pct}%`}
              </div>
            ))}
            <div
              style={{
                display: "flex",
                border: "1px solid #52525b",
                backgroundColor: "#18181b",
                borderRadius: 8,
                padding: "6px 14px",
                fontSize: 18,
                fontWeight: 700,
              }}
            >
              {`AGI VERDICT: ${agi.shortLabel.toUpperCase()}`}
            </div>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {badges.map((b) => (
              <div
                key={b.id}
                style={{
                  display: "flex",
                  backgroundColor: "#1f1f23",
                  borderRadius: 6,
                  padding: "6px 12px",
                  fontSize: 16,
                  color: "#d4d4d8",
                }}
              >
                {b.title}
              </div>
            ))}
          </div>
        </div>

        {/* Story-only quote / catchphrase block */}
        {format === "story" && storyExtra ? (
          <div
            style={{
              display: "flex",
              borderLeft: "4px solid #52525b",
              paddingLeft: 20,
              fontSize: 26,
              color: "#e4e4e7",
            }}
          >
            {storyExtra}
          </div>
        ) : null}

        {/* Footer CTA */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "1px solid #27272a",
            paddingTop: 18,
            fontSize: 20,
            color: "#a1a1aa",
          }}
        >
          <span>npx agentrecap-cli</span>
          <span>{domain}</span>
        </div>
      </div>
    ),
    { width, height },
  );

  img.headers.set(
    "Cache-Control",
    "public, s-maxage=86400, stale-while-revalidate=604800",
  );
  if (loaded.kind === "unlisted") {
    img.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  if (download) {
    const safeFileSlug =
      loaded.kind === "unlisted" ? loaded.slug.split("_").slice(0, 2).join("_") : loaded.slug;
    img.headers.set(
      "Content-Disposition",
      `attachment; filename="agentrecap-${payload.year}-${safeFileSlug}-${format}.png"`,
    );
  }
  return img;
}
