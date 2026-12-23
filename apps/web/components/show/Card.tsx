"use client";

import { forwardRef, type ReactNode } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import type { ShowData } from "@/lib/show";
import { titleLines } from "@/lib/title";
import { Fit } from "./kit";

/** The poster you take home. The share image is set in the same layout. */
export const Card = forwardRef<ActorHandle, { data: ShowData; signature: ReactNode }>(function Card({ data, signature }, ref) {
  const [bg, ink] = data.character.paper[0]!;
  return (
    <article className="card" style={{ background: bg, color: ink }}>
      <p className="card__sign">{signature}</p>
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
      <dl className="card__stats" style={{ background: ink, color: bg }}>
        {data.stats.map((s) => (
          <div key={s.label}>
            <dt>{s.label}</dt>
            <dd>{s.value}</dd>
          </div>
        ))}
      </dl>
    </article>
  );
});
