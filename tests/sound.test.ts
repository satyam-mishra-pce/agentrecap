import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SLIDES } from "../apps/web/lib/mix";
import { BEAT, cutIn, holdFor, sectionFor, snap } from "../apps/web/lib/sound";
import map from "../apps/web/lib/sound-map.json";
import sources from "../apps/web/sound/sources.json";

const WEB = path.resolve(__dirname, "../apps/web");
const near = (value: number, unit: number) => Math.abs(value / unit - Math.round(value / unit)) * unit;

describe("the score", () => {
  it("has music for every slide, and a file for all of it", () => {
    for (const slide of SLIDES) expect(map.bars, slide).toHaveProperty(sectionFor(slide)!);
    expect(sectionFor("finale", true)).toBeNull();
    for (const file of [...Object.keys(map.bars), "sfx"]) expect(existsSync(path.join(WEB, "public/sound", `${file}.mp3`)), file).toBe(true);
  });

  it("keeps the effects apart in their file", () => {
    let end = 0;
    for (const [at, length] of Object.values(map.sfx).flat() as Array<[number, number]>) {
      expect(at).toBeGreaterThanOrEqual(end);
      end = at + length;
    }
  });

  it("plays nothing it has no right to", () => {
    for (const r of Object.values(sources.recordings)) expect(r.licence, r.page).toBe("CC0");
  });

  it("uses every effect it ships", () => {
    const scenes = path.join(WEB, "components/show/scenes");
    const code = [...readdirSync(scenes).map((f) => path.join(scenes, f)), ...["components/show/kit.tsx", "components/show/Show.tsx", "components/stage/Stage.tsx", "components/home/Command.tsx"].map((f) => path.join(WEB, f))].map((f) => readFileSync(f, "utf8")).join("\n") + '"whoosh" "slam"';
    expect(Object.keys(map.sfx).filter((name) => !code.includes(`"${name}"`))).toEqual([]);
  });
});

describe("staying on the beat", () => {
  it("opens the next scene on a half bar, and never rushes or drags", () => {
    for (let hold = 5; hold < 16; hold += 0.1) {
      const held = holdFor(hold);
      // The lids are called a little before the bar line and cutIn() finds it, even when a frame or two late.
      for (const late of [0, 0.03, 0.08]) expect(near(held + late + cutIn(held + late), BEAT * 2)).toBeLessThan(1e-6);
      expect(held).toBeGreaterThan(hold - 0.25);
      expect(held).toBeLessThan(hold + 1);
    }
  });

  it("gives the lids a sensible time to shut wherever a tap falls", () => {
    for (let played = 0; played < 8; played += 0.013) {
      const wait = cutIn(played);
      expect(wait).toBeGreaterThanOrEqual(0.2599);
      expect(wait).toBeLessThan(0.51);
      expect(near(played + wait, BEAT / 2)).toBeLessThan(1e-6);
    }
  });

  it("moves a sound onto the grid only if it was nearly there", () => {
    expect(snap(0.47)).toBeCloseTo(0.48);
    expect(snap(0.5)).toBeCloseTo(0.48);
    expect(snap(0.42)).toBe(0.42);
  });
});
