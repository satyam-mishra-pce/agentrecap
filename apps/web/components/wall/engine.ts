import { CAST, castSvg, svgDataUrl, type CastMember } from "@/lib/cast";
import type { Face } from "./faces";
import { FRAGMENT, VERTEX } from "./shaders";

export interface Opening {
  slug: string;
  bg: string;
  ink: string;
  member: CastMember;
  /** Card rectangle on screen at the moment it was tapped. */
  rect: { x: number; y: number; w: number; h: number };
}

export interface WallOptions {
  family: string;
  /** The calm in the middle: centre and half-size of the space the wall flows around. */
  clearing: () => { x: number; y: number; a: number; b: number };
  onOpen: (opening: Opening, newTab: boolean) => void;
  still: boolean;
  /** Start with this recap in view, and have everyone look at it. */
  newcomer: string | null;
}

interface Card {
  face: number;
  seen: number;
  seed: number;
  born: number;
  lean: number;
  leanV: number;
  squash: number;
  squashV: number;
  hover: number;
  hoverV: number;
  lookX: number;
  lookY: number;
  wanderX: number;
  wanderY: number;
  wanderAt: number;
  blinkAt: number;
  // Last drawn frame, kept for hit testing.
  x: number;
  y: number;
  m: [number, number, number, number];
  w: number;
  h: number;
}

const STRIDE = 32;
const MAX_CARDS = 220;
const TRAIL = 48;
const SPRITE = 384;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function hash(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/**
 * An endless wall of posters on WebGL2. Everything is one instanced draw: the paper,
 * the lettering, the character and its eyes are resolved per pixel, so sixty faces can
 * watch the pointer without the browser repainting anything.
 */
export class Wall {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private buffer: WebGLBuffer | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private data = new Float32Array(MAX_CARDS * STRIDE);
  private cards = new Map<string, Card>();
  private columns = new Map<number, { order: number[]; tops: number[]; period: number }>();

  private width = 0;
  private height = 0;
  private dpr = 1;
  private unit = 250;
  private gap = 14;

  private pan = { x: 0, y: 0 };
  private aim = { x: 0, y: 0 };
  private vel = { x: 0, y: 0 };
  private flow = { x: 0, y: 0 };
  private trail: Array<{ t: number; x: number; y: number }> = [];
  private grab = { x: 0, y: 0 };

  private pointer = { x: 0, y: 0, active: false, movedAt: -1e9 };
  private drag: null | { id: number; x: number; y: number; far: number; at: number; samples: Array<[number, number, number]> } = null;
  private hovered: string | null = null;
  private focus: null | { x: number; y: number; until: number } = null;
  private winkAt = -1e9;

  private raf = 0;
  private last = 0;
  private clock = 0;
  private alive = true;
  private offs: Array<() => void> = [];

  private canvas: HTMLCanvasElement;

  constructor(
    private host: HTMLElement,
    private faces: Face[],
    private options: WallOptions,
  ) {
    // A canvas of its own: a context that has been let go cannot be picked up again.
    const canvas = document.createElement("canvas");
    canvas.className = "wall";
    canvas.setAttribute("aria-hidden", "true");
    this.canvas = canvas;
    const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: "high-performance" });
    if (!gl) throw new Error("WebGL2 unavailable");
    this.gl = gl;
    host.prepend(canvas);
  }

  async start() {
    this.resize();
    await this.build();
    if (!this.alive) return;
    this.listen();
    this.introduce();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  /** Slides the wall so the newcomer's poster stands beside the title. */
  private introduce() {
    const { newcomer } = this.options;
    if (!newcomer) return;
    const { x, y, a, b } = this.options.clearing();
    const wide = this.width > this.height;
    for (let i = 0; i < this.faces.length; i++) {
      const col = this.column(i);
      const k = col.order.findIndex((f) => this.faces[f]!.slug === newcomer);
      if (k === -1) continue;
      const h = this.faces[col.order[k]!]!.ratio * this.unit;
      const spot = wide ? { x: x + a + this.unit * 0.72, y } : { x, y: y - b - h * 0.62 };
      const rest = { x: i * (this.unit + this.gap) + this.unit / 2, y: col.tops[k]! + hash(i * 7919 + 13) * col.period + h / 2 };
      this.pan = { x: spot.x - rest.x, y: spot.y - rest.y };
      this.aim = { ...this.pan };
      this.shown = `${i}:${k}`;
      return;
    }
  }
  private shown: string | null = null;

  destroy() {
    this.alive = false;
    cancelAnimationFrame(this.raf);
    for (const off of this.offs) off();
    this.canvas.remove();
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  /** Everyone turns to look at one spot for a moment. */
  stare(x: number, y: number, ms: number) {
    this.focus = { x, y, until: this.clock + ms / 1000 };
  }

  wink() {
    this.winkAt = this.clock;
  }

  // -- setup ---------------------------------------------------------------

  private resize = () => {
    this.width = this.host.clientWidth;
    this.height = this.host.clientHeight;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    const unit = clamp(this.width * 0.148, 138, 270);
    if (unit !== this.unit) {
      this.unit = unit;
      this.gap = unit * 0.055;
      this.columns.clear();
    }
  };

  private async build() {
    const { gl } = this;
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "shader");
      return shader;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT(CAST.length)));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "link");
    this.program = program;
    gl.useProgram(program);
    for (const name of ["uView", "uText", "uCast", "uTextScale", "uEyes", "uSclera", "uIris", "uSkin", "uOver"]) {
      this.uniforms[name] = gl.getUniformLocation(program, name);
    }

    // A grid rather than a quad so each poster can bow with the motion.
    const N = 6;
    const verts: number[] = [];
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const [a, b, c, d] = [i / N, j / N, (i + 1) / N, (j + 1) / N];
        verts.push(a, b, c, b, a, d, a, d, c, b, c, d);
      }
    this.vertexCount = verts.length / 2;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < STRIDE / 4; i++) {
      gl.enableVertexAttribArray(i + 1);
      gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
      gl.vertexAttribDivisor(i + 1, 1);
    }

    await Promise.all([this.loadLettering(), this.loadCast()]);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  private vertexCount = 6;

  private async loadLettering() {
    const { gl, faces } = this;
    const { family } = this.options;
    await Promise.all([document.fonts.load(`900 40px ${family}`), document.fonts.load(`700 40px ${family}`)]).catch(() => {});
    const w = Math.round(clamp(this.unit * this.dpr, 256, 576));
    const tallest = Math.max(...faces.map((f) => f.ratio));
    const h = Math.ceil(w * tallest);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture());
    const levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.R8, w, h, faces.length);
    const sheet = document.createElement("canvas");
    sheet.width = w;
    sheet.height = h;
    const ctx = sheet.getContext("2d", { alpha: false, willReadFrequently: true })!;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    faces.forEach((face, layer) => {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#fff";
      ctx.textBaseline = "alphabetic";
      face.paint(ctx, w, w * face.ratio, family);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, w, h, 1, gl.RED, gl.UNSIGNED_BYTE, sheet);
    });
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(this.uniforms.uText!, 0);
    gl.uniform1f(this.uniforms.uTextScale!, tallest);
  }

  private async loadCast() {
    const { gl } = this;
    const sheets: string[] = [];
    const over = new Float32Array(CAST.length).fill(-1);
    CAST.forEach((member) => sheets.push(castSvg({ ...member, over: undefined }, { eyes: false, size: SPRITE })));
    CAST.forEach((member, i) => {
      if (!member.over) return;
      over[i] = sheets.length;
      sheets.push(castSvg({ ...member, body: "" }, { eyes: false, size: SPRITE }));
    });
    const images = await Promise.all(
      sheets.map(async (svg) => {
        const img = new Image();
        img.src = svgDataUrl(svg);
        await img.decode();
        return img;
      }),
    );
    if (!this.alive) return;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture());
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(SPRITE)) + 1, gl.RGBA8, SPRITE, SPRITE, sheets.length);
    const sheet = document.createElement("canvas");
    sheet.width = sheet.height = SPRITE;
    const ctx = sheet.getContext("2d", { willReadFrequently: true })!;
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    images.forEach((img, layer) => {
      ctx.clearRect(0, 0, SPRITE, SPRITE);
      ctx.drawImage(img, 0, 0, SPRITE, SPRITE);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, SPRITE, SPRITE, 1, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    });
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(this.uniforms.uCast!, 1);
    const flat = (pick: (m: CastMember) => number[]) => new Float32Array(CAST.flatMap(pick));
    gl.uniform4fv(this.uniforms.uEyes!, flat((m) => m.eyes.flatMap((e) => [e.x, e.y, e.r, m.pupil])));
    gl.uniform3fv(this.uniforms.uSclera!, flat((m) => rgb(m.sclera)));
    gl.uniform3fv(this.uniforms.uIris!, flat((m) => rgb(m.iris)));
    gl.uniform3fv(this.uniforms.uSkin!, flat((m) => rgb(m.skin)));
    gl.uniform1fv(this.uniforms.uOver!, over);
  }

  // -- input ---------------------------------------------------------------

  private listen() {
    const { host } = this;
    const on = <K extends keyof HTMLElementEventMap>(target: EventTarget, type: K | string, fn: (e: never) => void, opts?: AddEventListenerOptions) => {
      target.addEventListener(type, fn as EventListener, opts);
      this.offs.push(() => target.removeEventListener(type, fn as EventListener, opts));
    };
    const local = (e: PointerEvent): [number, number] => {
      const r = host.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };

    on(host, "pointerdown", (e: PointerEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("a,button,input,[data-solid]")) return;
      const [x, y] = local(e);
      this.drag = { id: e.pointerId, x, y, far: 0, at: performance.now(), samples: [[performance.now(), x, y]] };
      this.grab = { x, y };
      this.aim = { ...this.pan };
      this.vel = { x: 0, y: 0 };
      this.pointer = { x, y, active: true, movedAt: this.clock };
      host.setPointerCapture(e.pointerId);
      host.dataset.dragging = "";
    });
    on(window, "pointermove", (e: PointerEvent) => {
      const [x, y] = local(e);
      this.pointer = { x, y, active: true, movedAt: this.clock };
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      const dx = x - d.x;
      const dy = y - d.y;
      this.aim.x += dx;
      this.aim.y += dy;
      d.far += Math.hypot(dx, dy);
      d.x = x;
      d.y = y;
      d.samples.push([performance.now(), x, y]);
      if (d.samples.length > 8) d.samples.shift();
    });
    const release = (e: PointerEvent) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      this.drag = null;
      delete host.dataset.dragging;
      const now = performance.now();
      if (e.type === "pointerup" && d.far < 7 && now - d.at < 420) {
        this.open(d.x, d.y, e.metaKey || e.ctrlKey);
        return;
      }
      const recent = d.samples.filter(([t]) => now - t < 90);
      const a = recent[0];
      const b = recent[recent.length - 1];
      if (a && b && b[0] > a[0]) {
        const s = (b[0] - a[0]) / 1000;
        this.vel.x = clamp((b[1] - a[1]) / s, -5200, 5200);
        this.vel.y = clamp((b[2] - a[2]) / s, -5200, 5200);
      }
    };
    on(host, "pointerup", release);
    on(host, "pointercancel", release);
    on(document.documentElement, "pointerleave", () => {
      if (!this.drag) this.pointer.active = false;
    });
    on(
      host,
      "wheel",
      (e: WheelEvent) => {
        e.preventDefault();
        const k = e.deltaMode === 1 ? 18 : 1;
        this.grab = { x: this.pointer.x, y: this.pointer.y };
        this.aim.x -= e.deltaX * k;
        this.aim.y -= e.deltaY * k;
        this.vel = { x: 0, y: 0 };
        this.wheelAt = this.clock;
      },
      { passive: false },
    );
    on(window, "keydown", (e: KeyboardEvent) => {
      const step = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (!step || (e.target as HTMLElement).closest?.("input,textarea,select")) return;
      e.preventDefault();
      this.grab = { x: this.width / 2, y: this.height / 2 };
      this.vel.x = clamp(this.vel.x + step[0]! * 900, -2600, 2600);
      this.vel.y = clamp(this.vel.y + step[1]! * 900, -2600, 2600);
    });
    on(document, "visibilitychange", () => {
      cancelAnimationFrame(this.raf);
      if (document.hidden || !this.alive) return;
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    });
    on(this.canvas, "webglcontextlost", (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(this.raf);
    });
    on(this.canvas, "webglcontextrestored", () => {
      if (!this.alive) return;
      void this.build().then(() => {
        this.last = performance.now();
        this.raf = requestAnimationFrame(this.frame);
      });
    });
    const watch = new ResizeObserver(this.resize);
    watch.observe(host);
    this.offs.push(() => watch.disconnect());
  }
  private wheelAt = -1e9;

  private cardAt(x: number, y: number): string | null {
    let hit: string | null = null;
    for (const [key, c] of this.cards) {
      if (c.seen !== this.stamp || c.w === 0) continue;
      const [a, b, cc, d] = c.m;
      const det = a * d - b * cc;
      if (Math.abs(det) < 1e-4) continue;
      const dx = x - c.x;
      const dy = y - c.y;
      const u = (d * dx - cc * dy) / det;
      const v = (-b * dx + a * dy) / det;
      if (Math.abs(u) <= c.w / 2 && Math.abs(v) <= c.h / 2) {
        if (key === this.hovered) return key;
        hit = key;
      }
    }
    return hit;
  }

  private open(x: number, y: number, newTab: boolean) {
    const key = this.cardAt(x, y);
    const card = key ? this.cards.get(key) : null;
    if (!card) return;
    const face = this.faces[card.face]!;
    const s = Math.hypot(card.m[0], card.m[1]);
    const w = card.w * s;
    const h = card.h * s;
    const r = this.host.getBoundingClientRect();
    this.options.onOpen(
      {
        slug: face.slug,
        bg: face.bg,
        ink: face.ink,
        member: face.member,
        rect: { x: r.left + card.x - w / 2, y: r.top + card.y - h / 2, w, h },
      },
      newTab,
    );
  }

  // -- layout --------------------------------------------------------------

  /** Each column cycles through every poster from a different starting point. */
  private column(i: number) {
    const count = this.faces.length;
    let col = this.columns.get(i);
    if (!col) {
      const stride = count > 4 ? Math.max(1, Math.round(count * 0.382)) : 1;
      const from = (((i * stride) % count) + count) % count;
      const order: number[] = [];
      const tops: number[] = [];
      let y = 0;
      for (let k = 0; k < count; k++) {
        const f = (from + k) % count;
        order.push(f);
        tops.push(y);
        y += this.faces[f]!.ratio * this.unit + this.gap;
      }
      col = { order, tops, period: y };
      this.columns.set(i, col);
    }
    return col;
  }

  private past(ago: number): { x: number; y: number } {
    const t = this.clock - ago;
    const trail = this.trail;
    for (let i = trail.length - 1; i > 0; i--) {
      const b = trail[i]!;
      const a = trail[i - 1]!;
      if (a.t <= t) {
        const k = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 1;
        return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
      }
    }
    return trail[0] ?? this.pan;
  }

  // -- frame ---------------------------------------------------------------

  private stamp = 0;

  private frame = (now: number) => {
    if (!this.alive) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.034, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    this.clock += dt;
    this.stamp++;
    this.move(dt);
    const count = this.arrange(dt);
    this.draw(count);
  };

  private move(dt: number) {
    const { still } = this.options;
    if (!this.drag) {
      const friction = Math.exp(-dt * 2.1);
      this.vel.x *= friction;
      this.vel.y *= friction;
      // Left alone, the wall drifts.
      const calm = still || this.clock - this.wheelAt < 1.2 || (this.shown && this.clock < 6) ? 0 : clamp(1 - Math.hypot(this.vel.x, this.vel.y) / 160, 0, 1);
      const a = this.clock * 0.045;
      this.aim.x += (this.vel.x + Math.cos(a) * -17 * calm) * dt;
      this.aim.y += (this.vel.y + Math.sin(a * 1.3 + 0.6) * -13 * calm) * dt;
    }
    const ease = 1 - Math.exp(-dt * (this.drag ? 26 : 16));
    const px = this.pan.x;
    const py = this.pan.y;
    this.pan.x += (this.aim.x - this.pan.x) * ease;
    this.pan.y += (this.aim.y - this.pan.y) * ease;
    const smooth = 1 - Math.exp(-dt * 20);
    this.flow.x += ((this.pan.x - px) / dt - this.flow.x) * smooth;
    this.flow.y += ((this.pan.y - py) / dt - this.flow.y) * smooth;
    this.trail.push({ t: this.clock, x: this.pan.x, y: this.pan.y });
    if (this.trail.length > TRAIL) this.trail.shift();
  }

  private arrange(dt: number): number {
    const { unit, gap, width, height, faces, options, flow, clock } = this;
    if (faces.length === 0) return 0;
    const pitch = unit + gap;
    const hole = options.clearing();
    const speed = Math.hypot(flow.x, flow.y);
    // How long a tug takes to travel one pixel. Far posters answer later, like cloth.
    const lag = options.still ? 0 : Math.min(1 / 7000, 0.26 / Math.max(1, speed));
    const reach = pitch * 1.25 + speed * lag * Math.max(width, height) * 0.5;
    // Everyone watches the newcomer for a few seconds, and the wall holds still for it.
    const guest = this.shown && clock < 6 ? this.cards.get(this.shown) : null;
    if (guest && guest.w) this.focus = { x: guest.x, y: guest.y, until: clock + 0.1 };
    const idle = !this.pointer.active || clock - this.pointer.movedAt > 4;
    const staring = this.focus && this.focus.until > clock ? this.focus : null;
    const targetX = staring ? staring.x : this.pointer.x;
    const targetY = staring ? staring.y : this.pointer.y;

    this.hovered = this.drag || !this.pointer.active || this.coarse ? null : this.cardAt(this.pointer.x, this.pointer.y);
    this.host.dataset.over = this.hovered ? "card" : "";

    let count = 0;
    const raised: number[][] = [];
    const firstCol = Math.floor((-reach - this.pan.x) / pitch);
    const lastCol = Math.ceil((width + reach - this.pan.x) / pitch);

    for (let i = firstCol; i <= lastCol; i++) {
      const col = this.column(i);
      const phase = hash(i * 7919 + 13) * col.period;
      const fromY = -reach - unit - this.pan.y - phase;
      const toY = height + reach - this.pan.y - phase;
      let turn = Math.floor(fromY / col.period);
      let k = 0;
      while (true) {
        const y0 = turn * col.period + col.tops[k]!;
        if (y0 > toY) break;
        const f = col.order[k]!;
        const face = faces[f]!;
        const h = face.ratio * unit;
        const row = turn * col.order.length + k;
        if (++k === col.order.length) {
          k = 0;
          turn++;
        }
        if (y0 + h < fromY) continue;

        // Resting place, then the tug, then the flow around the clearing.
        const restX = i * pitch + unit / 2;
        const restY = y0 + phase + h / 2;
        const gx = restX + this.pan.x - this.grab.x;
        const gy = restY + this.pan.y - this.grab.y;
        const far = Math.hypot(gx, gy) || 1;
        const lagged = lag > 0 ? this.past(far * lag) : this.pan;
        let x = restX + lagged.x;
        let y = restY + lagged.y;

        const rx = x - hole.x;
        const ry = y - hole.y;
        // The clearing is grown by part of the poster's own size, so no corner reaches the words.
        const ha = hole.a + unit * 0.34;
        const hb = hole.b + h * 0.34;
        const rho = Math.pow(Math.pow(Math.abs(rx) / ha, 3) + Math.pow(Math.abs(ry) / hb, 3), 1 / 3) || 1e-4;
        const pushed = Math.pow(Math.pow(rho, 4.2) + 1, 1 / 4.2);
        const push = pushed / rho;
        let scale = Math.pow(rho / pushed, 1.15);
        x = hole.x + rx * push;
        y = hole.y + ry * push;
        if (x < -unit || x > width + unit || y < -h || y > height + h) continue;
        if (scale < 0.05) continue;

        const key = `${i}:${row}`;
        let c = this.cards.get(key);
        if (!c) {
          const seed = hash(i * 92821 + row * 68917);
          c = {
            face: f, seen: 0, seed, born: clock, lean: 0, leanV: 0, squash: 0, squashV: 0, hover: 0, hoverV: 0,
            lookX: 0, lookY: 0, wanderX: 0, wanderY: 0, wanderAt: 0, blinkAt: clock + 1.5 + seed * 5,
            x, y, m: [1, 0, 0, 1], w: 0, h: 0,
          };
          this.cards.set(key, c);
        }
        c.seen = this.stamp;

        // Entrance: the wall bursts out of the title, then everybody opens their eyes.
        let open = 1;
        if (clock < 3.2 && !options.still) {
          const delay = 0.1 + Math.hypot(rx / hole.a, ry / hole.b) * 0.11 + c.seed * 0.08;
          const t = clock - delay;
          const grow = t <= 0 ? 0 : 1 - Math.exp(-t * 6.2) * Math.cos(t * 9.5);
          scale *= Math.max(0, grow);
          const out = t <= 0 ? 0 : 1 - Math.exp(-t * 5);
          x = hole.x + (x - hole.x) * (0.35 + 0.65 * out);
          y = hole.y + (y - hole.y) * (0.35 + 0.65 * out);
          open = clamp((t - 0.62) * 7, 0, 1);
          if (scale < 0.02) continue;
        }

        this.think(c, dt, idle && !staring, targetX, targetY, x, y, key === this.hovered || (c === guest && clock > 1.2));

        const lift = c.hover;
        const s = scale * (1 + lift * 0.075);
        // The tug as a matrix: squeezed ahead of the hand, stretched behind it.
        const ux = gx / far;
        const uy = gy / far;
        const m0 = s * (1 - flow.x * lag * ux);
        const m1 = s * (-flow.y * lag * ux);
        const m2 = s * (-flow.x * lag * uy);
        const m3 = s * (1 - flow.y * lag * uy);
        c.x = x;
        c.y = y;
        c.m = [m0, m1, m2, m3];
        c.w = unit;
        c.h = h;

        if (count >= MAX_CARDS - 2) continue;
        const member = CAST.indexOf(face.member);
        const shut = Math.max(this.blink(c), 1 - open);
        const lid = face.member.lid;
        const wide = face.member.sleepy ? Math.max(0, 1 - lift * 1.4) : lid.top * (1 - lift * 0.8);
        const row0 = [
          x, y, unit, h,
          m0, m1, m2, m3,
          f, member, lift, unit * 0.085,
          ...rgb(face.bg), face.actor.x * unit,
          ...rgb(face.ink), (face.actor.y - lift * 0.07) * unit,
          (face.actor.size * unit) / 240, face.actor.tilt + c.lean, 1 - c.squash * 0.5, 1 + c.squash,
          c.lookX, c.lookY, Math.min(1, wide + shut * (1 - wide)), lid.bottom * (1 - lift),
          (lid.tilt * Math.PI) / 180 * (1 - shut), clamp(flow.x * 0.00016, -0.5, 0.5), clamp(flow.y * 0.00016, -0.5, 0.5), 0,
        ];
        if (lift > 0.01 && (key === this.hovered || c === guest)) raised.push(row0);
        else {
          this.data.set(row0, count * STRIDE);
          count++;
        }
      }
    }
    for (const row of raised) this.data.set(row, count++ * STRIDE);
    if (this.stamp % 90 === 0) {
      for (const [key, c] of this.cards) if (this.stamp - c.seen > 90) this.cards.delete(key);
    }
    return count;
  }
  private coarse = typeof matchMedia === "function" && matchMedia("(hover: none)").matches;

  /** Heads bobble, eyes follow. */
  private think(c: Card, dt: number, wander: boolean, tx: number, ty: number, x: number, y: number, over: boolean) {
    const { flow, clock } = this;
    const { still } = this.options;
    const loose = 0.75 + c.seed * 0.5;
    if (!still) {
      const leanTo = clamp(-flow.x * 0.00042 * loose, -0.42, 0.42);
      c.leanV += ((leanTo - c.lean) * 150 * loose - c.leanV * 7.5) * dt;
      c.lean += c.leanV * dt;
      const squashTo = clamp(flow.y * -0.00016 * loose, -0.16, 0.16) + (over ? 0.05 : 0);
      c.squashV += ((squashTo - c.squash) * 190 * loose - c.squashV * 9) * dt;
      c.squash += c.squashV * dt;
    }
    c.hoverV += (((over ? 1 : 0) - c.hover) * 260 - c.hoverV * 21) * dt;
    c.hover += c.hoverV * dt;

    let lx: number;
    let ly: number;
    if (wander) {
      if (clock > c.wanderAt) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() < 0.3 ? 0 : 0.85;
        c.wanderX = Math.cos(a) * r;
        c.wanderY = Math.sin(a) * r * 0.7;
        c.wanderAt = clock + 0.7 + Math.random() * 2.6;
      }
      lx = c.wanderX;
      ly = c.wanderY;
    } else {
      const dx = tx - x;
      const dy = ty - y;
      const d = Math.hypot(dx, dy) || 1;
      const k = d / (d + 70);
      lx = (dx / d) * k;
      ly = (dy / d) * k;
    }
    const follow = 1 - Math.exp(-dt * (7 + c.seed * 11));
    c.lookX += (lx - c.lookX) * follow;
    c.lookY += (ly - c.lookY) * follow;
  }

  private blink(c: Card): number {
    const wink = this.clock - this.winkAt - c.seed * 0.12;
    if (wink > 0 && wink < 0.26) return Math.sin((wink / 0.26) * Math.PI);
    const t = this.clock - c.blinkAt;
    if (t < 0) return 0;
    if (t > 0.17) {
      c.blinkAt = this.clock + 1.6 + Math.random() * 5.5;
      return 0;
    }
    return Math.sin((t / 0.17) * Math.PI);
  }

  private draw(count: number) {
    const { gl } = this;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!count || !this.program) return;
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, count * STRIDE);
    gl.uniform2f(this.uniforms.uView!, this.width, this.height);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, this.vertexCount, count);
  }
}
