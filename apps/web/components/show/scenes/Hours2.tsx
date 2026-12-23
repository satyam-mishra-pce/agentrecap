"use client";

import { formatHour } from "@agentrecap/shared";
import { useRef } from "react";
import { Actor, type ActorHandle } from "@/components/Actor";
import { groundFor } from "@/lib/cast";
import { scale, sound } from "@/lib/sound";
import { Fit, INK, Words, clamp, hear, loop, note, say, usePointer, useScene, type SceneProps } from "../kit";
import type { Take } from "../variants";

/** Twenty-four hours in one stack of lettering. The busy ones sit on the quiet ones until they are flat. */
function Squeeze({ data, lead }: SceneProps) {
  const clock24 = data.clock!;
  const actor = useRef<ActorHandle>(null);
  const tally = useRef<HTMLParagraphElement>(null);
  const pointer = usePointer();

  const root = useScene((tl, el, clock) => {
    const wall = el.querySelector<HTMLElement>(".hours2__wall")!;
    const rider = el.querySelector<HTMLElement>(".hours2__lead")!;
    const rows = Array.from(el.querySelectorAll<HTMLElement>(".hours2__row"));
    const box = { left: wall.offsetLeft, top: wall.offsetTop, right: wall.offsetLeft + wall.offsetWidth };
    const H = wall.offsetHeight;
    const sum = clock24.hours.reduce((a, b) => a + b, 0);
    const share = clock24.hours.map((n) => n / sum);
    const sliver = H * 0.007;
    const extra = H * 0.24;
    const pool = H - sliver * 24 - extra;
    // Rows are set at the size of the biggest one, so every other row is that lettering pressed down.
    const full = sliver + pool * Math.max(...share) + extra * 0.96;
    wall.style.setProperty("--row", `${full}px`);
    const size = rider.offsetWidth;
    const height = new Array<number>(24).fill(H / 24);
    const speed = new Array<number>(24).fill(0);
    const real = new Array<number>(24).fill(0);
    const at = { hour: -1.5, open: 0 };
    const peak = clock24.peak + 0.5;
    let free = false;
    let shown = -1;
    let ride = -1;
    let fall = 0;

    // On a narrow wall the lettering runs out of width first, so it is pulled up to fill its row.
    const fill = () => {
      for (const row of rows) {
        const fit = row.firstElementChild as HTMLElement;
        const cap = parseFloat(fit.style.getPropertyValue("--size")) * 0.675;
        if (cap > 0) row.style.setProperty("--fill", String(fit.offsetHeight / cap));
      }
    };
    const sized = new ResizeObserver(() => fill());
    sized.observe(rows[0]!.firstElementChild!);
    void document.fonts.ready.then(() => requestAnimationFrame(fill));

    const frame = (dt: number, time: number) => {
      const p = pointer.current;
      let focus = at.hour;
      if (free && p && performance.now() - p.at < 2600 && p.x > box.left - 40 && p.x < box.right + size) {
        let y = box.top;
        focus = 23.5;
        for (let i = 0; i < 24; i++) {
          y += height[i]!;
          if (p.y < y) {
            focus = i + 0.5;
            break;
          }
        }
      }
      const pull = height.map((_, i) => Math.exp(-(((i + 0.5 - focus) / 0.5) ** 2)));
      const pulls = Math.max(0.6, pull.reduce((a, b) => a + b, 0));
      let total = 0;
      for (let i = 0; i < 24; i++) {
        if (at.hour > i) real[i] = real[i]! + (1 - real[i]!) * (1 - Math.exp(-dt * 8));
        const part = 1 / 24 + (share[i]! - 1 / 24) * real[i]!;
        const want = sliver + pool * part + (extra * pull[i]! * at.open) / pulls + (extra * (1 - at.open)) / 24 + Math.sin(time * 1.4 + i * 0.7) * H * 0.0018;
        speed[i] = speed[i]! + ((want - height[i]!) * 190 - speed[i]! * 15) * dt;
        height[i] = Math.max(1.5, height[i]! + speed[i]! * dt);
        total += height[i]!;
      }
      const lit = clamp(Math.floor(focus), 0, 23);
      let y = 0;
      let seat = 0;
      for (let i = 0; i < 24; i++) {
        const tall = (height[i]! / total) * H;
        rows[i]!.style.transform = `translate3d(0, ${y}px, 0) scaleY(${tall / full})`;
        if (i === lit) seat = y + tall / 2;
        y += tall;
      }
      if (lit !== shown) {
        rows[shown]?.removeAttribute("data-on");
        rows[lit]!.setAttribute("data-on", "");
        shown = lit;
        // The day as a tune: the busier the hour, the higher and louder its note.
        if (!clock.reduced) {
          const busy = clock24.hours[lit]! / Math.max(...clock24.hours);
          sound.sfx("wood", { semi: scale(Math.round(busy * 9) - 3), gain: 0.4 + busy * 0.6, pan: lit / 16 - 0.72 });
        }
        if (tally.current) tally.current.textContent = clock24.tally(clock24.hours[lit]!);
      }
      // The lead rides whichever row is open, with the weight of somebody in a lift.
      const goal = clamp(seat - size * 0.55, 0, H - size);
      if (ride < 0) ride = goal;
      fall += ((goal - ride) * 120 - fall * 13) * dt;
      ride = Math.max(0, ride + fall * dt);
      const squash = clamp(fall / 2600, -0.22, 0.22);
      rider.style.transform = `translate3d(0, ${ride}px, 0) scale(${1 - squash * 0.7}, ${1 + squash})`;
    };

    if (clock.reduced) {
      Object.assign(at, { hour: 24, open: 1 });
      for (let i = 0; i < 60; i++) frame(1 / 60, 0);
      at.hour = peak;
      for (let i = 0; i < 200; i++) frame(1 / 60, 0);
    }
    const stop = clock.reduced ? () => {} : loop(clock, frame);
    tl.fromTo(".hours2__wall", { xPercent: -106 }, { xPercent: 0, duration: 0.75, ease: "power4.out" }, 0)
      .fromTo(".hours2__lead svg", { scale: 0 }, { scale: 1, duration: 0.8, ease: "elastic.out(1, 0.55)", transformOrigin: "50% 50%" }, 0.35)
      .to(at, { open: 1, duration: 0.5, ease: "power2.out" }, 0.6)
      .to(at, { hour: 24.2, duration: 2.5, ease: "sine.inOut" }, 0.6)
      .call(() => actor.current?.mood("wide"), [], 1)
      .to(at, { hour: peak, duration: clamp(0.35 + (24 - clock24.peak) * 0.035, 0.35, 1.1), ease: "power3.inOut" }, 3.15)
      .call(() => {
        free = true;
        actor.current?.mood("sly");
      }, [], 4.3);
    hear(tl, "whoosh", 0, { pan: -0.5 });
    hear(tl, "thud", 0.24);
    hear(tl, "pop", 0.4);
    hear(tl, "bell", 3.2 + clamp(0.35 + (24 - clock24.peak) * 0.035, 0.35, 1.1), { semi: 7, duck: 0.15 });
    say(tl, ".hours2__line", 3.9);
    note(tl, ".hours2__note", 4.5);
    return () => {
      stop();
      sized.disconnect();
    };
  });

  return (
    <section ref={root} className="scene hours2">
      <div className="hours2__wall" aria-hidden="true">
        {clock24.hours.map((_, hour) => (
          <div key={hour} className="hours2__row">
            <Fit sizer={formatHour(hour)}>{formatHour(hour)}</Fit>
          </div>
        ))}
      </div>
      <div className="hours2__shaft">
        <div className="hours2__lead">
          <Actor ref={actor} member={lead} />
        </div>
      </div>
      <div className="hours2__copy">
        <p className="hours2__tally" ref={tally} aria-hidden="true">
          {clock24.tally(clock24.hours[clock24.peak]!)}
        </p>
        <h2>
          <Words className="line hours2__line">{clock24.line}</Words>
        </h2>
        <p className="note hours2__note">{clock24.note}</p>
      </div>
    </section>
  );
}

export const hours2: Take = {
  color: ({ lead }) => groundFor(lead, ["#d8f53c", "#7fd3ff"]),
  ink: () => INK,
  hold: () => 8.4,
  said: ({ data }) => `${formatHour(data.clock!.peak)} won the day. ${data.clock!.line} ${data.clock!.note}`,
  View: Squeeze,
};
