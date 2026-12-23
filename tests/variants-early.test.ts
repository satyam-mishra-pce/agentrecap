import { describe, expect, it } from "vitest";
import { recapPayloadV1Schema, type RecapPayloadV1 } from "@agentrecap/shared";
import { FIXTURES } from "../apps/web/app/lab/fixtures";
import { FIRST_MIX, SLIDES, mixFor, type Pick, type SlideId } from "../apps/web/lib/mix";
import { buildShow, climb, shareOf, shopping, type ShowData } from "../apps/web/lib/show";
import { CATCHPHRASES } from "../packages/shared/src/dictionaries";

const PICKS: Pick[] = [0, 1, 2];
const NAMES = Object.keys(FIXTURES);

const edited = (name: string, edit: (p: RecapPayloadV1) => void) => {
  const p = FIXTURES[name]!();
  edit(p);
  return p;
};

/** One payload for every way the copy can turn. */
const BRANCHES: Record<string, RecapPayloadV1> = {
  ...Object.fromEntries(NAMES.map((n) => [n, FIXTURES[n]!()])),
  "one person on the side": edited("normal", (p) => {
    p.behavior.sameRepoSwitches = 0;
  }),
  "sessions only, on the side": edited("thin", (p) => {
    p.harnesses.push({ ...p.harnesses[0]!, id: "amp", sessions: 40 });
  }),
  "free, but busy": edited("normal", (p) => {
    p.totals.estimatedUsd = 0;
  }),
  "one of everything": edited("small", (p) => {
    Object.assign(p.totals, { prompts: 1, sessions: 1, activeDays: 1 });
    Object.assign(p.behavior, { politeCount: 1, curseCount: 1 });
    p.tools.totalToolCalls = 1;
    p.rhythm.longestStreakDays = 1;
  }),
  "few words each": edited("small", (p) => {
    p.totals.assistantWords = p.totals.userWords;
  }),
  "many tools, no shell": edited("normal", (p) => {
    p.tools.topTools = [];
  }),
  "a phrase nobody has heard": edited("normal", (p) => {
    p.behavior.topCatchphrases = [{ phrase: "yolo", count: 9 }, { phrase: "bro", count: 4 }];
  }),
  ...Object.fromEntries(
    CATCHPHRASES.map(({ phrase }) => [`says ${phrase}`, edited("normal", (p) => {
      p.behavior.topCatchphrases = [{ phrase, count: 40 }, { phrase: phrase === "bro" ? "wait" : "bro", count: 12 }];
    })]),
  ),
};

/** Every piece of copy a slide puts on screen, minus the bare facts: numbers, agent names, your own words. */
const COPY: Partial<Record<SlideId, (d: ShowData) => string[]>> = {
  title: (d) => [d.hello.who("Ada"), d.hello.who(null), d.hello.bubble],
  intake: (d) => [d.intake.bubble, d.intake.foot, ...d.meal],
  damage: (d) => [`${d.damage.value} ${d.damage.label}`, d.damage.line, d.damage.note],
  affair: (d) => (d.affair ? [d.affair.line, d.affair.note] : []),
  voice: (d) => (d.voice ? [d.voice.cue, d.voice.line, d.voice.note] : []),
  trust: (d) => (d.trust ? [d.trust.line, d.trust.note] : []),
};

const sentences = (text: string) => text.split(/(?<=[.?!])\s+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
const mixOf = (pick: Pick) => Object.fromEntries(SLIDES.map((id) => [id, pick])) as typeof FIRST_MIX;

describe("three takes of the first half", () => {
  for (const [slide, copy] of Object.entries(COPY)) {
    it(`never repeats a sentence between takes of ${slide}`, () => {
      const heard = PICKS.map((pick) => new Set(Object.values(BRANCHES).flatMap((p) => copy!(buildShow(p, mixOf(pick))).flatMap(sentences))));
      for (const [a, b] of [[0, 1], [0, 2], [1, 2]] as const) expect([...heard[a]!].filter((s) => heard[b]!.has(s))).toEqual([]);
      for (const set of heard) expect(set.size).toBeGreaterThan(0);
    });
  }

  it("writes plainly: no dashes, no missing values, no singular plurals", () => {
    for (const [name, p] of Object.entries(BRANCHES))
      for (const pick of PICKS) {
        const data = buildShow(p, mixOf(pick));
        const all = Object.values(COPY).flatMap((copy) => copy!(data)).concat(data.affair?.chat.map((m) => m.text) ?? []);
        for (const text of all) {
          expect(text, name).not.toMatch(/[—–]|undefined|NaN|Infinity/);
          if (pick > 0) expect(text, name).not.toMatch(/(^|\s)1 (days|prompts|requests|outbursts|errands|courtesies|nice words|sit-downs)\b/);
        }
      }
  });

  it("has two more comebacks for every phrase the scanner knows", () => {
    for (const { phrase } of CATCHPHRASES)
      for (const pick of [1, 2] as const) expect(["The needle is stuck.", "Your eyes are fine."]).not.toContain(buildShow(BRANCHES[`says ${phrase}`]!, mixOf(pick)).voice!.note);
  });

  it("does its sums where everyone can check them", () => {
    expect(shopping(1234)).toBe("That is 88 pizzas at $14 each.");
    expect(shopping(62_390)).toBe("That is 5 used Corollas at $12,000 each.");
    expect(shopping(5)).toBe("That is 20 bananas at 25 cents each.");
    expect(buildShow(BRANCHES.normal!, mixOf(2)).damage.note).toBe("That is $3.38 a day, holidays included.");
  });

  it("counts up without outgrowing the final number, and ends on it", () => {
    for (const p of Object.values(BRANCHES)) {
      const { damage } = buildShow(p, FIRST_MIX);
      for (let i = 0; i <= 200; i++) expect(climb(damage, i / 200).length).toBeLessThanOrEqual(Math.max(3, damage.value.length));
      expect(climb(damage, 1)).toBe(damage.value);
    }
  });

  it("lets every agent in the chat speak for its own share", () => {
    for (const p of Object.values(BRANCHES)) {
      const { lovers, chat } = buildShow(p, mixOf(2)).affair!;
      if (lovers.length === 1) continue;
      lovers.forEach((_, i) => expect(chat.find((m) => m.from === i)!.text).toContain(shareOf(lovers, i)));
    }
  });

  it("knows who you moved in with", () => {
    const { affair } = buildShow(BRANCHES.moved!, mixOf(1));
    expect(affair!.lovers[affair!.settled!]!.name).toBe("Claude");
    expect(affair!.line).toBe("Spotted in July, leaving with Claude.");
  });
});

describe("the mix", () => {
  it("survives publishing: the quote, the archetype and the badges do not count", () => {
    const p = FIXTURES.normal!();
    const mix = mixFor(p);
    const published = JSON.parse(JSON.stringify({ ...p, archetypeId: "vibe_architect", agiVerdictId: "spared", badgeIds: [], highlightQuote: { text: "no", harness: "codex", hour: 1, month: 1, category: "polite" } }));
    expect(mixFor(published)).toEqual(mix);
    expect(buildShow(p).mix).toEqual(mix);
  });

  it("deals every take of every slide about equally, and each slide on its own", () => {
    const tally = Object.fromEntries(SLIDES.map((id) => [id, [0, 0, 0]])) as Record<SlideId, number[]>;
    const seen = new Set<string>();
    for (let i = 0; i < 3000; i++) {
      const mix = mixFor(edited("normal", (p) => {
        p.generatedAt = new Date(Date.UTC(2026, 11, 1) + i * 61_000).toISOString();
      }));
      seen.add(Object.values(mix).join(""));
      for (const id of SLIDES) tally[id][mix[id]]!++;
    }
    for (const id of SLIDES) for (const n of tally[id]) expect(n, id).toBeGreaterThan(880);
    expect(seen.size).toBeGreaterThan(2900);
  });
});

describe("the lab", () => {
  it("rehearses with recaps that could be real", () => {
    for (const name of NAMES) expect(recapPayloadV1Schema.safeParse(FIXTURES[name]!()).error?.issues ?? [], name).toEqual([]);
  });
});
