/**
 * The cast. One character per archetype, plus the neutral Agent who hosts the show
 * until the reveal. Everything lives in a 240x240 box, and the eyes are data rather
 * than artwork so the WebGL wall, the DOM rig and the share image can each drive them.
 */

export interface Eye {
  x: number;
  y: number;
  r: number;
}

export interface CastMember {
  id: string;
  /** Artwork behind the eyes. */
  body: string;
  /** Artwork in front of the eyes: rims, nose guards, frames. */
  over?: string;
  /** Eyelid colour. */
  skin: string;
  eyes: [Eye, Eye];
  sclera: string;
  iris: string;
  /** Pupil radius as a share of the eye radius. */
  pupil: number;
  /** Resting expression. 0 is wide open, 1 is shut. Tilt is degrees, positive is angry. */
  lid: { top: number; bottom: number; tilt: number };
  /** Eyes rest closed and only peek. */
  sleepy?: boolean;
  /** The colour you would use to describe them. Scenes pick a ground that does not swallow it. */
  tone: string;
  /** Highest point of the artwork, so lettering can stay clear of hair, halos and crests. */
  crown: number;
  /** Card colours, background then ink. The first pair is the signature. */
  paper: Array<[string, string]>;
  leg: string;
}

const INK = "#17110f";

function burst(cx: number, cy: number, points: number, outer: number, inner: number): string {
  const step = Math.PI / points;
  let d = "";
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = i * step - Math.PI / 2;
    d += `${i === 0 ? "M" : "L"}${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`;
  }
  return `${d}Z`;
}

function ring(count: number, cx: number, cy: number, radius: number, draw: (x: number, y: number, deg: number) => string) {
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2 - Math.PI / 2;
    return draw(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, (a * 180) / Math.PI);
  }).join("");
}

const agent: CastMember = {
  id: "agent",
  tone: "#17110f",
  crown: 34,
  body: `<path fill="${INK}" d="M120 34C188 34 208 54 208 122S188 212 120 212 32 192 32 122 52 34 120 34Z"/>`,
  skin: INK,
  eyes: [
    { x: 86, y: 112, r: 30 },
    { x: 154, y: 112, r: 30 },
  ],
  sclera: "#ffffff",
  iris: INK,
  pupil: 0.5,
  lid: { top: 0, bottom: 0, tilt: 0 },
  paper: [["#ffd21f", INK]],
  leg: INK,
};

const goblin: CastMember = {
  id: "three_am_goblin",
  tone: "#a6e72f",
  crown: 32,
  body: `
    <path fill="#a6e72f" d="M68 90C50 72 26 62 6 66c2 34 24 66 54 74Z"/><path fill="#a6e72f" d="M172 90c18-18 42-28 62-24-2 34-24 66-54 74Z"/>
    <path fill="#5c9d10" d="M58 98C46 86 34 80 22 80c4 18 16 34 32 42Z"/><path fill="#5c9d10" d="M182 98c12-12 24-18 36-18-4 18-16 34-32 42Z"/>
    <path fill="#a6e72f" d="M120 52c42 0 70 32 70 82 0 50-30 80-70 80s-70-30-70-80c0-50 28-82 70-82Z"/>
    <path fill="#a6e72f" d="M104 58l4-26 14 20 12-22 2 28Z"/>
    <path fill="none" stroke="#5c9d10" stroke-width="7" stroke-linecap="round" d="M70 158q22 12 44 1M130 156q18 10 36-1"/>
    <path fill="#2b1463" d="M84 178q36 22 74-4-10 32-38 30-26 0-36-26Z"/><path fill="#fff" d="M94 183l14 5-6 12Z"/><path fill="#fff" d="M148 178l-13 7 9 9Z"/>`,
  skin: "#a6e72f",
  eyes: [
    { x: 91, y: 122, r: 30 },
    { x: 149, y: 124, r: 25 },
  ],
  sclera: "#ffffff",
  iris: "#2b1463",
  pupil: 0.3,
  lid: { top: 0, bottom: 0, tilt: 0 },
  paper: [
    ["#2b1463", "#d9ff8a"],
    ["#ff8ac9", "#2b1463"],
    ["#ffd21f", "#2b1463"],
  ],
  leg: "#5c9d10",
};

const cheater: CastMember = {
  id: "poly_agentic_cheater",
  tone: "#ff2f4e",
  crown: 24,
  body: `
    <path fill="#ff2f4e" d="M120 216C56 170 14 134 14 86c0-36 27-62 60-62 21 0 37 11 46 28 9-17 25-28 46-28 33 0 60 26 60 62 0 48-42 84-106 130Z"/>
    <path fill="#c4082f" d="M96 156q26 14 50-8 2 24-22 28-22 2-28-20Z"/>
    <path fill="#fff" d="M100 158q22 9 42-6l-2 8q-18 11-38 6Z"/>`,
  skin: "#ff2f4e",
  eyes: [
    { x: 82, y: 98, r: 30 },
    { x: 154, y: 98, r: 30 },
  ],
  sclera: "#ffffff",
  iris: "#4a0418",
  pupil: 0.5,
  lid: { top: 0.34, bottom: 0.12, tilt: -4 },
  paper: [
    ["#ffb4da", "#5a0620"],
    ["#ffd21f", "#5a0620"],
    ["#3a0a5c", "#ffb4da"],
    ["#8fe3ff", "#5a0620"],
    ["#c9f27b", "#5a0620"],
    ["#17110f", "#ffb4da"],
  ],
  leg: "#c4082f",
};

const toxic: CastMember = {
  id: "toxic_tech_lead",
  tone: "#17110f",
  crown: 18,
  body: `
    <path fill="${INK}" stroke="${INK}" stroke-width="10" stroke-linejoin="round" d="${burst(120, 122, 15, 100, 74)}"/>
    <rect x="80" y="152" width="80" height="30" rx="9" fill="#fff"/>
    <path stroke="${INK}" stroke-width="5" d="M100 152v30M120 152v30M140 152v30M80 167h80"/>`,
  skin: INK,
  eyes: [
    { x: 89, y: 112, r: 28 },
    { x: 151, y: 112, r: 28 },
  ],
  sclera: "#ffffff",
  iris: "#ff2a12",
  pupil: 0.36,
  lid: { top: 0.36, bottom: 0.1, tilt: 22 },
  paper: [
    ["#ff4b1f", INK],
    ["#d8f53c", INK],
    ["#ffffff", INK],
  ],
  leg: INK,
};

const flame: CastMember = {
  id: "token_incinerator",
  tone: "#ff4d12",
  crown: 8,
  body: `
    <path fill="#ff4d12" d="M130 8c4 42 52 60 66 112 14 54-22 96-76 96S32 176 44 124c7-30 26-38 27-68 17 10 26 24 27 42 18-22 31-52 32-90Z"/>
    <path fill="#ffc42e" d="M124 92c12 24 42 34 42 72 0 30-20 48-46 48s-46-18-46-46c0-28 32-40 50-74Z"/>
    <path fill="#5a1002" d="M98 180q22 10 46 0-4 24-23 24t-23-24Z"/>`,
  skin: "#ffc42e",
  eyes: [
    { x: 97, y: 150, r: 25 },
    { x: 145, y: 150, r: 25 },
  ],
  sclera: "#ffffff",
  iris: "#5a1002",
  pupil: 0.4,
  lid: { top: 0, bottom: 0, tilt: 0 },
  paper: [
    ["#1c1ad8", "#ffd84a"],
    ["#ffe04a", "#5a1002"],
    ["#ffc3a1", "#5a1002"],
  ],
  leg: "#d63a06",
};

const ghost: CastMember = {
  id: "ghost_in_machine",
  tone: "#ffffff",
  crown: 24,
  body: `
    <path fill="#fff" d="M120 24c52 0 78 40 78 92v92q-13-20-26-20t-26 20q-13-20-26-20t-26 20q-13-20-26-20t-26 20v-92c0-52 26-92 78-92Z"/>
    <ellipse cx="120" cy="158" rx="13" ry="17" fill="${INK}"/>`,
  skin: "#ffffff",
  eyes: [
    { x: 87, y: 106, r: 26 },
    { x: 153, y: 106, r: 26 },
  ],
  sclera: INK,
  iris: "#ffffff",
  pupil: 0.3,
  lid: { top: 0, bottom: 0, tilt: 0 },
  paper: [
    ["#3350ff", "#ffffff"],
    ["#17110f", "#ffffff"],
    ["#ff8a3d", "#17110f"],
  ],
  leg: "#d5dcff",
};

const loaf: CastMember = {
  id: "artisanal_hand_coder",
  tone: "#ffdc9c",
  crown: 38,
  body: `
    <path fill="#b25a13" d="M62 38h116c38 0 54 34 38 60-4 7-9 11-12 14v80c0 14-9 22-22 22H58c-13 0-22-8-22-22v-80c-3-3-8-7-12-14-16-26 0-60 38-60Z"/>
    <path fill="#ffdc9c" d="M64 52h112c28 0 36 24 26 40-3 5-9 9-12 14v82c0 8-4 12-12 12H62c-8 0-12-4-12-12v-82c-3-5-9-9-12-14-10-16-2-40 26-40Z"/>
    <path fill="none" stroke="#b25a13" stroke-width="7" stroke-linecap="round" d="M100 164q20 14 40 0"/>
    <path fill="#eebd74" d="M70 176a5 5 0 1 0 .1 0ZM168 72a5 5 0 1 0 .1 0ZM160 182a4 4 0 1 0 .1 0ZM78 70a4 4 0 1 0 .1 0Z"/>`,
  skin: "#ffdc9c",
  eyes: [
    { x: 88, y: 118, r: 26 },
    { x: 152, y: 118, r: 26 },
  ],
  sclera: "#ffffff",
  iris: "#5a2a06",
  pupil: 0.52,
  lid: { top: 0.42, bottom: 0, tilt: -6 },
  paper: [
    ["#0c8a72", "#ffe9c4"],
    ["#8fd0ff", "#4a2305"],
    ["#ffb4c8", "#4a2305"],
  ],
  leg: "#b25a13",
};

const angel: CastMember = {
  id: "agi_insurance_buyer",
  tone: "#ff8fc6",
  crown: 4,
  body: `
    <ellipse cx="120" cy="22" rx="50" ry="13" fill="none" stroke="#ffc21a" stroke-width="10"/>
    ${ring(9, 120, 134, 58, (x, y) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="30" fill="#ff8fc6"/>`)}
    <circle cx="120" cy="134" r="60" fill="#ff8fc6"/>
    <path fill="none" stroke="#8a0f4e" stroke-width="7" stroke-linecap="round" d="M108 176q12-10 24 0"/>
    <circle cx="68" cy="158" r="10" fill="#ff5fae"/><circle cx="172" cy="158" r="10" fill="#ff5fae"/>`,
  skin: "#ff8fc6",
  eyes: [
    { x: 89, y: 128, r: 29 },
    { x: 151, y: 128, r: 29 },
  ],
  sclera: "#ffffff",
  iris: "#4c0a30",
  pupil: 0.72,
  lid: { top: 0.1, bottom: 0, tilt: -14 },
  paper: [
    ["#7ccbff", "#0b2a63"],
    ["#fff2a8", "#8a0f4e"],
    ["#0b2a63", "#ffb4da"],
  ],
  leg: "#ff5fae",
};

const manager: CastMember = {
  id: "middle_manager",
  tone: "#94a9ff",
  crown: 22,
  body: `
    <path fill="#1d2a5e" d="M28 216c0-42 34-56 92-56s92 14 92 56Z"/><path fill="#fff" d="M88 158l32 42 32-42Z"/>
    <path fill="#ff3b30" d="M111 168h18l6 34-15 14-15-14Z"/>
    <rect x="58" y="26" width="124" height="142" rx="34" fill="#94a9ff"/>
    <path fill="#1d2a5e" d="M58 66c0-26 14-44 40-44h52c22 0 34 14 32 34-34 2-60-6-76-12-8 14-26 22-48 22Z"/>
    <path fill="#1d2a5e" d="M82 142q18-20 38-7 20-13 38 7-18 11-38 2-20 9-38-2Z"/>`,
  skin: "#94a9ff",
  eyes: [
    { x: 91, y: 100, r: 25 },
    { x: 149, y: 100, r: 25 },
  ],
  sclera: "#ffffff",
  iris: "#1d2a5e",
  pupil: 0.46,
  lid: { top: 0.46, bottom: 0.14, tilt: 0 },
  paper: [
    ["#e7e3ff", "#1d2a5e"],
    ["#ff9a4d", "#1d2a5e"],
    ["#b8f0c8", "#1d2a5e"],
  ],
  leg: "#1d2a5e",
};

const caveman: CastMember = {
  id: "caveman_prompter",
  tone: "#c98a5b",
  crown: 16,
  body: `
    <path fill="#4b2c1a" d="M46 92C34 48 70 14 122 18c56 2 84 40 72 80Z"/>
    <path fill="#c98a5b" d="M72 60c28-16 72-16 98 2 30 22 40 72 34 112-4 30-36 42-84 42s-80-12-84-42c-6-40 4-92 36-114Z"/>
    <path fill="#4b2c1a" d="M40 168c22 14 54 16 80 16s58-2 80-16c0 34-28 50-80 50s-80-16-80-50Z"/>
    <path fill="#fff" d="M60 34a13 13 0 0 1 17-15l87 24a13 13 0 1 1 14 21 13 13 0 1 1-22 8L69 48a13 13 0 1 1-9-14Z" transform="rotate(-9 120 44)"/>
    <rect x="86" y="156" width="68" height="24" rx="11" fill="#5a1a14"/>
    <path fill="#fff" d="M96 180v-14h15v14ZM129 180v-14h15v14Z"/>`,
  over: `<path fill="#4b2c1a" d="M58 104q62-26 124 0l-4 18q-58-18-116 0Z"/>`,
  skin: "#c98a5b",
  eyes: [
    { x: 95, y: 128, r: 21 },
    { x: 145, y: 128, r: 21 },
  ],
  sclera: "#ffffff",
  iris: "#2c160a",
  pupil: 0.48,
  lid: { top: 0.2, bottom: 0, tilt: 0 },
  paper: [
    ["#ffa62b", "#3a1f0e"],
    ["#c9f27b", "#3a1f0e"],
    ["#5bc8f5", "#3a1f0e"],
  ],
  leg: "#c98a5b",
};

const gladiator: CastMember = {
  id: "sunk_cost_gladiator",
  tone: "#f3b62c",
  crown: 4,
  body: `
    <path fill="#e5262b" d="M44 92C34 26 78 4 120 4s86 22 76 88l-14 14H58Z"/>
    <path fill="#a50f1c" d="M72 58C82 40 98 34 120 34s38 6 48 24c-14-6-30-8-48-8s-34 2-48 8Z"/>
    <path fill="#f3b62c" d="M120 46c52 0 80 34 80 82v68c0 14-12 22-24 18l-24-9v-36H88v36l-24 9c-12 4-24-4-24-18v-68c0-48 28-82 80-82Z"/>
    <path fill="#3a1408" d="M58 106c0-8 6-12 12-12h100c6 0 12 4 12 12v32c0 8-6 14-14 14h-20v18H92v-18H72c-8 0-14-6-14-14Z"/>`,
  over: `<path fill="#f3b62c" d="M110 88h20l-3 78q-7 10-14 0Z"/><path fill="#c98a12" d="M58 88q62-16 124 0v8q-62-14-124 0Z"/>`,
  skin: "#3a1408",
  eyes: [
    { x: 87, y: 122, r: 20 },
    { x: 153, y: 122, r: 20 },
  ],
  sclera: "#ffffff",
  iris: "#3a1408",
  pupil: 0.44,
  lid: { top: 0.26, bottom: 0, tilt: 14 },
  paper: [
    ["#0d4d52", "#ffdf8c"],
    ["#ffc9a8", "#5c0c12"],
    ["#8ce0c0", "#5c0c12"],
  ],
  leg: "#c98a12",
};

const novelist: CastMember = {
  id: "spec_doc_novelist",
  tone: "#ffffff",
  crown: 14,
  body: `
    <path fill="#fff" d="M54 14h104l40 40v148c0 8-6 14-14 14H54c-8 0-14-6-14-14V28c0-8 6-14 14-14Z"/>
    <path fill="#a9bdff" d="M158 14v30c0 6 4 10 10 10h30Z"/>
    <path stroke="#c7d3f5" stroke-width="8" stroke-linecap="round" d="M62 40h70M62 58h84M62 186h104M62 202h60"/>
    <path fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round" d="M104 164h30"/>`,
  over: `<path fill="none" stroke="${INK}" stroke-width="8" d="M56 116a30 30 0 1 0 60 0 30 30 0 1 0-60 0ZM126 116a30 30 0 1 0 60 0 30 30 0 1 0-60 0ZM116 112q5-6 10 0M56 112l-16-6M186 112l12-5"/>`,
  skin: "#ffffff",
  eyes: [
    { x: 86, y: 116, r: 28 },
    { x: 156, y: 116, r: 28 },
  ],
  sclera: "#e9efff",
  iris: INK,
  pupil: 0.44,
  lid: { top: 0.18, bottom: 0, tilt: -6 },
  paper: [
    ["#7fe0b6", "#083a2b"],
    ["#ff6d5a", "#ffffff"],
    ["#a58bff", "#1c0b52"],
  ],
  leg: INK,
};

const sun: CastMember = {
  id: "weekend_delusional",
  tone: "#ffd21f",
  crown: 14,
  body: `
    <g fill="#ff8f1c">${ring(12, 120, 122, 84, (x, y, deg) => `<rect x="${(x - 24).toFixed(1)}" y="${(y - 11).toFixed(1)}" width="48" height="22" rx="11" transform="rotate(${deg.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`)}</g>
    <circle cx="120" cy="122" r="72" fill="#ffd21f"/>
    <path fill="#8a2c00" d="M90 152q30 12 60 0-4 28-30 28t-30-28Z"/><path fill="#ff5a5a" d="M104 174q16-12 32 0-6 6-16 6t-16-6Z"/>`,
  over: `<path fill="none" stroke="${INK}" stroke-width="9" stroke-linecap="round" d="M50 102q70-14 140 0"/>`,
  skin: INK,
  eyes: [
    { x: 87, y: 116, r: 27 },
    { x: 153, y: 116, r: 27 },
  ],
  sclera: INK,
  iris: "#ffffff",
  pupil: 0.26,
  lid: { top: 0, bottom: 0, tilt: 0 },
  paper: [
    ["#ff5fa2", "#4a0024"],
    ["#19bdf2", "#052f45"],
    ["#6a3cff", "#ffe98a"],
  ],
  leg: "#ff8f1c",
};

const cairn: CastMember = {
  id: "vibe_architect",
  tone: "#c3adff",
  crown: 9,
  body: `
    <ellipse cx="120" cy="188" rx="90" ry="29" fill="#8d6bff"/>
    <ellipse cx="120" cy="120" rx="76" ry="50" fill="#c3adff"/>
    <ellipse cx="122" cy="54" rx="44" ry="24" fill="#8d6bff"/>
    <ellipse cx="117" cy="21" rx="21" ry="12" fill="#e6dcff"/>
    <path fill="none" stroke="#3b1f8f" stroke-width="7" stroke-linecap="round" d="M108 146q12 9 24 0"/>`,
  skin: "#c3adff",
  eyes: [
    { x: 88, y: 118, r: 21 },
    { x: 152, y: 118, r: 21 },
  ],
  sclera: "#ffffff",
  iris: "#3b1f8f",
  pupil: 0.5,
  lid: { top: 1, bottom: 0, tilt: 0 },
  sleepy: true,
  paper: [
    ["#0f5a45", "#e6dcff"],
    ["#ffcf5c", "#3b1f8f"],
    ["#f6c6ff", "#3b1f8f"],
  ],
  leg: "#8d6bff",
};

export const CAST: CastMember[] = [
  agent,
  goblin,
  cheater,
  toxic,
  flame,
  ghost,
  loaf,
  angel,
  manager,
  caveman,
  gladiator,
  novelist,
  sun,
  cairn,
];

const BY_ID = new Map(CAST.map((member) => [member.id, member]));

export function castFor(archetypeId: string | undefined): CastMember {
  return (archetypeId && BY_ID.get(archetypeId)) || cairn;
}

export const AGENT = agent;

function channels(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** First colour in the list the character does not disappear into. */
export function groundFor(member: CastMember, options: string[]): string {
  const [r, g, b] = channels(member.tone);
  let best = options[0]!;
  let widest = -1;
  for (const option of options) {
    const [x, y, z] = channels(option);
    const distance = Math.hypot((r - x) * 0.75, g - y, (b - z) * 0.65);
    if (distance > 105) return option;
    if (distance > widest) {
      widest = distance;
      best = option;
    }
  }
  return best;
}

export interface Pose {
  /** Where the eyes point, each axis -1..1. */
  look?: [number, number];
  /** 0 open, 1 shut. Added on top of the resting expression. */
  shut?: number;
  legs?: boolean;
}

/** A shut eye is drawn in whichever of its colours shows against the lid. */
export function lashColor(member: CastMember): string {
  return member.skin === member.iris ? member.sclera : member.iris;
}

/** How far a pupil can travel inside its eye before it touches the rim. */
export function pupilTravel(eye: Eye, pupil: number): number {
  return eye.r * (1 - pupil) * 0.82;
}

export function eyeMarkup(member: CastMember, pose: Pose = {}): string {
  const [lx, ly] = pose.look ?? [0, 0];
  const shut = pose.shut ?? 0;
  return member.eyes
    .map((eye, i) => {
      const travel = pupilTravel(eye, member.pupil);
      const pr = eye.r * member.pupil;
      const px = eye.x + lx * travel;
      const py = eye.y + ly * travel;
      const top = Math.min(1, member.lid.top + shut * (1 - member.lid.top));
      const tilt = (i === 0 ? 1 : -1) * member.lid.tilt * (1 - shut);
      const id = `e-${member.id}-${i}`;
      const h = eye.r * 2.6;
      const lidTop = `<rect x="${eye.x - h}" y="${(eye.y - eye.r - h + eye.r * 2 * top).toFixed(2)}" width="${h * 2}" height="${h}" fill="${member.skin}" transform="rotate(${tilt} ${eye.x} ${eye.y})"/>`;
      const lidBottom = member.lid.bottom
        ? `<rect x="${eye.x - h}" y="${(eye.y + eye.r - eye.r * 2 * member.lid.bottom).toFixed(2)}" width="${h * 2}" height="${h}" fill="${member.skin}"/>`
        : "";
      const lash =
        top > 0.96
          ? `<path fill="none" stroke="${lashColor(member)}" stroke-width="7" stroke-linecap="round" d="M${eye.x - eye.r * 0.8} ${eye.y}q${eye.r * 0.8} ${eye.r * 0.6} ${eye.r * 1.6} 0"/>`
          : "";
      // Lids are clipped a hair wider than the eye so no rim shows through when it shuts.
      return `<clipPath id="${id}"><circle cx="${eye.x}" cy="${eye.y}" r="${eye.r}"/></clipPath><clipPath id="${id}l"><circle cx="${eye.x}" cy="${eye.y}" r="${eye.r + 1}"/></clipPath><g clip-path="url(#${id})"><circle cx="${eye.x}" cy="${eye.y}" r="${eye.r}" fill="${member.sclera}"/><circle cx="${px.toFixed(2)}" cy="${py.toFixed(2)}" r="${pr.toFixed(2)}" fill="${member.iris}"/><circle cx="${(px - pr * 0.34).toFixed(2)}" cy="${(py - pr * 0.36).toFixed(2)}" r="${(pr * 0.27).toFixed(2)}" fill="${member.sclera}"/></g><g clip-path="url(#${id}l)">${top > 0 ? lidTop : ""}${lidBottom}</g>${lash}`;
    })
    .join("");
}

function legMarkup(member: CastMember): string {
  return `<rect x="84" y="196" width="20" height="44" rx="10" fill="${member.leg}"/><rect x="136" y="196" width="20" height="44" rx="10" fill="${member.leg}"/>`;
}

/** Whole character as a standalone SVG document. Used for sprites and share images. */
export function castSvg(member: CastMember, options: Pose & { eyes?: boolean; size?: number } = {}): string {
  const { eyes = true, size = 240 } = options;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 240 240">${options.legs ? legMarkup(member) : ""}${member.body}${eyes ? eyeMarkup(member, options) : ""}${member.over ?? ""}</svg>`;
}

export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
