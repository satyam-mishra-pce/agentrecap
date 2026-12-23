"use client";

import { forwardRef, type CSSProperties, type ReactNode } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { CLOSE, closeUpTop, figureScale, posterPaper } from "@/lib/poster";
import type { ShowData } from "@/lib/show";
import { titleLines } from "@/lib/title";
import { Fit } from "./kit";

/**
 * The poster you take home. Three layouts of the same parts: the character under their name, a close-up,
 * and the name running up the side. The share image is set in the same three.
 */
export const Card = forwardRef<ActorHandle, { data: ShowData; signature: ReactNode }>(function Card({ data, signature }, ref) {
  const pick = data.mix.finale;
  const [bg, ink] = posterPaper(data.character, pick);
  const style = { background: bg, color: ink, "--bg": bg, "--fg": ink, "--close": CLOSE, "--up": closeUpTop(data.character) } as CSSProperties;
  return (
    <article className={pick === 0 ? "card" : `card card--${pick}`} style={style}>
      <p className="card__sign">{pick === 0 ? signature : <span>{signature}</span>}</p>
      {pick === 0 ? null : <div className="card__slab" />}
      <h2 className="card__title" aria-label={data.title}>
        {titleLines(data.title).map((line) => (
          <Fit key={line} sizer={line} className="card__line">
            {line}
          </Fit>
        ))}
      </h2>
      <p className="card__roast">{data.roast}</p>
      <div className="card__star">
        <Actor ref={ref} member={data.character} />
      </div>
      <dl className="card__stats" style={pick === 0 ? { background: ink, color: bg } : undefined}>
        {data.stats.map((s) => (
          <div key={s.label}>
            <dt>{s.label}</dt>
            <dd style={pick === 0 ? undefined : ({ "--squeeze": figureScale(s.value) } as CSSProperties)}>{s.value}</dd>
          </div>
        ))}
      </dl>
    </article>
  );
});
