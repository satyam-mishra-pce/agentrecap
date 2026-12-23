import { describe, expect, it } from "vitest";
import {
  buildShareTweet,
  buildRecapDeck,
  computeAgiVerdictId,
  computeArchetypeId,
  computeBadges,
  containsBlockedContent,
  estimateCostUsd,
  generatePerformanceReview,
  isPayloadPlausible,
  isValidPromoUrl,
  normalizeModelName,
  scrubQuoteText,
  recapPayloadV1Schema,
  type RecapPayloadV1,
} from "@agentrecap/shared";

function makeValidPayload(overrides: Partial<RecapPayloadV1> = {}): RecapPayloadV1 {
  const hourly = new Array<number>(24).fill(0);
  hourly[2] = 60;
  hourly[14] = 40;
  const weekday = [15, 20, 20, 15, 10, 10, 10];
  const monthly = [10, 10, 10, 10, 10, 10, 10, 10, 5, 5, 5, 5];
  const monthlyTokens = monthly.map((m) => m * 100_000);

  const base: RecapPayloadV1 = {
    schemaVersion: 1,
    year: 2026,
    generatedAt: "2026-12-23T00:00:00.000Z",
    timezoneOffsetMin: 0,
    totals: {
      sessions: 18,
      prompts: 100,
      subagentTurns: 12,
      userWords: 1200,
      assistantWords: 24000,
      avgPromptWords: 12,
      longestPromptWords: 180,
      activeDays: 25,
      activeMonths: 12,
      distinctProjects: 4,
      totalTokens: 10_000_000,
      inputTokens: 1_000_000,
      outputTokens: 500_000,
      cacheReadTokens: 8_000_000,
      cacheWriteTokens: 500_000,
      reasoningTokens: 0,
      estimatedUsd: 120.5,
      tokensEstimatedPct: 0,
    },
    harnesses: [
      {
        id: "claude_code",
        sessions: 12,
        prompts: 70,
        tokens: 7_000_000,
        estimatedUsd: 80,
        firstSeenMonth: 0,
        lastSeenMonth: 11,
      },
      {
        id: "codex",
        sessions: 6,
        prompts: 30,
        tokens: 3_000_000,
        estimatedUsd: 40.5,
        firstSeenMonth: 2,
        lastSeenMonth: 11,
      },
    ],
    orchestratorsDetected: ["herdr"],
    topModels: [
      { model: "claude-opus-4-6", turns: 80, tokens: 7_000_000, estimatedUsd: 80 },
      { model: "gpt-5-codex", turns: 30, tokens: 3_000_000, estimatedUsd: 40.5 },
    ],
    rhythm: {
      hourlyPrompts: hourly,
      weekdayPrompts: weekday,
      monthlyPrompts: monthly,
      monthlyTokens,
      peakHour: 2,
      peakWeekday: 1,
      peakMonth: 0,
      peakDayDate: "2026-04-12",
      peakDayPrompts: 22,
      peakDayTokens: 2_500_000,
      peakDayHarnesses: 2,
      longestStreakDays: 10,
      longestBreakDays: 4,
      longestSessionMin: 95,
      longestSessionPrompts: 32,
      nightOwlPct: 60,
      weekendPct: 25,
      sundayEveningPct: 8,
    },
    behavior: {
      curseCount: 14,
      cursedPrompts: 10,
      politeCount: 18,
      apologyCount: 3,
      allCapsPrompts: 2,
      lowercasePromptsPct: 65,
      shortPromptsCount: 20,
      manifestoPromptsCount: 2,
      scopeCreepCount: 12,
      exclamationCount: 15,
      questionPrompts: 28,
      retryLoopCount: 6,
      wastedTokensEstimate: 600_000,
      abortedTurns: 4,
      sameRepoSwitches: 6,
      multiHarnessDays: 5,
      fastestCrashoutSec: 120,
      earlyPolitePct: 35,
      lateCursePct: 12,
      topCurseWords: [{ word: "fuck", count: 8 }],
      topCatchphrases: [
        { phrase: "actually", count: 14 },
        { phrase: "bro", count: 9 },
      ],
    },
    tools: {
      totalToolCalls: 250,
      maxToolCallsInOneTurn: 18,
      avgToolCallsPerPrompt: 2.5,
      toolErrorCount: 7,
      topTools: [
        { name: "bash", count: 120 },
        { name: "edit", count: 80 },
      ],
    },
    archetypeId: "three_am_goblin",
    agiVerdictId: "probation",
    badgeIds: ["asked_dad"],
    ...overrides,
  };
  return base;
}

describe("Shared Zod schema & consistency invariants", () => {
  it("accepts a valid RecapPayloadV1", () => {
    const payload = makeValidPayload();
    expect(recapPayloadV1Schema.safeParse(payload).success).toBe(true);
    expect(isPayloadPlausible(payload)).toBe(true);
  });

  it("rejects mismatched hourlyPrompts sum", () => {
    const payload = makeValidPayload();
    payload.rhythm.hourlyPrompts[0] += 5;
    expect(recapPayloadV1Schema.safeParse(payload).success).toBe(false);
  });

  it("rejects mismatched harnesses prompt sum", () => {
    const payload = makeValidPayload();
    payload.harnesses[0].prompts += 1;
    expect(recapPayloadV1Schema.safeParse(payload).success).toBe(false);
  });

  it("rejects shortPromptsCount + manifestoPromptsCount > prompts", () => {
    const payload = makeValidPayload();
    payload.behavior.shortPromptsCount = 90;
    payload.behavior.manifestoPromptsCount = 20;
    expect(recapPayloadV1Schema.safeParse(payload).success).toBe(false);
  });

  it("validates promo URLs strictly (https only, no IP or javascript:)", () => {
    expect(isValidPromoUrl("https://x.com/satyam")).toBe(true);
    expect(isValidPromoUrl("http://x.com/satyam")).toBe(false);
    expect(isValidPromoUrl("javascript:alert(1)")).toBe(false);
    expect(isValidPromoUrl("https://127.0.0.1/test")).toBe(false);
    expect(isValidPromoUrl("https://localhost/test")).toBe(false);
  });
});

describe("Pricing, scrubbers & safety filters", () => {
  it("normalizes model names and filters synthetic models", () => {
    expect(normalizeModelName("<synthetic>")).toBeNull();
    expect(normalizeModelName("anthropic/claude-sonnet-4-5-20250929")).toBe("claude-sonnet-4-5");
    expect(normalizeModelName("openai-codex/gpt-5-codex:high")).toBe("gpt-5-codex");
    expect(estimateCostUsd("claude-opus-4-6", { input: 1_000_000, output: 1_000_000 })).toBe(90);
  });

  it("allows mild profanity while blocking slurs, secrets, emails, and URLs", () => {
    expect(containsBlockedContent("bro wtf why did you touch auth again")).toBe(false);
    expect(containsBlockedContent("my key is sk-ant-1234567890abcdef123456")).toBe(true);
    expect(containsBlockedContent("email me at test@example.com")).toBe(true);
    expect(containsBlockedContent("check https://evil.com")).toBe(true);
  });

  it("scrubs paths, code blocks, emails, and secrets from quotes", () => {
    const scrubbed = scrubQuoteText(
      "bro fix /Users/satyam/secret/auth.ts and test@example.com ```const x = 1``` please",
    );
    expect(scrubbed).not.toContain("/Users/satyam");
    expect(scrubbed).not.toContain("test@example.com");
    expect(scrubbed).not.toContain("const x = 1");
  });
});

describe("Deterministic content engine (deck, archetypes, badges, review)", () => {
  it("builds a complete 9-card story deck and deterministic Performance Review", () => {
    const payload = makeValidPayload();
    payload.agiVerdictId = computeAgiVerdictId(payload);
    payload.archetypeId = computeArchetypeId(payload);
    payload.badgeIds = computeBadges(payload, 5).map((b) => b.id);

    expect(payload.archetypeId).toBe("three_am_goblin");
    expect(payload.badgeIds).toContain("asked_dad");

    const deck = buildRecapDeck(payload);
    expect(deck).toHaveLength(9);
    expect(deck[0].id).toBe("cold_open");
    expect(deck[7].id).toBe("perf_review");
    expect(deck[8].id).toBe("final_bento");

    const review = generatePerformanceReview(payload);
    expect(review.strengths).toHaveLength(2);
    expect(review.improvements).toHaveLength(2);
    expect(review.reviewer).toBe("claude-opus-4-6");

    const tweet = buildShareTweet(payload, "https://agentrecap.dev/r/abc1234567");
    expect(tweet).toContain("The 3 AM Goblin");
    expect(tweet).toContain("https://agentrecap.dev/r/abc1234567");
  });

  it("collapses to 4-card Ghost Mode when prompts === 0", () => {
    const empty = makeValidPayload({
      totals: {
        sessions: 14,
        prompts: 0,
        subagentTurns: 0,
        userWords: 0,
        assistantWords: 0,
        avgPromptWords: 0,
        longestPromptWords: 0,
        activeDays: 8,
        activeMonths: 3,
        distinctProjects: 0,
        totalTokens: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        reasoningTokens: 0,
        estimatedUsd: 0,
        tokensEstimatedPct: 0,
      },
      harnesses: [
        {
          id: "windsurf",
          sessions: 14,
          prompts: 0,
          tokens: 0,
          estimatedUsd: 0,
          firstSeenMonth: 0,
          lastSeenMonth: 2,
          metadataOnly: true,
        },
      ],
      rhythm: {
        hourlyPrompts: new Array(24).fill(0),
        weekdayPrompts: new Array(7).fill(0),
        monthlyPrompts: new Array(12).fill(0),
        monthlyTokens: new Array(12).fill(0),
        peakHour: 15,
        peakWeekday: 2,
        peakMonth: 1,
        peakDayPrompts: 0,
        peakDayTokens: 0,
        peakDayHarnesses: 0,
        longestStreakDays: 3,
        longestBreakDays: 2,
        longestSessionMin: 0,
        longestSessionPrompts: 0,
        nightOwlPct: 0,
        weekendPct: 0,
        sundayEveningPct: 0,
      },
      behavior: {
        curseCount: 0,
        cursedPrompts: 0,
        politeCount: 0,
        apologyCount: 0,
        allCapsPrompts: 0,
        lowercasePromptsPct: 0,
        shortPromptsCount: 0,
        manifestoPromptsCount: 0,
        scopeCreepCount: 0,
        exclamationCount: 0,
        questionPrompts: 0,
        retryLoopCount: 0,
        wastedTokensEstimate: 0,
        abortedTurns: 0,
        sameRepoSwitches: 0,
        multiHarnessDays: 0,
        earlyPolitePct: 0,
        lateCursePct: 0,
        topCurseWords: [],
        topCatchphrases: [],
      },
    });
    empty.archetypeId = computeArchetypeId(empty);
    expect(empty.archetypeId).toBe("ghost_in_machine");
    const deck = buildRecapDeck(empty);
    expect(deck).toHaveLength(4);
    expect(deck[0].id).toBe("ghost_open");
  });
});
