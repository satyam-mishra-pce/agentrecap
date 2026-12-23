import { readFile } from "node:fs/promises";
import path from "node:path";
import { castSvg, svgDataUrl, type CastMember, type Pose } from "./cast";
import widths from "./og-widths.json";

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
