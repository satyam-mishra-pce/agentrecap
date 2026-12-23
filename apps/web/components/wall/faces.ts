import {
  AGI_VERDICTS,
  formatNumber,
  formatTokens,
  formatUsd,
  getArchetype,
  type AgiVerdictId,
  type GalleryRecapCard,
} from "@agentrecap/shared";
import { castFor, type CastMember } from "@/lib/cast";
import { possessive, sentence } from "@/lib/text";

/** The slice of a public recap the wall needs. */
export interface WallRecap {
  slug: string;
  name: string;
  archetypeId: string;
  verdictId: AgiVerdictId;
  tokens: number;
  usd: number;
  curses: number;
  polite: number;
  sorry: number;
  streak: number;
  night: number;
  switches: number;
  quote: string | null;
}

export function toWallRecap(card: GalleryRecapCard): WallRecap {
  return {
    slug: card.slug,
    name: card.display.displayName ?? "Somebody",
    archetypeId: card.archetypeId,
    verdictId: card.agiVerdictId,
    tokens: card.totalTokens,
    usd: card.estimatedUsd,
    curses: card.curseCount,
    polite: card.politeCount,
    sorry: card.apologyCount,
    streak: card.longestStreak,
    night: card.nightOwlPct,
    switches: card.sameRepoSwitches,
    quote: card.highlightQuote?.text ?? null,
  };
}

type Ctx = CanvasRenderingContext2D;

export interface Face {
  slug: string;
  label: string;
  member: CastMember;
  bg: string;
  ink: string;
  /** Height over width. */
  ratio: number;
  /** Where the character's neck sits, in card widths, and how wide it is. */
  actor: { x: number; y: number; size: number; tilt: number };
  /** Paints white lettering on black. The shader inks it. */
  paint: (ctx: Ctx, w: number, h: number, family: string) => void;
}

const CAP = 0.675;
const STRETCH = [
  "ultra-condensed",
  "extra-condensed",
  "condensed",
  "semi-condensed",
  "normal",
  "semi-expanded",
  "expanded",
  "extra-expanded",
] as const;

function setFont(ctx: Ctx, family: string, px: number, stretch: string, weight = 900) {
  ctx.font = `${stretch} ${weight} ${px}px ${family}`;
}

/** One line of lettering that fills a box, choosing whichever width of the typeface fits it best. */
function fill(ctx: Ctx, family: string, text: string, x: number, y: number, w: number, h: number): number {
  let best = { px: 0, stretch: "normal", cap: 0 };
  for (const stretch of STRETCH) {
    setFont(ctx, family, 100, stretch);
    const width = ctx.measureText(text).width || 1;
    const px = Math.min((w / width) * 100, h / CAP);
    const cap = px * CAP;
    if (cap > best.cap + 0.5 || (Math.abs(cap - best.cap) <= 0.5 && width * px > 0)) best = { px, stretch, cap };
  }
  setFont(ctx, family, best.px, best.stretch);
  ctx.fillText(text, x, y + best.cap);
  return best.cap;
}

/** Sets a sentence as large as it will go inside a box, breaking wherever that helps. */
function block(
  ctx: Ctx,
  family: string,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
  { stretch = "semi-expanded", weight = 900, lead = 0.9, max = Infinity } = {},
): number {
  const words = text.split(/\s+/).filter(Boolean);
  const wrap = (px: number): string[] | null => {
    setFont(ctx, family, px, stretch, weight);
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width <= w) line = next;
      else {
        if (!line || ctx.measureText(word).width > w) return null;
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
    return lines.length * px * lead <= h ? lines : null;
  };
  let lo = 6;
  let hi = Math.min(max, h);
  let lines = wrap(lo) ?? [text];
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    const attempt = wrap(mid);
    if (attempt) {
      lo = mid;
      lines = attempt;
    } else hi = mid;
  }
  setFont(ctx, family, lo, stretch, weight);
  lines.forEach((line, i) => ctx.fillText(line, x, y + lo * (CAP + i * lead)));
  return lo * (CAP + (lines.length - 1) * lead);
}

/** Whose card this is, and of what. On a wall of numbers this line is the whole explanation. */
function signature(ctx: Ctx, family: string, name: string, w: number) {
  const px = w * 0.066;
  setFont(ctx, family, px, "normal", 700);
  let short = name;
  let text = `${possessive(name)} 2026`;
  while (short.length > 2 && ctx.measureText(text).width > w * 0.84) {
    short = short.slice(0, -1).trimEnd();
    text = `${short}…'s 2026`;
  }
  ctx.fillText(text, w * 0.08, w * 0.08 + px * CAP);
}

const TOP = 0.2;

/**
 * Seats a character so its eyes land a set distance above the bottom edge, whatever its
 * build, and shrinks tall ones until hair, halos and flames clear the lettering.
 */
function seat(
  member: CastMember,
  { ratio, x, size, eyes, below, tilt = 0 }: { ratio: number; x: number; size: number; eyes: number; below: number; tilt?: number },
): Face["actor"] {
  const eyeLine = (member.eyes[0].y + member.eyes[1].y) / 2;
  const room = (ratio - eyes - below) / ((eyeLine - member.crown) / 240);
  const fit = Math.max(0.5, Math.min(size, room));
  return { x, y: ratio - eyes + ((236 - eyeLine) / 240) * fit, size: fit, tilt };
}

function portrait(r: WallRecap, member: CastMember, paper: [string, string]): Face {
  const title = getArchetype(r.archetypeId).title;
  return {
    slug: r.slug,
    label: `${r.name}, ${title}`,
    member,
    bg: paper[0],
    ink: paper[1],
    ratio: 1.36,
    actor: seat(member, { ratio: 1.36, x: 0.5, size: 0.98, eyes: 0.36, below: 0.56 }),
    paint: (ctx, w, _h, family) => {
      signature(ctx, family, r.name, w);
      block(ctx, family, title, w * 0.08, w * TOP, w * 0.86, w * 0.36, { stretch: "normal", lead: 0.86 });
    },
  };
}

function number(
  r: WallRecap,
  member: CastMember,
  paper: [string, string],
  value: string,
  unit: string,
  tall = false,
): Face {
  const ratio = tall ? 1.5 : 1.12;
  return {
    slug: r.slug,
    label: `${r.name}, ${value} ${unit}`,
    member,
    bg: paper[0],
    ink: paper[1],
    ratio,
    actor: tall
      ? seat(member, { ratio, x: 0.64, size: 0.86, eyes: 0.16, below: 0.98, tilt: -0.06 })
      : seat(member, { ratio, x: 0.56, size: 0.98, eyes: 0.15, below: 0.62 }),
    paint: (ctx, w, _h, family) => {
      signature(ctx, family, r.name, w);
      const cap = fill(ctx, family, value, w * 0.08, w * TOP, w * 0.84, w * (tall ? 0.66 : 0.3));
      setFont(ctx, family, w * 0.082, "normal", 800);
      ctx.fillText(unit, w * 0.08, w * TOP + cap + w * 0.115);
    },
  };
}

function quote(r: WallRecap, member: CastMember, paper: [string, string], text: string): Face {
  return {
    slug: r.slug,
    label: `${r.name} said: ${text}`,
    member,
    bg: paper[0],
    ink: paper[1],
    ratio: 1.24,
    actor: seat(member, { ratio: 1.24, x: 0.7, size: 0.74, eyes: 0.15, below: 0.8, tilt: 0.08 }),
    paint: (ctx, w, _h, family) => {
      signature(ctx, family, r.name, w);
      block(ctx, family, `“${text}”`, w * 0.08, w * TOP, w * 0.84, w * 0.62, {
        stretch: "condensed",
        weight: 800,
        lead: 0.98,
        max: w * 0.16,
      });
    },
  };
}

function verdict(r: WallRecap, member: CastMember, paper: [string, string]): Face {
  const text = sentence((AGI_VERDICTS[r.verdictId] ?? AGI_VERDICTS.probation).title.replace(/[()]/g, ""));
  return {
    slug: r.slug,
    label: `${r.name}, ${text}`,
    member,
    bg: paper[0],
    ink: paper[1],
    ratio: 0.8,
    actor: seat(member, { ratio: 0.8, x: 0.77, size: 0.6, eyes: 0.19, below: 0.2, tilt: 0.1 }),
    paint: (ctx, w, _h, family) => {
      signature(ctx, family, r.name, w);
      block(ctx, family, text, w * 0.08, w * TOP, w * 0.56, w * 0.5, { stretch: "condensed" });
    },
  };
}

/** Every poster a recap can make, most telling first. */
function postersFor(r: WallRecap): Face[] {
  const member = castFor(r.archetypeId);
  const papers = member.paper;
  let next = 0;
  const paper = () => papers[next++ % papers.length] as [string, string];

  const out: Face[] = [portrait(r, member, paper())];
  if (r.tokens >= 100_000) out.push(number(r, member, paper(), formatTokens(r.tokens), "tokens"));
  if (r.quote) out.push(quote(r, member, paper(), r.quote));
  if (r.curses >= 10) out.push(number(r, member, paper(), formatNumber(r.curses), "curses", true));
  out.push(verdict(r, member, paper()));
  if (r.polite >= 10) out.push(number(r, member, paper(), formatNumber(r.polite), "pleases"));
  if (r.streak >= 3) out.push(number(r, member, paper(), String(r.streak), "days straight", true));
  if (r.usd >= 50) out.push(number(r, member, paper(), formatUsd(r.usd), "at API prices"));
  if (r.switches >= 3) out.push(number(r, member, paper(), String(r.switches), "times unfaithful", true));
  if (r.sorry >= 5) out.push(number(r, member, paper(), String(r.sorry), "sorrys"));
  if (r.night >= 10) out.push(number(r, member, paper(), `${r.night}%`, "after midnight"));
  return out;
}

const MAX_FACES = 44;

/** A few recaps get every poster they have. A crowd gets one or two each. */
export function buildFaces(recaps: WallRecap[]): Face[] {
  if (recaps.length === 0) return [];
  const each = Math.max(1, Math.min(11, Math.ceil(26 / recaps.length)));
  const sets = recaps.map((r, i) => {
    const posters = postersFor(r);
    if (each >= posters.length) return posters;
    // Rotate which posters show so a full wall mixes portraits, numbers and quotes.
    return Array.from({ length: each }, (_, k) => posters[(k * 2 + (i % 3 === 0 ? 0 : i)) % posters.length] as Face);
  });
  const faces: Face[] = [];
  for (let k = 0; faces.length < MAX_FACES && k < 11; k++) {
    for (const set of sets) {
      const face = set[k];
      if (face && faces.length < MAX_FACES) faces.push(face);
    }
  }
  return faces;
}
