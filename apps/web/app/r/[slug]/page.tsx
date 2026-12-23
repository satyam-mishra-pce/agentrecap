import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getArchetype } from "@agentrecap/shared";
import { Show } from "@/components/show/Show";
import { getCachedRecapBySlug, hydrateLoadedRecap } from "@/lib/recaps-store";
import { getAppOrigin } from "@/lib/security";

export const revalidate = 3600;

/** None up front. Each recap is built on its first visit and cached, so a poster opens instantly. */
export function generateStaticParams() {
  return [];
}

const load = cache(async (slug: string) => getCachedRecapBySlug(slug));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const loaded = await load(slug);
  if (!loaded || loaded.kind === "moved") return { title: "AgentRecap" };

  const recap = hydrateLoadedRecap(loaded, null);
  const archetype = getArchetype(recap.payload.archetypeId);
  const title = `${recap.display.displayName ?? "Somebody"} is ${archetype.title}`;
  const image = `/api/og/${slug}?format=landscape`;
  return {
    title,
    description: archetype.roast,
    robots: { index: loaded.kind === "public", follow: loaded.kind === "public" },
    openGraph: {
      title,
      description: archetype.roast,
      url: `/r/${slug}`,
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: { card: "summary_large_image", title, description: archetype.roast, images: [image] },
  };
}

export default async function RecapPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const loaded = await load(slug);
  if (!loaded) notFound();
  if (loaded.kind === "moved") redirect(`/r/${loaded.movedToSlug}`);

  const recap = hydrateLoadedRecap(loaded, null);
  return (
    <Show
      payload={recap.payload}
      name={recap.display.displayName}
      links={recap.display.promoLinks}
      verified={recap.display.githubVerified}
      live={{ slug, url: `${getAppOrigin()}/r/${slug}`, visibility: recap.visibility }}
    />
  );
}
