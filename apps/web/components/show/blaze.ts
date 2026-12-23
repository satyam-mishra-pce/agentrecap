import { fitCanvas } from "./kit";

const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uView;
uniform float uDpr;
uniform float uTime;
uniform float uPower;
uniform float uReach;
uniform float uWind;
uniform vec4 uBox;
uniform sampler2D uHeat;
out vec4 outColor;
float rand(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rand(i), rand(i + vec2(1, 0)), f.x), mix(rand(i + vec2(0, 1)), rand(i + vec2(1, 1)), f.x), f.y);
}
float field(vec2 p) {
  vec2 q = vec2((p.x - uBox.x) / uBox.z, (p.y - uBox.y + uReach) / (uBox.w + uReach));
  if (q.y < 0.0 || q.y > 1.0) return 0.0;
  return texture(uHeat, q).r;
}
void main() {
  vec2 p = vec2(gl_FragCoord.x / uDpr, uView.y - gl_FragCoord.y / uDpr);
  float s = 5.5 / uReach;
  float t = uTime;
  // Two sheets of noise climbing at different speeds tear the flames into tongues.
  float a = noise(vec2(p.x * s * 1.5, p.y * s * 0.62 + t * 3.1));
  float b = noise(vec2(p.x * s * 3.4 + 9.0, p.y * s * 1.5 + t * 5.2));
  float lick = a * 0.68 + b * 0.32;
  // Higher up, the air has had longer to push the flame around.
  float high = 1.0 - field(p);
  float heat = field(p + vec2((a - 0.5) * 0.5 - uWind * high, 0.0) * high * uReach);
  heat = (heat + (lick - 0.52) * 1.05 * smoothstep(0.0, 0.25, heat)) * smoothstep(0.0, 0.2, heat) * uPower;
  float e = fwidth(heat) + 1e-4;
  float red = smoothstep(0.2 - e, 0.2 + e, heat);
  float orange = smoothstep(0.43 - e, 0.43 + e, heat);
  float yellow = smoothstep(0.68 - e, 0.68 + e, heat);
  vec3 c = mix(mix(vec3(1.0, 0.23, 0.12), vec3(1.0, 0.58, 0.08), orange), vec3(1.0, 0.9, 0.32), yellow);

  // Sparks, one to a cell at most, thinning out as they climb.
  vec2 g = vec2(p.x - uWind * (uBox.y - p.y) * 0.9 + sin(p.y * 0.02 + t) * 14.0, p.y + t * uReach * 0.9) / (uReach * 0.34);
  vec2 cell = floor(g);
  float n = rand(cell);
  float up = clamp((uBox.y + uBox.w * 0.4 - p.y) / (uReach * 2.3), 0.0, 1.0);
  float inside = step(uBox.x, p.x) * step(p.x, uBox.x + uBox.z) * step(p.y, uBox.y + uBox.w * 0.4);
  float size = (0.035 + 0.05 * rand(cell + 3.0)) * (1.0 - up) * step(0.62, n) * inside * uPower;
  float dist = length(fract(g) - 0.5 - (vec2(rand(cell + 1.0), rand(cell + 2.0)) - 0.5) * 0.7);
  float spark = size > 0.0 ? 1.0 - smoothstep(size - 0.012, size + 0.012, dist) : 0.0;
  c = mix(vec3(1.0, 0.42, 0.1), c, red);
  float alpha = max(red, spark);
  outColor = vec4(c * alpha, alpha);
}`;

/** Flat-colour fire that grows out of whatever lettering it is given. */
export class Blaze {
  /** 0 is out, 1 is a proper fire. Tween this. */
  power = 0;
  wind = 0;
  private gl: WebGL2RenderingContext;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private mask = document.createElement("canvas");
  private margin = 10;
  private rows: number;
  private size: { w: number; h: number; dpr: number };

  constructor(
    private canvas: HTMLCanvasElement,
    /** Where the lettering stands on screen. */
    private box: { x: number; y: number; w: number; h: number },
    private reach: number,
    private family: string,
  ) {
    this.size = fitCanvas(canvas);
    // Flames have no fine detail. Past this, more pixels only cost frames.
    const dpr = Math.min(1.5, this.size.dpr);
    this.size.dpr = dpr;
    canvas.width = Math.round(this.size.w * dpr);
    canvas.height = Math.round(this.size.h * dpr);
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) throw new Error("WebGL2 unavailable");
    this.gl = gl;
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
    for (const n of ["uView", "uDpr", "uTime", "uPower", "uReach", "uWind", "uBox", "uHeat"]) this.u[n] = gl.getUniformLocation(program, n);
    gl.bindVertexArray(gl.createVertexArray());
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ] as const)
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.viewport(0, 0, canvas.width, canvas.height);
    // Coarse, because it only has to say how hot it is, and that is a blurry thing to begin with.
    this.mask.width = 180;
    this.mask.height = Math.max(16, Math.round(((this.mask.width - this.margin * 2) * box.h) / box.w));
    this.rows = this.mask.height + Math.round((this.mask.height * reach) / box.h);
  }

  /** Lays the fuel, the same text over the same width as the lettering on the page, and lets the heat rise off it. */
  fuel(text: string, width: number) {
    const { gl, mask, box, family, margin, rows } = this;
    const ctx = mask.getContext("2d", { willReadFrequently: true })!;
    const [w, h] = [mask.width, mask.height];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.font = `900 ${h / 0.675}px ${family}`;
    const natural = ctx.measureText(text).width || 1;
    ctx.setTransform((width * (w - margin * 2)) / box.w / natural, 0, 0, 1, margin, 0);
    ctx.fillText(text, 0, h);
    const letters = ctx.getImageData(0, 0, w, h).data;
    const out = new Uint8Array(w * rows);
    const cooling = 1 / (rows - h);
    let below = new Float32Array(w);
    // From the bottom row up: a letter is as hot as it gets, air is a little cooler than whatever is under it.
    for (let y = rows - 1; y >= 0; y--) {
      const row = new Float32Array(w);
      const from = (y - (rows - h)) * w;
      for (let x = 0; x < w; x++) {
        const rising = below[x]! * 0.5 + (below[x - 1] ?? 0) * 0.25 + (below[x + 1] ?? 0) * 0.25 - cooling;
        row[x] = Math.max(rising, from >= 0 ? letters[(from + x) * 4 + 3]! / 255 : 0, 0);
        out[y * w + x] = row[x]! * 255;
      }
      below = row;
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, rows, 0, gl.RED, gl.UNSIGNED_BYTE, out);
  }

  draw(time: number) {
    const { gl, u, box, size } = this;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(u.uView!, size.w, size.h);
    gl.uniform1f(u.uDpr!, size.dpr);
    gl.uniform1f(u.uTime!, time);
    gl.uniform1f(u.uPower!, this.power);
    gl.uniform1f(u.uReach!, this.reach);
    gl.uniform1f(u.uWind!, this.wind);
    // The field is wider than the letters, so the edges have somewhere to lean.
    const side = (box.w * this.margin) / (this.mask.width - this.margin * 2);
    gl.uniform4f(u.uBox!, box.x - side, box.y, box.w + side * 2, box.h);
    gl.uniform1i(u.uHeat!, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  destroy() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
