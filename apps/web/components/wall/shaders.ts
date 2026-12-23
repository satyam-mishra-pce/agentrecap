export const VERTEX = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aUnit;
layout(location = 1) in vec4 aPlace;   // centre xy, card w h
layout(location = 2) in vec4 aMatrix;
layout(location = 3) in vec4 aKind;    // lettering layer, cast index, lift, corner radius
layout(location = 4) in vec4 aPaper;   // paper rgb, neck x
layout(location = 5) in vec4 aInk;     // ink rgb, neck y
layout(location = 6) in vec4 aActor;   // scale, lean, squash x, squash y
layout(location = 7) in vec4 aGaze;    // look xy, lid top, lid bottom
layout(location = 8) in vec4 aMood;    // lid tilt, bow xy
uniform vec2 uView;
out vec2 vP;
flat out vec2 vSize;
flat out vec4 vKind;
flat out vec4 vPaper;
flat out vec4 vInk;
flat out vec4 vActor;
flat out vec4 vGaze;
flat out float vTilt;

void main() {
  vec2 size = aPlace.zw;
  float pad = 2.0 + aKind.z * 56.0;
  vec2 p = mix(vec2(-pad), size + pad, aUnit);
  vec2 q = p - size * 0.5;
  // Paper bows against the direction of travel.
  vec2 n = q / size;
  q += aMood.yz * size.x * (0.25 - n.yx * n.yx) * -1.1;
  vec2 at = aPlace.xy + mat2(aMatrix.xy, aMatrix.zw) * q;
  at.y -= aKind.z * 5.0;
  gl_Position = vec4(at / uView * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
  vP = p;
  vSize = size;
  vKind = aKind;
  vPaper = aPaper;
  vInk = aInk;
  vActor = aActor;
  vGaze = aGaze;
  vTilt = aMood.x;
}`;

export const FRAGMENT = (cast: number) => /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uText;
uniform sampler2DArray uCast;
uniform float uTextScale;
uniform vec4 uEyes[${cast * 2}];
uniform vec3 uSclera[${cast}];
uniform vec3 uIris[${cast}];
uniform vec3 uSkin[${cast}];
uniform float uOver[${cast}];
in vec2 vP;
flat in vec2 vSize;
flat in vec4 vKind;
flat in vec4 vPaper;
flat in vec4 vInk;
flat in vec4 vActor;
flat in vec4 vGaze;
flat in float vTilt;
out vec4 outColor;

float box(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec3 eye(vec3 under, vec2 u, float px, vec4 e, int who, float side) {
  vec2 p = u - e.xy;
  float r = e.z;
  float d = length(p);
  if (d > r + 8.0) return under;
  vec3 sclera = uSclera[who];
  vec3 iris = uIris[who];
  vec3 c = sclera;
  float pr = r * e.w;
  vec2 look = vGaze.xy * (r - pr) * 0.82;
  c = mix(c, iris, smoothstep(px, -px, length(p - look) - pr));
  c = mix(c, sclera, smoothstep(px, -px, length(p - look + vec2(pr * 0.34, pr * 0.36)) - pr * 0.27));
  vec3 outc = mix(under, c, smoothstep(px, -px, d - r));
  float a = vTilt * side;
  float ry = -sin(a) * p.x + cos(a) * p.y;
  float lid = smoothstep(px, -px, ry - (-r + 2.0 * r * vGaze.z)) * step(0.002, vGaze.z);
  lid = max(lid, smoothstep(-px, px, p.y - (r - 2.0 * r * vGaze.w)) * step(0.002, vGaze.w));
  outc = mix(outc, uSkin[who], lid * smoothstep(px, -px, d - r - 0.6 - px * 1.6));
  // A shut eye is a lash line.
  float x = p.x / (r * 0.8);
  float lash = abs(p.y - r * 0.3 * (1.0 - x * x)) - 3.4;
  outc = mix(outc, iris, smoothstep(px, -px, max(lash, abs(p.x) - r * 0.8)) * smoothstep(0.94, 1.0, vGaze.z));
  return outc;
}

void main() {
  vec2 mid = vSize * 0.5;
  float d = box(vP - mid, mid, vKind.w);
  float aa = max(fwidth(d), 0.0001) * 0.75;
  float inside = smoothstep(aa, -aa, d);

  vec3 c = vPaper.rgb;
  // Derivatives stay continuous here, so the lettering keeps its mip level at the card edge.
  vec2 uv = vec2(vP.x / vSize.x, vP.y / (vSize.x * uTextScale));
  float ink = texture(uText, vec3(uv, vKind.x)).r;
  c = mix(c, vInk.rgb, ink);

  int who = int(vKind.y + 0.5);
  vec2 q = vP - vec2(vPaper.w, vInk.w);
  float s = sin(vActor.y), k = cos(vActor.y);
  q = vec2(k * q.x + s * q.y, -s * q.x + k * q.y) / (vActor.zw * vActor.x);
  vec2 u = q + vec2(120.0, 236.0);
  vec2 cuv = u / 240.0;
  float px = length(fwidth(u)) * 0.6;
  vec4 body = texture(uCast, vec3(cuv, float(who)));
  vec4 over = texture(uCast, vec3(cuv, max(uOver[who], 0.0))) * step(0.0, uOver[who]);
  if (cuv.x > 0.0 && cuv.x < 1.0 && cuv.y > 0.0 && cuv.y < 1.0) {
    c = c * (1.0 - body.a) + body.rgb;
    c = eye(c, u, px, uEyes[who * 2], who, 1.0);
    c = eye(c, u, px, uEyes[who * 2 + 1], who, -1.0);
    c = c * (1.0 - over.a) + over.rgb;
  }

  float shade = 0.0;
  if (vKind.z > 0.01) {
    float sd = box(vP - mid - vec2(0.0, 18.0 * vKind.z), mid, vKind.w);
    shade = (1.0 - smoothstep(-26.0, 38.0, sd)) * 0.32 * vKind.z;
  }
  float alpha = inside + shade * (1.0 - inside);
  outColor = vec4(c * inside, alpha);
}`;
