import { clamp } from "./kit";

interface Ball {
  x: number;
  y: number;
  px: number;
  py: number;
  r: number;
  color: string;
}

/**
 * A few hundred balls that fall, stack and get shoved around. Position based, so the heap
 * settles instead of trembling, and hashed into cells so it stays cheap.
 */
export class Pile {
  /** How many balls have been let go. Tween this. */
  released = 0;
  balls: Ball[] = [];
  private queue: string[] = [];
  private cells = new Map<number, number[]>();
  private radius: number;

  constructor(
    private ctx: CanvasRenderingContext2D,
    private w: number,
    private h: number,
    private dpr: number,
    colors: Array<{ color: string; count: number }>,
    private head: { x: number; y: number; r: number },
    share = 0.4,
  ) {
    for (const { color, count } of colors) for (let i = 0; i < count; i++) this.queue.push(color);
    // Shuffle, so colours mix instead of arriving in strata.
    for (let i = this.queue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.queue[i], this.queue[j]] = [this.queue[j]!, this.queue[i]!];
    }
    const n = Math.max(1, this.queue.length);
    this.radius = clamp(Math.sqrt((share * 0.84 * w * h) / (Math.PI * n)), 7, Math.min(w, h) * 0.12);
  }

  get total() {
    return this.queue.length;
  }

  step(dt: number, shove: { x: number; y: number; vx: number; vy: number } | null) {
    const { w, h, head } = this;
    const want = Math.min(this.queue.length, Math.floor(this.released));
    while (this.balls.length < want) {
      const color = this.queue[this.balls.length]!;
      const r = this.radius * (0.86 + Math.random() * 0.28);
      const x = r + Math.random() * (w - r * 2);
      const y = -r - Math.random() * h * 0.35;
      this.balls.push({ x, y, px: x - (Math.random() - 0.5) * 2, py: y - 9, r, color });
    }
    const steps = 4;
    const t = dt / steps;
    const g = h * 3.4 * t * t;
    const size = this.radius * 2.3;
    for (let s = 0; s < steps; s++) {
      this.cells.clear();
      this.balls.forEach((b, i) => {
        const vx = clamp((b.x - b.px) * 0.994, -b.r, b.r);
        const vy = clamp((b.y - b.py) * 0.996, -b.r, b.r);
        b.px = b.x;
        b.py = b.y;
        b.x += vx;
        b.y += vy + g;
        const key = Math.floor(b.x / size) * 4096 + Math.floor((b.y + h) / size);
        const cell = this.cells.get(key);
        if (cell) cell.push(i);
        else this.cells.set(key, [i]);
      });
      this.balls.forEach((a, i) => {
        const cx = Math.floor(a.x / size);
        const cy = Math.floor((a.y + h) / size);
        for (let ox = -1; ox <= 1; ox++)
          for (let oy = -1; oy <= 1; oy++) {
            const cell = this.cells.get((cx + ox) * 4096 + cy + oy);
            if (!cell) continue;
            for (const j of cell) {
              if (j <= i) continue;
              const b = this.balls[j]!;
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const min = a.r + b.r;
              const d2 = dx * dx + dy * dy;
              if (d2 >= min * min || d2 === 0) continue;
              const d = Math.sqrt(d2);
              const push = ((min - d) / d) * 0.5;
              a.x -= dx * push;
              a.y -= dy * push;
              b.x += dx * push;
              b.y += dy * push;
              // A little rubbing, or the heap behaves like water.
              a.px += (a.x - a.px) * 0.012;
              b.px += (b.x - b.px) * 0.012;
            }
          }
        this.bump(a, head.x, head.y, head.r);
        if (shove) this.bump(a, shove.x, shove.y, this.radius + 46);
        if (a.x < a.r) a.x = a.r;
        else if (a.x > w - a.r) a.x = w - a.r;
        if (a.y > h - a.r) {
          a.y = h - a.r;
          a.px += (a.x - a.px) * 0.3;
        }
      });
    }
  }

  private bump(b: Ball, x: number, y: number, r: number) {
    const dx = b.x - x;
    const dy = b.y - y;
    const min = b.r + r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min || d2 === 0) return;
    const d = Math.sqrt(d2);
    b.x = x + (dx / d) * min;
    b.y = y + (dy / d) * min;
  }

  /** Runs the whole fall at once, for people who asked for less motion. */
  settle() {
    this.released = this.queue.length;
    for (let i = 0; i < 260; i++) this.step(1 / 60, null);
  }

  draw() {
    const { ctx, dpr, w, h } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const groups = new Map<string, Ball[]>();
    for (const b of this.balls) {
      const g = groups.get(b.color);
      if (g) g.push(b);
      else groups.set(b.color, [b]);
    }
    for (const [color, group] of groups) {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const b of group) {
        ctx.moveTo(b.x + b.r - 0.6, b.y);
        ctx.arc(b.x, b.y, b.r - 0.6, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }
}
