import { notFound } from "next/navigation";
import { castFor } from "@/lib/cast";
import { FIRST_MIX, SLIDES, type Mix, type Pick, type SlideId } from "@/lib/mix";
import { FIXTURES, QUOTES } from "./fixtures";
import { Lab } from "./Lab";

export const dynamic = "force-dynamic";

const isSlide = (id: string | undefined): id is SlideId => SLIDES.includes(id as SlideId);

/** "damage:1,voice:2". Anything left out plays its original take. "all:1" sets every slide. */
function readMix(text = ""): Mix {
  const mix = { ...FIRST_MIX };
  for (const [id, n] of text.split(",").map((part) => part.split(":"))) {
    const pick = (Number(n) % 3 || 0) as Pick;
    if (id === "all") for (const slide of SLIDES) mix[slide] = pick;
    else if (isSlide(id)) mix[id] = pick;
  }
  return mix;
}

/**
 * Where takes are looked at while they are being made. Development only, no network, nothing published.
 * /lab?mix=damage:1,voice:2&only=damage&as=draft|visitor&fixture=normal|loyal|thin|small|moved|huge&quote=1&name=...&cast=<archetype>&poster=1&at=<seconds to freeze at>
 */
export default async function LabPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const q = await searchParams;
  const payload = (FIXTURES[q.fixture ?? "normal"] ?? FIXTURES.normal!)();
  if (q.cast) payload.archetypeId = castFor(q.cast).id;
  const only = isSlide(q.only) ? q.only : undefined;
  // Some slides exist for one kind of viewer only.
  const draft = q.as ? q.as === "draft" : only !== "title";
  const quote = q.quote || only === "exhibit" ? (QUOTES[q.quote ?? "1"] ?? QUOTES["1"]!) : null;
  if (quote && !draft) payload.highlightQuote = quote;
  return (
    <Lab
      key={JSON.stringify(q)}
      payload={payload}
      name={q.name === undefined ? "Satyam" : q.name || null}
      quote={quote}
      draft={draft}
      mix={readMix(q.mix)}
      only={only}
      stopAt={Number(q.at) || undefined}
      poster={q.poster === "1" ? castFor(payload.archetypeId).id : undefined}
    />
  );
}
