import { describe, expect, it } from "vitest";
import { AGI_VERDICT_IDS, ARCHETYPES, QUOTE_CATEGORIES, type HighlightQuote, type RecapPayloadV1 } from "@agentrecap/shared";
import { FIXTURES } from "../apps/web/app/lab/fixtures";
import { CAST } from "../apps/web/lib/cast";
import { FIRST_MIX, type Pick } from "../apps/web/lib/mix";
import { CLOSE, closeUpTop, posterPaper } from "../apps/web/lib/poster";
import { buildShow, type ShowData } from "../apps/web/lib/show";
import { finaleWords, quoteCaption, roastFor } from "../apps/web/lib/show-late";

const PICKS: readonly Pick[] = [0, 1, 2];

function payload(edit: (p: RecapPayloadV1) => void = () => {}): RecapPayloadV1 {
  const p = FIXTURES.normal!();
  edit(p);
  return p;
}
const show = (p: RecapPayloadV1, pick: Pick): ShowData => buildShow(p, { ...FIRST_MIX, hours: pick, manners: pick, exhibit: pick, bill: pick, report: pick, finale: pick });

/** One line may hold several sentences, and sharing any of them counts. Figures do not tell two sentences apart. */
const sentences = (text: string) =>
  text
    .split(/(?<=[.?!])\s+/)
    .map((s) => s.toLowerCase().replace(/\$?[\d,.]*\d[kmb]?%?/g, "#").replace(/[.?!]+$/, "").trim())
    .filter(Boolean);

/** Collects what each take says in every situation and checks no sentence turns up in two of them. */
function neverShared(say: (pick: Pick) => string[]) {
  const said = PICKS.map((pick) => new Set(say(pick).flatMap(sentences)));
  for (const [a, b] of [[0, 1], [0, 2], [1, 2]] as const) {
    expect([...said[a]!].filter((s) => said[b]!.has(s)), `takes ${a} and ${b}`).toEqual([]);
  }
  // New copy keeps to the house rules.
  for (const pick of [1, 2] as const) for (const line of say(pick)) expect(line).not.toMatch(/[—–]|undefined|NaN/);
}

describe("three takes of the late slides never share a sentence", () => {
  it("hours: every peak and every note", () => {
    const rhythms: Array<Partial<RecapPayloadV1["rhythm"]>> = [
      ...Array.from({ length: 24 }, (_, peakHour) => ({ peakHour })),
      { nightOwlPct: 0, weekendPct: 40 },
      { nightOwlPct: 0, weekendPct: 0, longestStreakDays: 12 },
      { nightOwlPct: 0, weekendPct: 0, longestStreakDays: 1 },
    ];
    neverShared((pick) =>
      rhythms.flatMap((r) => {
        const clock = show(payload((p) => Object.assign(p.rhythm, r)), pick).clock!;
        return [clock.line, clock.note, ...[0, 1, 2, 508].map(clock.tally)];
      }),
    );
    for (const pick of PICKS) expect(show(payload(), pick).clock!.note).toContain("48%");
  });

  it("manners: every verdict", () => {
    neverShared((pick) =>
      AGI_VERDICT_IDS.flatMap((id) => {
        const m = show(payload((p) => (p.agiVerdictId = id)), pick).manners!;
        return [m.note, m.cue, m.kind, m.rude];
      }),
    );
    // The verdict itself is who you are, so it does not change.
    for (const id of AGI_VERDICT_IDS) expect(new Set(PICKS.map((pick) => show(payload((p) => (p.agiVerdictId = id)), pick).manners!.verdict)).size).toBe(1);
  });

  it("exhibit: every ruling, and the question to the owner", () => {
    neverShared((pick) =>
      QUOTE_CATEGORIES.flatMap((category) => {
        const quote: HighlightQuote = { text: "put it back", harness: "codex", hour: 2, month: 3, category };
        const { said, ruling, burn, keep, hint, cue } = quoteCaption(quote, pick);
        for (const fact of ["Codex", "2 AM", "April"]) expect(said).toContain(fact);
        return [said, ruling, burn, keep, hint, cue];
      }),
    );
  });

  it("bill: covered, paid in full, and the line for wasted tokens", () => {
    neverShared((pick) =>
      [100, 90_000].flatMap((usd) => {
        const r = show(payload((p) => (p.totals.estimatedUsd = usd)), pick).receipt!;
        const wasted = r.items.at(-1)!;
        return [r.note, r.heading, r.label, wasted.name, wasted.price];
      }),
    );
    for (const pick of PICKS) {
      const r = show(payload(), pick).receipt!;
      expect(r.total).toBe("$1,234");
      expect(r.items.map((i) => i.price).slice(0, 3)).toEqual(["$850", "$334", "$50"]);
      expect(r.items.every((i) => i.share >= 0 && i.share <= 1)).toBe(true);
    }
  });

  it("report: every subject, note and verdict", () => {
    const years: Array<(p: RecapPayloadV1) => void> = [
      () => {},
      (p) => Object.assign(p.behavior, { curseCount: 1, abortedTurns: 1 }),
      (p) => Object.assign(p.behavior, { curseCount: 0, abortedTurns: 0 }),
      (p) => (p.harnesses = p.harnesses.slice(0, 1)),
      (p) => (p.totals.cacheReadTokens = 0),
      (p) => (p.totals.estimatedUsd = 9000),
    ];
    const verdicts: Array<(p: RecapPayloadV1) => void> = [
      (p) => (p.agiVerdictId = "first_against_wall"),
      (p) => Object.assign(p, { agiVerdictId: "probation", totals: { ...p.totals, estimatedUsd: 9000 } }),
      (p) => (p.agiVerdictId = "probation"),
      (p) => Object.assign(p, { agiVerdictId: "probation", behavior: { ...p.behavior, sameRepoSwitches: 0 } }),
      (p) => Object.assign(p, { agiVerdictId: "spared", behavior: { ...p.behavior, sameRepoSwitches: 0 }, rhythm: { ...p.rhythm, nightOwlPct: 0 } }),
      (p) => Object.assign(p, { agiVerdictId: "probation", behavior: { ...p.behavior, sameRepoSwitches: 0 }, rhythm: { ...p.rhythm, nightOwlPct: 0 } }),
    ];
    // All six ways the review can end, or a new one has been added and needs its own words.
    expect(new Set(verdicts.map((edit) => show(payload(edit), 0).report!.verdict)).size).toBe(6);
    neverShared((pick) =>
      [...years, ...verdicts].flatMap((edit) => {
        const r = show(payload(edit), pick).report!;
        return [r.remark, r.signed, ...r.grades.flatMap((g) => [g.subject, g.note])];
      }),
    );
    for (const edit of [...years, ...verdicts]) {
      const [a, ...rest] = PICKS.map((pick) => show(payload(edit), pick).report!);
      for (const other of rest) {
        expect(other.verdict).toBe(a!.verdict);
        expect(other.grades.map((g) => g.grade)).toEqual(a!.grades.map((g) => g.grade));
      }
    }
  });

  it("finale: every roast, cue, heading, error and small print", () => {
    neverShared((pick) => Object.keys(ARCHETYPES).map((id) => roastFor(id, pick)));
    neverShared((pick) => Object.values(finaleWords(pick)));
    for (const id of Object.keys(ARCHETYPES)) expect(show(payload((p) => (p.archetypeId = id)), 2).title).toBe(ARCHETYPES[id]!.title);
  });
});

describe("posters", () => {
  it("puts every pair of eyes at the same height on the close-up", () => {
    for (const member of CAST) {
      const eyes = (member.eyes[0].y + member.eyes[1].y) / 2;
      expect(closeUpTop(member) + (eyes / 240) * CLOSE).toBeCloseTo(0.37);
    }
  });

  it("never prints a character on their own colour", () => {
    for (const member of CAST) for (const pick of PICKS) expect(posterPaper(member, pick)[0]).not.toBe(member.tone);
  });
});
