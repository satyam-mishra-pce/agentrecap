"use client";

import { forwardRef, useEffect, useId, useImperativeHandle, useRef } from "react";
import { lashColor, type CastMember } from "@/lib/cast";
import { Gaze, addGaze, type EyeParts, type MoodName } from "@/lib/gaze";

export interface ActorHandle {
  el: SVGSVGElement | null;
  look: (point: { x: number; y: number } | null) => void;
  mood: (name: MoodName, now?: boolean) => void;
  blink: () => void;
}

interface ActorProps {
  member: CastMember;
  legs?: boolean;
  mood?: MoodName;
  className?: string;
}

/** A living cast member. Eyes follow the pointer unless a scene takes them over. */
export const Actor = forwardRef<ActorHandle, ActorProps>(function Actor({ member, legs, mood = "rest", className }, ref) {
  const svg = useRef<SVGSVGElement>(null);
  const gaze = useRef<Gaze | null>(null);
  const id = useId().replace(/:/g, "");

  useEffect(() => {
    const root = svg.current;
    if (!root) return;
    const parts = member.eyes.map((_, i) => {
      const eye = root.querySelector(`[data-eye="${i}"]`)!;
      return {
        pupil: eye.querySelector("[data-pupil]"),
        top: eye.querySelector("[data-top]"),
        bottom: eye.querySelector("[data-bottom]"),
        lash: eye.querySelector("[data-lash]"),
      } as unknown as EyeParts;
    });
    const g = new Gaze(root, member, parts);
    g.mood(mood, true);
    gaze.current = g;
    return addGaze(g);
    // The mood prop is only the opening expression. Scenes change it through the handle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member]);

  useImperativeHandle(
    ref,
    () => ({
      el: svg.current,
      look: (point) => gaze.current?.look(point),
      mood: (name, now) => gaze.current?.mood(name, now),
      blink: () => gaze.current?.blink(),
    }),
    [],
  );

  return (
    <svg ref={svg} className={className} viewBox="0 0 240 240" overflow="visible" aria-hidden="true" focusable="false">
      {legs ? (
        <g data-legs="" fill={member.leg}>
          <rect data-leg="0" x="84" y="196" width="20" height="44" rx="10" />
          <rect data-leg="1" x="136" y="196" width="20" height="44" rx="10" />
        </g>
      ) : null}
      <g dangerouslySetInnerHTML={{ __html: member.body }} />
      {member.eyes.map((eye, i) => {
        const pr = eye.r * member.pupil;
        const span = eye.r * 2.6;
        return (
          <g key={i} data-eye={i}>
            <clipPath id={`${id}${i}`}>
              <circle cx={eye.x} cy={eye.y} r={eye.r} />
            </clipPath>
            <clipPath id={`${id}${i}l`}>
              <circle cx={eye.x} cy={eye.y} r={eye.r + 1} />
            </clipPath>
            <g clipPath={`url(#${id}${i})`}>
              <circle cx={eye.x} cy={eye.y} r={eye.r} fill={member.sclera} />
              <g data-pupil="" transform={`translate(${eye.x} ${eye.y})`}>
                <circle r={pr} fill={member.iris} />
                <circle cx={-pr * 0.34} cy={-pr * 0.36} r={pr * 0.27} fill={member.sclera} />
              </g>
            </g>
            <g clipPath={`url(#${id}${i}l)`} fill={member.skin}>
              <rect data-top="" x={eye.x - span} y={eye.y - eye.r - span} width={span * 2} height={span} />
              <rect data-bottom="" x={eye.x - span} y={eye.y + eye.r} width={span * 2} height={span} />
            </g>
            <path
              data-lash=""
              d={`M${eye.x - eye.r * 0.8} ${eye.y}q${eye.r * 0.8} ${eye.r * 0.6} ${eye.r * 1.6} 0`}
              fill="none"
              stroke={lashColor(member)}
              strokeWidth="7"
              strokeLinecap="round"
              style={{ opacity: 0 }}
            />
          </g>
        );
      })}
      {member.over ? <g dangerouslySetInnerHTML={{ __html: member.over }} /> : null}
    </svg>
  );
});
