import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { formatTokens, formatUsd, getArchetype } from "@agentrecap/shared";
import { RecapStoryClient } from "@/components/RecapStoryClient";
import { getAppOrigin } from "@/lib/security";
import { fetchGlobalStatsRow } from "@/lib/stats";
import { getCachedRecapBySlug, hydrateLoadedRecap } from "@/lib/recaps-store";

export const revalidate = 3600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  let loaded = await getCachedRecapBySlug(slug);
  let effectiveSlug = slug;

  if (loaded?.kind === "moved") {
    effectiveSlug = loaded.movedToSlug;
    loaded = await getCachedRecapBySlug(loaded.movedToSlug);
  }

  if (!loaded || loaded.kind === "moved") {
    return { title: "Recap Not Found — AgentRecap" };
  }

  const origin = getAppOrigin();
  const isPublic = loaded.kind === "public";
  const archetypeId =
    loaded.kind === "public"
      ? loaded.record.archetypeId
      : loaded.envelope.payload.archetypeId;
  const displayName =
    loaded.kind === "public"
      ? loaded.record.displayName
      : loaded.envelope.displayName;
  const totalTokens =
    loaded.kind === "public"
      ? loaded.record.totalTokens
      : loaded.envelope.payload.totals.totalTokens;
  const estimatedUsd =
    loaded.kind === "public"
      ? loaded.record.estimatedUsdCents / 100
      : loaded.envelope.payload.totals.estimatedUsd;

  const archetype = getArchetype(archetypeId);
  const who = displayName ? `${displayName}'s` : "2026";
  const title = `${who} AgentRecap: ${archetype.title}`;
  const description = `${archetype.roast} (${formatTokens(totalTokens)} tokens · ${formatUsd(estimatedUsd)} API value)`;
  const ogImageUrl = `${origin}/api/og/${effectiveSlug}?format=landscape`;

  return {
    title,
    description,
    robots: {
      index: isPublic,
      follow: isPublic,
    },
    openGraph: {
      title,
      description,
      url: `${origin}/r/${effectiveSlug}`,
      images: [{ url: ogImageUrl, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImageUrl],
    },
  };
}

export default async function RecapPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const loaded = await getCachedRecapBySlug(slug);
  if (!loaded) notFound();

  if (loaded.kind === "moved") {
    redirect(`/r/${loaded.movedToSlug}`);
  }

  const stats = await fetchGlobalStatsRow(loaded.year);
  const hydrated = hydrateLoadedRecap(loaded, stats);
  const origin = getAppOrigin();

  return <RecapStoryClient initialRecap={hydrated} shareOrigin={origin} />;
}
