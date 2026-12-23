import { getArchetype } from "@agentrecap/shared";
import { Header } from "@/components/Header";
import { Home } from "@/components/home/Home";
import { toWallRecap } from "@/components/wall/faces";
import { getCachedFeed } from "@/lib/recaps-store";
import { possessive } from "@/lib/text";

export const revalidate = 60;

export default async function HomePage() {
  const recaps = (await getCachedFeed("featured", 44)).map(toWallRecap);
  return (
    <Home recaps={recaps}>
      <Header at="home" />
      {/* The wall is a canvas. This is the same thing for crawlers and screen readers. */}
      <ul className="hush" aria-label="Public recaps">
        {recaps.map((r) => (
          <li key={r.slug}>
            <a href={`/r/${r.slug}`} tabIndex={-1}>
              {possessive(r.name)} 2026: {getArchetype(r.archetypeId).title}
            </a>
          </li>
        ))}
      </ul>
    </Home>
  );
}
