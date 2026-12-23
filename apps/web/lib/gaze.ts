import { pupilTravel, type CastMember, type Eye } from "./cast";

/** One loop drives every pair of eyes on the page. */

export interface Mood {
  top: number;
  bottom: number;
  tilt: number;
  pupil: number;
}

const MOODS = {
  wide: { top: 0, bottom: 0, tilt: 0, pupil: 0.8 },
  happy: { top: 0, bottom: 0.42, tilt: 0, pupil: 1.1 },
  drowsy: { top: 0.62, bottom: 0.08, tilt: -8, pupil: 1 },
  angry: { top: 0.38, bottom: 0.12, tilt: 20, pupil: 0.8 },
  sly: { top: 0.42, bottom: 0.2, tilt: 0, pupil: 1 },
  sad: { top: 0.26, bottom: 0, tilt: -20, pupil: 1.15 },
  shut: { top: 1, bottom: 0, tilt: 0, pupil: 1 },
} satisfies Record<string, Mood>;

export type MoodName = keyof typeof MOODS | "rest";

export interface EyeParts {
  pupil: SVGGElement;
  top: SVGRectElement;
  bottom: SVGRectElement;
  lash: SVGPathElement;
}

export class Gaze {
  private x = 0;
  private y = 0;
  private lids: Mood;
  private want: Mood;
  private rest: Mood;
  private target: { x: number; y: number } | null = null;
  private free = true;
  private blinkAt = 0;
  private wanderAt = 0;
  private wander = { x: 0, y: 0 };
  private drawn = "";
  private pace = 8 + Math.random() * 9;

  constructor(
    private svg: SVGSVGElement,
    private member: CastMember,
    private parts: EyeParts[],
  ) {
    this.rest = { ...member.lid, pupil: 1 };
    this.want = this.rest;
    this.lids = { ...this.rest };
    this.blinkAt = time() + 0.8 + Math.random() * 4;
  }

  /** Hold the eyes on a screen point. Null hands them back to the pointer. */
  look(point: { x: number; y: number } | null) {
    this.target = point;
    this.free = point === null;
  }

  mood(name: MoodName, now = false) {
    this.want = name === "rest" ? this.rest : MOODS[name];
    if (now) this.lids = { ...this.want };
  }

  blink() {
    this.blinkAt = time();
  }

  tick(now: number, dt: number) {
    const box = this.svg.getBoundingClientRect();
    if (box.width === 0) return;
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height * 0.48;

    let aim = this.target;
    if (!aim && this.free && pointer.at > now - 4 && pointer.seen) aim = pointer;
    let lx: number;
    let ly: number;
    if (aim) {
      const dx = aim.x - cx;
      const dy = aim.y - cy;
      const d = Math.hypot(dx, dy) || 1;
      const k = d / (d + box.width * 0.32);
      lx = (dx / d) * k;
      ly = (dy / d) * k;
    } else {
      if (now > this.wanderAt) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() < 0.35 ? 0 : 0.8;
        this.wander = { x: Math.cos(a) * r, y: Math.sin(a) * r * 0.6 };
        this.wanderAt = now + 0.8 + Math.random() * 2.4;
      }
      lx = this.wander.x;
      ly = this.wander.y;
    }
    const follow = 1 - Math.exp(-dt * this.pace);
    this.x += (lx - this.x) * follow;
    this.y += (ly - this.y) * follow;

    const ease = 1 - Math.exp(-dt * 16);
    const l = this.lids;
    l.top += (this.want.top - l.top) * ease;
    l.bottom += (this.want.bottom - l.bottom) * ease;
    l.tilt += (this.want.tilt - l.tilt) * ease;
    l.pupil += (this.want.pupil - l.pupil) * ease;

    let shut = 0;
    const since = now - this.blinkAt;
    if (since >= 0) {
      if (since > 0.17) this.blinkAt = now + 1.4 + Math.random() * 5;
      else shut = Math.sin((since / 0.17) * Math.PI);
    }
    const top = l.top + shut * (1 - l.top);

    const state = `${this.x.toFixed(3)}|${this.y.toFixed(3)}|${top.toFixed(3)}|${l.bottom.toFixed(3)}|${l.tilt.toFixed(1)}|${l.pupil.toFixed(3)}`;
    if (state === this.drawn) return;
    this.drawn = state;
    this.member.eyes.forEach((eye: Eye, i) => {
      const part = this.parts[i];
      if (!part) return;
      const travel = pupilTravel(eye, this.member.pupil);
      part.pupil.setAttribute(
        "transform",
        `translate(${(eye.x + this.x * travel).toFixed(2)} ${(eye.y + this.y * travel).toFixed(2)}) scale(${l.pupil.toFixed(3)})`,
      );
      const side = i === 0 ? 1 : -1;
      part.top.setAttribute(
        "transform",
        `rotate(${(side * l.tilt * (1 - shut)).toFixed(2)} ${eye.x} ${eye.y}) translate(0 ${(eye.r * 2 * top).toFixed(2)})`,
      );
      part.bottom.setAttribute("transform", `translate(0 ${(-eye.r * 2 * l.bottom).toFixed(2)})`);
      part.lash.style.opacity = top > 0.95 ? "1" : "0";
    });
  }
}

const pointer = { x: 0, y: 0, at: -1e9, seen: false };
const pairs = new Set<Gaze>();
let raf = 0;
let last = 0;

const time = () => (typeof performance === "undefined" ? 0 : performance.now() / 1000);

function onMove(e: PointerEvent) {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  pointer.at = time();
  pointer.seen = true;
}

function loop() {
  raf = requestAnimationFrame(loop);
  const now = time();
  const dt = Math.min(0.05, now - last);
  last = now;
  for (const gaze of pairs) gaze.tick(now, dt);
}

export function addGaze(gaze: Gaze): () => void {
  if (pairs.size === 0) {
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onMove, { passive: true });
    last = time();
    raf = requestAnimationFrame(loop);
  }
  pairs.add(gaze);
  return () => {
    pairs.delete(gaze);
    if (pairs.size === 0) {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onMove);
    }
  };
}
