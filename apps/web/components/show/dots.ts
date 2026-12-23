import { fitCanvas } from "./kit";

const VERTEX = `#version 300 es
precision highp float;
uniform vec2 uView;
uniform vec2 uGrid;
uniform float uPitch;
uniform float uTime;
uniform float uFront;
uniform vec2 uFrom;
uniform vec4 uClear;
uniform vec3 uTouch;
uniform float uDpr;
out float vR;
float rand(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  float i = float(gl_VertexID);
  vec2 cell = vec2(mod(i, uGrid.x), floor(i / uGrid.x));
  vec2 p = (cell + 0.5) * uPitch;
  float n = rand(cell);
  float born = distance(p, uFrom) * (1.0 + n * 0.16);
  float age = (uFront - born) / 170.0;
  float grow = age <= 0.0 ? 0.0 : 1.0 - exp(-age * 2.6) * cos(age * 5.2);
  // Dots part around the words, the way the wall does.
  vec2 q = p - uClear.xy;
  float rho = pow(pow(abs(q.x) / uClear.z, 3.0) + pow(abs(q.y) / uClear.w, 3.0), 1.0 / 3.0) + 1e-4;
  float g = pow(pow(rho, 5.0) + 1.0, 0.2);
  p = uClear.xy + q * (g / rho);
  grow *= smoothstep(0.35, 1.05, rho / g * 1.05);
  vec2 d = p - uTouch.xy;
  float near = exp(-dot(d, d) / (150.0 * 150.0)) * uTouch.z;
  p += normalize(d + 1e-3) * near * 62.0;
  p += vec2(sin(uTime * 1.3 + p.y * 0.012), cos(uTime * 1.1 + p.x * 0.012)) * min(uPitch * 0.16, 3.0);
  gl_Position = vec4(p / uView * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
  float r = uPitch * 0.36 * grow * (1.0 + near * 0.9);
  vR = r * uDpr;
  gl_PointSize = max(0.0, r * 2.0 * uDpr + 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in float vR;
uniform vec3 uColor;
out vec4 outColor;
void main() {
  if (vR < 0.2) discard;
  float d = length(gl_PointCoord - 0.5) * (vR * 2.0 + 1.0) - vR;
  float a = vR < 1.6 ? 1.0 : clamp(0.5 - d, 0.0, 1.0);
  outColor = vec4(uColor * a, a);
}`;

/** One dot per command. Up to ninety thousand of them, positioned entirely on the GPU. */
export class Dots {
  /** Radius of the wave that switches dots on. Tween this. */
  front = 0;
  reach = 0;
  touch = { x: -1e4, y: -1e4, on: 0 };
  private gl: WebGL2RenderingContext;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private births: Float32Array;
  private pitch: number;
  private cols: number;
  private rows: number;
  private w: number;
  private h: number;
  private dpr: number;

  private canvas: HTMLCanvasElement;

  constructor(
    host: HTMLElement,
    private count: number,
    private from: { x: number; y: number },
    private clear: { x: number; y: number; a: number; b: number },
    private color: [number, number, number],
  ) {
    const canvas = document.createElement("canvas");
    canvas.className = "scene__canvas";
    canvas.setAttribute("aria-hidden", "true");
    host.prepend(canvas);
    this.canvas = canvas;
    const { w, h, dpr } = fitCanvas(canvas);
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) throw new Error("WebGL2 unavailable");
    this.gl = gl;
    // Largest pitch whose grid still covers the screen with every dot.
    let pitch = Math.sqrt((w * h) / count);
    while (Math.floor(w / pitch) * Math.ceil(h / pitch) < count) pitch *= 0.995;
    this.pitch = pitch;
    this.cols = Math.max(1, Math.floor(w / pitch));
    this.rows = Math.ceil(count / this.cols);

    this.births = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const x = ((i % this.cols) + 0.5) * pitch;
      const y = (Math.floor(i / this.cols) + 0.5) * pitch;
      this.births[i] = Math.hypot(x - from.x, y - from.y) * 1.08;
    }
    this.births.sort();
    this.reach = this.births[count - 1]! * 1.09 + 700;

    const make = (type: number, source: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      return s;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, make(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, make(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    gl.useProgram(program);
    for (const n of ["uView", "uGrid", "uPitch", "uTime", "uFront", "uFrom", "uClear", "uTouch", "uDpr", "uColor"]) this.u[n] = gl.getUniformLocation(program, n);
    gl.bindVertexArray(gl.createVertexArray());
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  /** How many dots the wave has reached. Drives the counter. */
  lit(): number {
    const { births, front } = this;
    let lo = 0;
    let hi = births.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (births[mid]! <= front) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  draw(time: number) {
    const { gl, u } = this;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(u.uView!, this.w, this.h);
    gl.uniform2f(u.uGrid!, this.cols, this.rows);
    gl.uniform1f(u.uPitch!, this.pitch);
    gl.uniform1f(u.uTime!, time);
    gl.uniform1f(u.uFront!, this.front);
    gl.uniform2f(u.uFrom!, this.from.x, this.from.y);
    gl.uniform4f(u.uClear!, this.clear.x, this.clear.y, this.clear.a, this.clear.b);
    gl.uniform3f(u.uTouch!, this.touch.x, this.touch.y, this.touch.on);
    gl.uniform1f(u.uDpr!, this.dpr);
    gl.uniform3fv(u.uColor!, this.color);
    gl.drawArrays(gl.POINTS, 0, this.count);
  }

  destroy() {
    this.canvas.remove();
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
