import { fitCanvas } from "./kit";

interface Sheet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  tone: number;
  /** Distance covered since the last print. */
  gone: number;
}

const TONES = ["#ffd21f", "#ff6fb0", "#8fe3ff", "#ff8a3d", "#ffffff"];
const BAR = 0.24;

/** Permission windows that bounce off the floor and never clean up after themselves. */
export class Cascade {
  sheets: Sheet[] = [];
  private ctx: CanvasRenderingContext2D;
  private prints: HTMLCanvasElement[];
  private w: number;
  private h: number;
  private dpr: number;
  private sw: number;
  private sh: number;
  private thrown = 0;

  constructor(canvas: HTMLCanvasElement, words: { ask: string; yes: string; no: string }, family: string, width: number) {
    this.ctx = canvas.getContext("2d")!;
    const { w, h, dpr } = fitCanvas(canvas);
    [this.w, this.h, this.dpr] = [w, h, dpr];
    this.sw = width;
    this.sh = width * 0.66;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.prints = TONES.map((tone) => this.print(tone, words, family));
  }

  /** Each window is drawn once and stamped from then on. */
  private print(tone: string, words: { ask: string; yes: string; no: string }, family: string) {
    const { sw: w, sh: h, dpr } = this;
    const sheet = document.createElement("canvas");
    sheet.width = Math.ceil(w * dpr);
    sheet.height = Math.ceil(h * dpr);
    const c = sheet.getContext("2d")!;
    c.scale(dpr, dpr);
    const line = Math.max(2, w * 0.016);
    const box = (x: number, y: number, bw: number, bh: number, r: number, fill: string) => {
      c.fillStyle = fill;
      c.beginPath();
      c.roundRect(x, y, bw, bh, r);
      c.fill();
    };
    box(0, 0, w, h, w * 0.07, "#17110f");
    box(line, line, w - line * 2, h - line * 2, w * 0.058, tone);
    c.fillStyle = "#17110f";
    c.fillRect(line, h * BAR - line, w - line * 2, line);
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.arc(w * (0.09 + i * 0.075), h * BAR * 0.5, w * 0.022, 0, Math.PI * 2);
      c.fill();
    }
    c.font = `900 ${w * 0.125}px ${family}`;
    c.textBaseline = "middle";
    c.fillText(words.ask, w * 0.07, h * 0.44);
    c.font = `900 ${w * 0.085}px ${family}`;
    c.textAlign = "center";
    c.fillText(words.no, w * 0.36, h * 0.785);
    box(w * 0.53, h * 0.64, w * 0.4, h * 0.27, w * 0.05, "#17110f");
    c.fillStyle = tone;
    c.fillText(words.yes, w * 0.73, h * 0.785);
    return sheet;
  }

  throw(x: number, y: number, vx: number, vy: number) {
    // The oldest go first. They have been off screen for a while anyway.
    if (this.sheets.length > 40) this.sheets.shift();
    this.sheets.push({ x: x - this.sw / 2, y: y - this.sh / 2, vx, vy, tone: this.thrown++ % TONES.length, gone: 1e3 });
  }

  /** Moves everything on and prints it wherever it went. */
  step(dt: number) {
    const { ctx, w, h, sw, sh } = this;
    const floor = h - sh;
    for (const s of this.sheets) {
      // Prints are a fixed distance apart, so a slow frame does not leave a gap in the trail.
      const parts = Math.max(1, Math.ceil((Math.hypot(s.vx, s.vy) * dt) / 11));
      const t = dt / parts;
      for (let i = 0; i < parts; i++) {
        s.vy += h * 2.5 * t;
        const dx = s.vx * t;
        let dy = s.vy * t;
        if (s.y + dy > floor) {
          dy = floor - s.y;
          s.vy *= -0.8;
        }
        s.x += dx;
        s.y += dy;
        s.gone += Math.hypot(dx, dy);
        if (s.gone < 11) continue;
        s.gone = 0;
        ctx.drawImage(this.prints[s.tone]!, s.x, s.y, sw, sh);
      }
    }
    this.sheets = this.sheets.filter((s) => s.x > -sw && s.x < w);
  }
}
