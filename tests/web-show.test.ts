import { afterEach, describe, expect, it, vi } from "vitest";
import { deflateRawSync } from "node:zlib";
import type { Handoff, RecapPayloadV1 } from "@agentrecap/shared";
import { CAST, castFor, groundFor } from "../apps/web/lib/cast";
import { readHandoff } from "../apps/web/lib/handoff";
import { resetReadEndpointCooldowns } from "../apps/web/lib/atproto-read";
import { COLLECTIONS } from "../apps/web/lib/atproto-types";
import { FIRST_MIX } from "../apps/web/lib/mix";
import { fetchFeed } from "../apps/web/lib/recaps-store";
import { buildShow, niceUnit } from "../apps/web/lib/show";
import { possessive, sentence } from "../apps/web/lib/text";
import { titleLines } from "../apps/web/lib/title";
import { buildCreateUrl } from "../packages/cli/src/handoff";
import { ARCHETYPES } from "../packages/shared/src/index";

function payload(edit: (p: RecapPayloadV1) => void = () => {}): RecapPayloadV1 {
  const p: RecapPayloadV1 = {
    schemaVersion: 1,
    year: 2026,
    generatedAt: "2026-12-23T00:00:00.000Z",
    timezoneOffsetMin: 0,
    totals: {
      sessions: 40, prompts: 400, subagentTurns: 0, userWords: 9000, assistantWords: 45000, avgPromptWords: 22,
      longestPromptWords: 300, activeDays: 90, activeMonths: 9, distinctProjects: 5, totalTokens: 820_000_000,
      inputTokens: 10_000_000, outputTokens: 10_000_000, cacheReadTokens: 700_000_000, cacheWriteTokens: 0,
      reasoningTokens: 0, estimatedUsd: 1234, tokensEstimatedPct: 0,
    },
    harnesses: [
      { id: "claude_code", sessions: 30, prompts: 300, tokens: 600_000_000, estimatedUsd: 900, firstSeenMonth: 0, lastSeenMonth: 11 },
      { id: "codex", sessions: 10, prompts: 100, tokens: 220_000_000, estimatedUsd: 334, firstSeenMonth: 2, lastSeenMonth: 11 },
    ],
    orchestratorsDetected: [],
    topModels: [{ model: "claude-opus-5", turns: 300, tokens: 600_000_000, estimatedUsd: 900 }],
    rhythm: {
      hourlyPrompts: Array.from({ length: 24 }, (_, h) => (h === 2 ? 170 : 10)),
      weekdayPrompts: [40, 60, 60, 60, 60, 60, 60],
      monthlyPrompts: [34, 34, 34, 34, 33, 33, 33, 33, 33, 33, 33, 33],
      monthlyTokens: new Array<number>(12).fill(1),
      peakHour: 2, peakWeekday: 1, peakMonth: 0, peakDayPrompts: 30, peakDayTokens: 1, peakDayHarnesses: 1,
      longestStreakDays: 12, longestBreakDays: 3, longestSessionMin: 80, longestSessionPrompts: 20,
      nightOwlPct: 48, weekendPct: 25, sundayEveningPct: 2,
    },
    behavior: {
      curseCount: 60, cursedPrompts: 40, politeCount: 30, apologyCount: 2, allCapsPrompts: 1, lowercasePromptsPct: 50,
      shortPromptsCount: 20, manifestoPromptsCount: 2, scopeCreepCount: 1, exclamationCount: 1, questionPrompts: 20,
      retryLoopCount: 1, wastedTokensEstimate: 0, abortedTurns: 9, sameRepoSwitches: 14, multiHarnessDays: 4,
      earlyPolitePct: 0, lateCursePct: 0, topCurseWords: [], topCatchphrases: [{ phrase: "bro", count: 90 }, { phrase: "wait", count: 20 }],
    },
    tools: { totalToolCalls: 9000, maxToolCallsInOneTurn: 20, avgToolCallsPerPrompt: 22, toolErrorCount: 3, topTools: [{ name: "bash", count: 4100 }] },
    archetypeId: "three_am_goblin",
    agiVerdictId: "first_against_wall",
    badgeIds: ["asked_dad"],
  };
  edit(p);
  return p;
}

describe("the show", () => {
  it("counts out the real total in balls of a round size", () => {
    const { damage } = buildShow(payload(), FIRST_MIX);
    expect(damage.value).toBe("820M");
    expect(damage.each).toBe("One ball is 5M.");
    expect(damage.total).toBeGreaterThan(100);
    expect(damage.total).toBeLessThan(260);
    expect(damage.at(damage.total)).toBe("820M");
    expect(damage.at(0)).toBe("0");
  });

  it("rounds units to 1, 2 or 5", () => {
    expect(niceUnit(34, 210)).toBe(1);
    expect(niceUnit(13_354_474_395, 210)).toBe(100_000_000);
    expect(niceUnit(900, 210)).toBe(5);
  });

  it("calls out switching, and rewards loyalty", () => {
    expect(buildShow(payload(), FIRST_MIX).affair?.line).toBe("You went behind Claude's back 14 times.");
    const loyal = buildShow(payload((p) => { p.harnesses = [{ ...p.harnesses[0]!, prompts: 400 }]; p.behavior.sameRepoSwitches = 0; }), FIRST_MIX);
    expect(loyal.affair?.line).toBe("100% loyal to Claude.");
    expect(loyal.report?.grades.find((g) => g.subject === "Loyalty")?.grade).toBe("A+");
  });

  it("drops scenes it has no numbers for instead of padding them", () => {
    const thin = buildShow(payload((p) => {
      p.totals.prompts = 0;
      p.totals.totalTokens = 0;
      p.totals.estimatedUsd = 0;
      p.totals.userWords = 0;
      p.harnesses = [{ id: "windsurf", sessions: 184, prompts: 0, tokens: 0, estimatedUsd: 0, firstSeenMonth: 0, lastSeenMonth: 1 }];
      p.topModels = [];
      p.rhythm.hourlyPrompts = new Array<number>(24).fill(0);
      p.behavior = { ...p.behavior, curseCount: 0, politeCount: 0, apologyCount: 0, topCatchphrases: [] };
      p.tools = { ...p.tools, totalToolCalls: 0, topTools: [] };
    }), FIRST_MIX);
    expect([thin.voice, thin.trust, thin.clock, thin.manners, thin.receipt, thin.report]).toEqual([null, null, null, null, null, null]);
    expect(thin.damage.unit).toBe("sessions");
    expect(thin.damage.line).toBe("Every one of them sealed.");
    expect(thin.affair?.lovers).toHaveLength(1);
  });

  it("has a character for every archetype and never stands one on its own colour", () => {
    for (const id of Object.keys(ARCHETYPES)) expect(castFor(id).id).toBe(id);
    for (const member of CAST) for (const [ground] of member.paper) expect(ground).not.toBe(member.tone);
    expect(groundFor(castFor("poly_agentic_cheater"), ["#ff3b30", "#3350ff"])).toBe("#3350ff");
  });

  it("splits titles into two even lines", () => {
    expect(titleLines("The Robot Middle Manager")).toEqual(["Robot Middle", "Manager"]);
    expect(titleLines("The 3 AM Goblin")).toEqual(["3 AM", "Goblin"]);
    expect(sentence("Performance Improvement Plan (PIP)")).toBe("Performance improvement plan (PIP)");
    expect(possessive("Jules")).toBe("Jules'");
  });
});

describe("terminal to browser", () => {
  const handoff: Handoff = {
    v: 1,
    cli: "1.1.0",
    name: "Satyam",
    quotes: [{ text: "no. not like that. put it back", harness: "codex", hour: 2, month: 3, category: "crashout" }],
    payload: payload(),
  };

  it("survives the trip through the URL fragment", async () => {
    const url = buildCreateUrl("https://agentrecap.vercel.app/", handoff);
    expect(url).toMatch(/^https:\/\/agentrecap\.vercel\.app\/create#[A-Za-z0-9_-]+$/);
    expect(url.length).toBeLessThan(8000);
    expect(await readHandoff(url.split("#")[1]!)).toEqual(handoff);
  });

  it("refuses a link that was cut short or carries an impossible recap", async () => {
    const packed = buildCreateUrl("https://x.dev", handoff).split("#")[1]!;
    expect(await readHandoff(packed.slice(0, 200))).toBeNull();
    const broken = { ...handoff, payload: { ...handoff.payload, year: 1999 } };
    expect(await readHandoff(deflateRawSync(JSON.stringify(broken)).toString("base64url"))).toBeNull();
  });
});

describe("the feed", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    resetReadEndpointCooldowns();
  });

  it("asks for the highest rkeys first and tops featured up with the newest", async () => {
    vi.stubEnv("ATPROTO_REPO_DID", "did:plc:test");
    const asked: URL[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: string) => {
      const url = new URL(input);
      asked.push(url);
      const collection = url.searchParams.get("collection")!;
      const card = (slug: string) => ({ uri: `at://did:plc:test/${collection}/${slug}`, value: { slug, displayName: slug } });
      const records = collection === COLLECTIONS.featured ? [card("b")] : [card("c"), card("b"), card("a")];
      return new Response(JSON.stringify({ records }), { status: 200 });
    }));

    expect((await fetchFeed("tokens", 15)).map((r) => r.slug)).toEqual(["c", "b", "a"]);
    // With reverse=true a PDS returns the lowest rkeys first, which puts last place at the top.
    expect(asked.every((url) => !url.searchParams.has("reverse"))).toBe(true);
    expect((await fetchFeed("featured", 3)).map((r) => r.slug)).toEqual(["b", "c", "a"]);
  });
});
