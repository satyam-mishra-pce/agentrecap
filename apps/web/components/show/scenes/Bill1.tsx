"use client";

import { useRef, type CSSProperties } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { groundFor } from "@/lib/cast";
import { scale } from "@/lib/sound";
import { Words, clamp, hear, loop, say, usePointer, useScene, type SceneProps } from "../kit";
import type { Take } from "../variants";
import { scatter } from "./scatter";

const BLOCKS = 14;
const PUFFS = 5;

/** The meter was running, so the cab got longer. On a narrow road it can only get taller. */
function Cab({ data, lead }: SceneProps) {
  const receipt = data.receipt!;
  const actor = useRef<ActorHandle>(null);
  const pointer = usePointer();
  const n = receipt.items.length;

  const root = useScene((tl, el, clock) => {
    const tall = el.clientWidth < el.clientHeight * 0.95;
    const w = el.clientWidth;
    const $ = (name: string) => el.querySelector<HTMLElement>(`.bill1__${name}`)!;
    const all = (name: string) => Array.from(el.querySelectorAll<HTMLElement>(`.bill1__${name}`));
    const [cab, body, nose, sign, city, road] = [$("cab"), $("body"), $("nose"), $("sign"), $("city"), $("road")];
    const [bays, wheels, drums, puffs] = [all("bay"), all("wheel"), all("drum"), all("puff")];
    const unit = tall ? bays[0]!.offsetHeight : bays[0]!.offsetWidth;
    const half = city.scrollWidth / 2;
    const wheel = wheels[0]!.offsetWidth;
    const run = { meter: 0, x: -w * 1.15, speed: 0, brake: 0 };
    const grow = bays.map(() => 0);
    const pull = bays.map(() => 0);
    let open = 0;
    let gone = 0;
    let lean = 0;
    let rock = 0;

    const frame = (dt: number, time: number) => {
      const p = pointer.current;
      const hurry = p ? clamp(p.x / w, 0, 1) : 0.4;
      gone += run.speed * (0.7 + hurry * 0.8) * dt;
      city.style.transform = `translate3d(${-((gone * 0.32) % half)}px, 0, 0)`;
      road.style.transform = `translate3d(${-(gone % 180)}px, 0, 0)`;

      let long = 0;
      bays.forEach((bay, i) => {
        pull[i] = pull[i]! + (((i < open ? 1 : 0) - grow[i]!) * 230 - pull[i]! * 13) * dt;
        grow[i] = Math.max(0, grow[i]! + pull[i]! * dt);
        const at = tall ? `translateY(${(i - long) * unit}px) scaleY(${grow[i]})` : `translateX(${(long - i) * unit}px) scaleX(${grow[i]})`;
        bay.style.transform = at;
        long += grow[i]!;
      });
      const short = (n - long) * unit;
      if (tall) sign.style.transform = `translateY(${short}px)`;
      else {
        nose.style.transform = `translateX(${-short}px)`;
        sign.style.transform = `translateX(${-short}px)`;
      }

      // Suspension: it nods when it brakes and never quite sits still on the move.
      const jog = (run.speed / 700) * (Math.sin(time * 15) * 1.1 + Math.sin(time * 9.7) * 1.4);
      rock += ((run.brake * 2.4 - lean) * 110 - rock * 7) * dt;
      lean += rock * dt;
      cab.style.transform = `translate3d(${run.x}px, 0, 0)`;
      body.style.transform = `translateY(${jog}px) rotate(${lean * (tall ? 1.6 : 0.5)}deg)`;
      const roll = ((gone + run.x) / (wheel / 2)) * (180 / Math.PI);
      for (const each of wheels) each.style.transform = `rotate(${roll}deg)`;

      drums.forEach((drum, i) => {
        const digit = Number(drum.dataset.digit);
        // The last digit turns the most and stops the last.
        const done = clamp(run.meter * (1.5 + (drums.length - i) * 0.12) - 0.12 * i, 0, 1);
        const left = (1 - done) ** 2 * (7 + i * 9);
        const v = (((digit - left) % 10) + 10) % 10;
        drum.style.transform = `translateY(${-v}em)`;
      });
      puffs.forEach((puff, i) => {
        const t = (time * 0.9 + i / PUFFS) % 1;
        const on = Math.min(1, run.speed / 300);
        puff.style.transform = `translate(${-t * 90}px, ${-t * 26 + Math.sin(i * 4) * 7}px) scale(${(0.3 + t) * on})`;
        puff.style.opacity = String((1 - t) * on);
      });
    };

    if (clock.reduced) {
      open = n;
      Object.assign(run, { meter: 1, x: 0 });
      for (let i = 0; i < 200; i++) frame(1 / 60, 0);
    }
    const stop = clock.reduced ? () => {} : loop(clock, frame);

    tl.to(run, { x: 0, duration: 1, ease: "power2.out" }, 0.1)
      .to(run, { brake: 1, duration: 0.25 }, 0.5)
      .to(run, { brake: 0, duration: 0.3 }, 0.95)
      .to(run, { speed: 700, duration: 1.2, ease: "power1.in" }, 0.9)
      .to(run, { meter: 1, duration: 1.1 + n * 0.48, ease: "none" }, 1.1)
      .call(() => actor.current?.look({ x: w, y: el.clientHeight * 0.6 }), [], 0.2);
    for (let i = 0; i < n; i++) {
      tl.call(() => {
        open = i + 1;
        rock -= 26;
        actor.current?.mood("wide");
        actor.current?.blink();
      }, [], 1.2 + i * 0.48);
    }
    const end = 1.4 + n * 0.48;
    hear(tl, "horn", 0.24, { pan: -0.4 });
    for (let i = 0; i < n; i++) {
      hear(tl, "pop", 1.2 + i * 0.48, { semi: scale(i) });
      hear(tl, "clank", 1.2 + i * 0.48, { semi: 7 + i, gain: 0.35 });
    }
    hear(tl, "kaching", end + 0.28, { duck: 0.3 });
    hear(tl, "horn", end + 1.2, { gain: 0.7 });
    say(tl, ".bill1__note", end + 0.35);
    tl.call(() => {
      actor.current?.look(null);
      actor.current?.mood("sad");
    }, [], end + 0.9);
    return stop;
  });

  return (
    <section ref={root} className="scene bill1" style={{ "--n": n } as CSSProperties}>
      <div className="bill1__city" aria-hidden="true">
        {Array.from({ length: BLOCKS * 2 }, (_, i) => (
          <i key={i} style={{ height: `${62 + scatter(i % BLOCKS, 1) * 38}%`, width: `${8.5 + scatter(i % BLOCKS, 2) * 2.5}vw` }} />
        ))}
      </div>
      <div className="bill1__ground" aria-hidden="true">
        <div className="bill1__road" />
      </div>
      <h2 className="line bill1__note">
        <Words>{receipt.note}</Words>
      </h2>
      <div className="bill1__cab">
        <div className="bill1__puffs" aria-hidden="true">
          {Array.from({ length: PUFFS }, (_, i) => (
            <i key={i} className="bill1__puff" />
          ))}
        </div>
        <div className="bill1__body">
          <div className="bill1__sign">
            <span>{receipt.label}</span>
            <b aria-label={receipt.total}>
              {Array.from(receipt.total).map((c, i) =>
                /\d/.test(c) ? (
                  <span key={i} className="bill1__slot" aria-hidden="true">
                    <span className="bill1__drum" data-digit={c}>
                      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((d, j) => (
                        <span key={j}>{d}</span>
                      ))}
                    </span>
                  </span>
                ) : (
                  <span key={i} aria-hidden="true">
                    {c}
                  </span>
                ),
              )}
            </b>
          </div>
          <div className="bill1__tail" />
          <ul className="bill1__bays" aria-label={receipt.heading}>
            {receipt.items.map((item) => (
              <li key={item.name} className="bill1__bay">
                <div>
                  <span>{item.name}</span>
                  <span>{item.qty}</span>
                  <b>{item.price}</b>
                </div>
              </li>
            ))}
          </ul>
          <div className="bill1__nose">
            <div className="bill1__window">
              <Actor ref={actor} member={lead} />
            </div>
            <i className="bill1__lamp" />
            <i className="bill1__wheel" />
          </div>
          <i className="bill1__wheel bill1__wheel--back" />
        </div>
      </div>
    </section>
  );
}

export const bill1: Take = {
  color: ({ lead }) => groundFor(lead, ["#3d7dff", "#0f9d74"]),
  ink: () => "#ffffff",
  hold: ({ data }) => 7 + data.receipt!.items.length * 0.48,
  said: ({ data }) => {
    const { items, label, total, note } = data.receipt!;
    return `${items.map((i) => `${i.name}, ${i.qty}, ${i.price}`).join(". ")}. ${label}: ${total}. ${note}`;
  },
  View: Cab,
};
