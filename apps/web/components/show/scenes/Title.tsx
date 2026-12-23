"use client";

import gsap from "gsap";
import { useRef } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { Fit, hear, useScene, type SceneProps } from "../kit";
import type { Take, TitleExtra, Takes } from "../variants";
import { title1 } from "./Title1";
import { title2 } from "./Title2";

/** Opening shot. If a poster just swallowed the screen, its character is already standing here. */
export function Title({ data, lead, name, landed }: SceneProps & TitleExtra) {
  const actor = useRef<ActorHandle>(null);
  const who = data.hello.who(name);

  const root = useScene((tl) => {
    actor.current?.mood(landed ? "rest" : "shut", true);
    if (!landed) {
      tl.fromTo(".star", { yPercent: 70, scaleY: 1.25, scaleX: 0.9 }, { yPercent: 0, scaleY: 1, scaleX: 1, duration: 1.1, ease: "elastic.out(1, 0.55)" }, 0.05);
    }
    tl.fromTo(".title__who", { yPercent: -160, scaleY: 1.8 }, { yPercent: 0, scaleY: 1, duration: 0.95, ease: "elastic.out(1, 0.6)" }, 0.18)
      .fromTo(".title__year", { yPercent: -190, scaleY: 2 }, { yPercent: 0, scaleY: 1, duration: 1.05, ease: "elastic.out(1, 0.5)" }, 0.36)
      // The year lands on its head.
      .to(".star", { scaleY: 0.86, scaleX: 1.07, duration: 0.09, ease: "power2.out" }, 0.52)
      .to(".star", { scaleY: 1, scaleX: 1, duration: 0.9, ease: "elastic.out(1, 0.35)" }, 0.61)
      .call(() => actor.current?.mood("wide"), [], 0.56)
      .call(() => actor.current?.mood("rest"), [], 1.7)
      .fromTo(".title__bubble", { scale: 0, rotate: -24 }, { scale: 1, rotate: -4, duration: 0.8, ease: "elastic.out(1, 0.5)" }, 1.55);
    gsap.set(".star", { transformOrigin: "50% 100%" });
    if (!landed) hear(tl, "boing", 0.08, { gain: 0.7 });
    hear(tl, "thud", 0.28);
    hear(tl, "bang", 0.5, { gain: 0.8, duck: 0.3 });
    hear(tl, "bubble", 1.56);
  });

  return (
    <section ref={root} className="scene title">
      <h1 className="title__type">
        <Fit sizer={who} className="title__who">
          {who}
        </Fit>{" "}
        <Fit sizer={String(data.year)} className="title__year">
          {data.year}
        </Fit>
      </h1>
      <div className="star">
        <Actor ref={actor} member={lead} />
      </div>
      <p className="title__bubble">{data.hello.bubble}</p>
    </section>
  );
}

const title0: Take<TitleExtra> = {
  color: ({ lead, landed }) => landed?.bg ?? lead.paper[0]![0],
  ink: ({ lead, landed }) => landed?.ink ?? lead.paper[0]![1],
  hold: () => 5.2,
  said: ({ data, name }) => `${data.hello.who(name)} ${data.year}. ${data.hello.bubble}`,
  View: Title,
};

export const titleTakes: Takes<TitleExtra> = [title0, title1, title2];
