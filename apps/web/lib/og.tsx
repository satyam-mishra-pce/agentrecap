import { readFile } from "node:fs/promises";
import path from "node:path";
import { castSvg, svgDataUrl, type CastMember, type Pose } from "./cast";
import widths from "./og-widths.json";
import { CLOSE, closeUpTop, figureScale, posterPaper } from "./poster";
import type { ShowData } from "./show";
import { titleLines } from "./title";

/**
 * Lettering for share images. Satori cannot read a variable font, so the width axis ships
 * as static cuts and each line picks whichever cut fills its box best.
 */
const CUTS = [50, 62, 75, 88, 100, 118, 150] as const;
type Cut = (typeof CUTS)[number];
const CAP = 0.675;
/** Narrow cuts are already tight. Wide ones need pulling together. */
const track = (cut: Cut) => (cut <= 50 ? 0 : cut <= 62 ? -0.008 : cut <= 75 ? -0.016 : -0.025);

const files = new Map<string, Promise<Buffer>>();
function font(name: string): Promise<Buffer> {
  let file = files.get(name);
  if (!file) {
    file = readFile(path.join(process.cwd(), "assets/fonts/og", `${name}.ttf`));
    files.set(name, file);
  }
  return file;
}

export async function ogFonts() {
  const cuts = await Promise.all(CUTS.map(async (cut) => ({ name: `Cut${cut}`, data: await font(`black-${cut}`), weight: 900 as const, style: "normal" as const })));
  return [...cuts, { name: "Bold", data: await font("bold"), weight: 700 as const, style: "normal" as const }];
}

function measure(text: string, cut: Cut): number {
  const table = (widths as Record<string, Record<string, number>>)[String(cut)]!;
  let sum = 0;
  for (const ch of text) sum += (table[ch] ?? 0.7) + track(cut);
  return sum;
}

/** One line set as large as a box allows. */
export function OgLine({ text, width, height, color }: { text: string; width: number; height: number; color?: string }) {
  let best: { cut: Cut; size: number; fill: number } = { cut: 100, size: 0, fill: 0 };
  for (const cut of CUTS) {
    const em = measure(text, cut);
    const size = Math.min(width / em, height / CAP);
    const fill = size * em;
    if (size > best.size + 0.5 || (Math.abs(size - best.size) <= 0.5 && fill > best.fill)) best = { cut, size, fill };
  }
  return (
    <div
      style={{
        display: "flex",
        height: best.size * CAP,
        fontFamily: `Cut${best.cut}`,
        fontSize: best.size,
        letterSpacing: best.size * track(best.cut),
        lineHeight: 1,
        whiteSpace: "nowrap",
        color,
      }}
    >
      {/* The caps sit a little low in the line box. This lifts them onto the top edge. */}
      <span style={{ marginTop: best.size * -0.1025 }}>{text}</span>
    </div>
  );
}

export function OgStar({ member, size, style, ...pose }: { member: CastMember; size: number; style?: React.CSSProperties } & Pose) {
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
  return <img src={svgDataUrl(castSvg(member, { ...pose, size: Math.round(size) }))} width={size} height={size} style={{ position: "absolute", ...style }} />;
}

interface Poster {
  data: ShowData;
  sign: string;
  domain: string;
}

export type OgFormat = "story" | "landscape";
export const ogSize = (format: OgFormat) => (format === "story" ? { width: 1080, height: 1350 } : { width: 1200, height: 630 });

/** The poster from the end of the show, in whichever of its three layouts this recap was dealt. */
export function OgPoster({ format, ...poster }: Poster & { format: OgFormat }) {
  return LAYOUTS[format][poster.data.mix.finale](poster);
}

/** The first poster at 4:5: the character under their name. */
function story0({ data, sign, domain }: Poster) {
  const [bg, ink] = data.character.paper[0]!;
  const w = 1080;
  const pad = w * 0.068;
  return (
    <div style={{ display: "flex", width: "100%", height: "100%", position: "relative", background: bg, color: ink, fontFamily: "Bold" }}>
      <div style={{ position: "absolute", top: w * 0.062, left: pad, display: "flex", fontSize: w * 0.05, letterSpacing: -1 }}>{cutOff(sign, w - pad * 2, w * 0.05)}</div>
      <div style={{ position: "absolute", top: w * 0.16, left: pad, display: "flex", flexDirection: "column", gap: w * 0.032 }}>
        {titleLines(data.title).map((line) => (
          <OgLine key={line} text={line} width={w - pad * 2} height={w * 0.155} />
        ))}
      </div>
      <div style={{ position: "absolute", top: w * 0.548, left: pad, display: "flex", width: w * 0.8, fontSize: w * 0.04, lineHeight: 1.24, letterSpacing: -0.5, textWrap: "balance" }}>{data.roast}</div>
      <OgStar member={data.character} size={w * 0.68} look={[0.1, -0.1]} style={{ left: w * 0.16, top: w * 0.65 }} />
      {stats(data, domain, ink, bg, { height: w * 0.2, pad, label: w * 0.029, value: w * 0.066 })}
    </div>
  );
}

/** What X, Slack and iMessage unfurl. */
function landscape0({ data, sign, domain }: Poster) {
  const [bg, ink] = data.character.paper[0]!;
  const pad = 56;
  return (
    <div style={{ display: "flex", width: "100%", height: "100%", position: "relative", background: bg, color: ink, fontFamily: "Bold" }}>
      <OgStar member={data.character} size={540} look={[-0.7, 0]} style={{ left: 688, top: 74 }} />
      <div style={{ position: "absolute", top: 50, left: pad, display: "flex", fontSize: 36, letterSpacing: -0.8 }}>{sign}</div>
      <div style={{ position: "absolute", top: 122, left: pad, display: "flex", flexDirection: "column", gap: 24 }}>
        {titleLines(data.title).map((line) => (
          <OgLine key={line} text={line} width={640} height={122} />
        ))}
      </div>
      <div style={{ position: "absolute", top: 416, left: pad, display: "flex", width: 600, fontSize: 28, lineHeight: 1.24, letterSpacing: -0.4, textWrap: "balance" }}>{data.roast}</div>
      {stats(data, domain, ink, bg, { height: 118, pad, label: 20, value: 44 })}
    </div>
  );
}

function stats(data: ShowData, domain: string, bg: string, ink: string, s: { height: number; pad: number; label: number; value: number }) {
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        height: s.height,
        padding: `0 ${s.pad}px`,
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        background: bg,
        color: ink,
      }}
    >
      {data.stats.map((stat) => (
        <div key={stat.label} style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: s.label }}>{stat.label}</span>
          <span style={{ fontSize: s.value, fontFamily: "Cut88", lineHeight: 1.12, letterSpacing: s.value * -0.03 }}>{stat.value}</span>
        </div>
      ))}
      {s.height < 150 ? <span style={{ fontSize: 24, fontFamily: "Bold" }}>{domain}</span> : null}
    </div>
  );
}

const PAGE = { display: "flex", width: "100%", height: "100%", position: "relative", overflow: "hidden", fontFamily: "Bold" } as const;

/** Satori cannot end a line in an ellipsis for us. Measured on the black cut, which is a touch wider than the bold. */
function cutOff(text: string, width: number, size: number): string {
  if (measure(text, 100) * size <= width) return text;
  let end = text.length;
  while (end > 1 && measure(`${text.slice(0, end)}…`, 100) * size > width) end--;
  return `${text.slice(0, end).trimEnd()}…`;
}

/** Runs its children up the page: `x` is their left edge, `y` where they start, `long` how far they may climb. */
function Climb({ x, y, long, deep, children }: { x: number; y: number; long: number; deep: number; children: React.ReactNode }) {
  // Satori turns things about their middle, so the box is placed by where its middle ends up.
  return <div style={{ position: "absolute", left: x + deep / 2 - long / 2, top: y - long / 2 - deep / 2, width: long, height: deep, display: "flex", transform: "rotate(-90deg)" }}>{children}</div>;
}

function Lines({ data, width, height, gap, color }: { data: ShowData; width: number; height: number; gap: number; color: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap }}>
      {titleLines(data.title).map((line) => (
        <OgLine key={line} text={line} width={width} height={height} color={color} />
      ))}
    </div>
  );
}

function Figures({ data, label, value, width, across = 4, gap = 0 }: { data: ShowData; label: number; value: number; width: number; across?: 2 | 4; gap?: number }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", width, justifyContent: across === 4 ? "space-between" : "flex-start", rowGap: gap }}>
      {data.stats.map((stat, i) => (
        <div key={stat.label} style={{ display: "flex", flexDirection: "column", ...(across === 2 ? { width: i % 2 ? "44%" : "56%" } : {}) }}>
          <span style={{ fontSize: label }}>{stat.label}</span>
          <span style={{ fontSize: value * figureScale(stat.value), fontFamily: "Cut88", lineHeight: 1.1, letterSpacing: value * -0.03 }}>{stat.value}</span>
        </div>
      ))}
    </div>
  );
}

/** Too close: the face runs off the paper and the words sit on a slab across the chin. */
function story1({ data, sign }: Poster) {
  const [bg, ink] = posterPaper(data.character, 1);
  const w = 1080;
  const pad = w * 0.068;
  return (
    <div style={{ ...PAGE, background: bg, color: bg }}>
      <OgStar member={data.character} size={w * CLOSE} look={[0.15, 0.1]} style={{ left: (w * (1 - CLOSE)) / 2, top: w * closeUpTop(data.character) }} />
      <div style={{ position: "absolute", left: -w * 0.1, top: w * 0.675, width: w * 1.2, height: w * 0.8, background: ink, transform: "rotate(-3deg)" }} />
      <div style={{ position: "absolute", top: w * 0.05, left: w * 0.05, display: "flex", padding: `${w * 0.015}px ${w * 0.036}px ${w * 0.019}px`, borderRadius: w * 0.05, background: ink, fontSize: w * 0.048, lineHeight: 1.1, letterSpacing: -1 }}>{cutOff(sign, w * 0.82, w * 0.048)}</div>
      <div style={{ position: "absolute", top: w * 0.74, left: pad, display: "flex" }}>
        <Lines data={data} width={w - pad * 2} height={w * 0.098} gap={w * 0.026} color={bg} />
      </div>
      <div style={{ position: "absolute", top: w * 1.01, left: pad, display: "flex", width: w * 0.84, fontSize: w * 0.036, lineHeight: 1.2, letterSpacing: -0.5, textWrap: "balance" }}>{data.roast}</div>
      <div style={{ position: "absolute", bottom: w * 0.05, left: pad, display: "flex" }}>
        <Figures data={data} width={w - pad * 2} label={w * 0.028} value={w * 0.06} />
      </div>
    </div>
  );
}

function landscape1({ data, sign, domain }: Poster) {
  const [bg, ink] = posterPaper(data.character, 1);
  const face = 800;
  return (
    <div style={{ ...PAGE, background: bg, color: bg }}>
      <OgStar member={data.character} size={face} look={[0.6, 0]} style={{ left: 268 - face / 2, top: 300 - (((data.character.eyes[0].y + data.character.eyes[1].y) / 2) / 240) * face }} />
      <div style={{ position: "absolute", left: 520, top: -90, width: 900, height: 820, background: ink, transform: "rotate(5deg)" }} />
      <div style={{ position: "absolute", top: 50, left: 596, display: "flex", fontSize: 34, letterSpacing: -0.8 }}>{cutOff(sign, 540, 34)}</div>
      <div style={{ position: "absolute", top: 126, left: 592, display: "flex" }}>
        <Lines data={data} width={552} height={104} gap={24} color={bg} />
      </div>
      <div style={{ position: "absolute", top: 394, left: 586, display: "flex", width: 556, fontSize: 28, lineHeight: 1.22, letterSpacing: -0.4, textWrap: "balance" }}>{data.roast}</div>
      <div style={{ position: "absolute", bottom: 78, left: 576, display: "flex" }}>
        <Figures data={data} width={568} label={19} value={42} />
      </div>
      <div style={{ position: "absolute", bottom: 30, left: 574, display: "flex", fontSize: 22 }}>{domain}</div>
    </div>
  );
}

/** Sideways: the name climbs the left edge and the character leans in from the right. */
function story2({ data, sign }: Poster) {
  const [bg, ink] = posterPaper(data.character, 2);
  const w = 1080;
  const right = w * 0.545;
  return (
    <div style={{ ...PAGE, background: bg, color: ink }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: w * 0.49, height: w * 1.25, background: ink }} />
      <Climb x={w * 0.062} y={w * 1.185} long={w * 1.12} deep={w * 0.368}>
        <Lines data={data} width={w * 1.12} height={w * 0.168} gap={w * 0.032} color={bg} />
      </Climb>
      <OgStar member={data.character} size={w * 0.66} look={[-0.6, -0.1]} style={{ left: w * 0.45, top: w * 0.33, transform: "rotate(-9deg)" }} />
      <div style={{ position: "absolute", top: w * 0.055, left: right, display: "flex", width: w * 0.4, fontSize: w * 0.044, lineHeight: 1.1, letterSpacing: -1 }}>{cutOff(sign, w * 0.4, w * 0.044)}</div>
      <div style={{ position: "absolute", top: w * 0.135, left: right, display: "flex", width: w * 0.405, fontSize: w * 0.04, lineHeight: 1.22, letterSpacing: -0.5, textWrap: "balance" }}>{data.roast}</div>
      <div style={{ position: "absolute", bottom: w * 0.05, left: right, display: "flex" }}>
        <Figures data={data} width={w * 0.405} across={2} gap={w * 0.016} label={w * 0.028} value={w * 0.05} />
      </div>
    </div>
  );
}

function landscape2({ data, sign, domain }: Poster) {
  const [bg, ink] = posterPaper(data.character, 2);
  return (
    <div style={{ ...PAGE, background: bg, color: ink }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: 338, height: 630, background: ink }} />
      <Climb x={44} y={590} long={550} deep={248}>
        <Lines data={data} width={550} height={112} gap={24} color={bg} />
      </Climb>
      <OgStar member={data.character} size={500} look={[-0.7, 0]} style={{ left: 760, top: 150, transform: "rotate(-9deg)" }} />
      <div style={{ position: "absolute", top: 50, left: 392, display: "flex", fontSize: 34, letterSpacing: -0.8 }}>{cutOff(sign, 750, 34)}</div>
      <div style={{ position: "absolute", top: 112, left: 392, display: "flex", width: 430, fontSize: 38, lineHeight: 1.14, letterSpacing: -0.9, textWrap: "balance" }}>{data.roast}</div>
      <div style={{ position: "absolute", bottom: 84, left: 392, display: "flex" }}>
        <Figures data={data} width={400} across={2} gap={14} label={20} value={46} />
      </div>
      <div style={{ position: "absolute", bottom: 38, left: 392, display: "flex", fontSize: 22 }}>{domain}</div>
    </div>
  );
}

const LAYOUTS = { story: [story0, story1, story2], landscape: [landscape0, landscape1, landscape2] } as const;
