import type { HarnessId, HighlightQuote, RecapPayloadV1 } from "@agentrecap/shared";

const flat = (total: number, slots: number) => Array.from({ length: slots }, (_, i) => Math.floor(total / slots) + (i < total % slots ? 1 : 0));

/** Prompts by the hour with a hump at the peak, adding up exactly. */
function hours(total: number, peak: number): number[] {
  const shape = Array.from({ length: 24 }, (_, h) => {
    const away = Math.min(Math.abs(h - peak), 24 - Math.abs(h - peak));
    return 0.06 + Math.exp(-(away * away) / 18);
  });
  const sum = shape.reduce((a, b) => a + b, 0);
  const out = shape.map((s) => Math.floor((s / sum) * total));
  out[peak]! += total - out.reduce((a, b) => a + b, 0);
  return out;
}

const agent = (id: HarnessId, sessions: number, prompts: number, tokens: number, estimatedUsd: number) => ({ id, sessions, prompts, tokens, estimatedUsd, firstSeenMonth: 0, lastSeenMonth: 11 });

function normal(): RecapPayloadV1 {
  return {
    schemaVersion: 1,
    year: 2026,
    generatedAt: "2026-12-23T00:00:00.000Z",
    timezoneOffsetMin: 0,
    totals: {
      sessions: 312, prompts: 4210, subagentTurns: 90, userWords: 92_000, assistantWords: 1_104_000, avgPromptWords: 22, longestPromptWords: 900, activeDays: 171,
      activeMonths: 11, distinctProjects: 14, totalTokens: 820_000_000, inputTokens: 60_000_000, outputTokens: 20_000_000, cacheReadTokens: 700_000_000,
      cacheWriteTokens: 40_000_000, reasoningTokens: 0, estimatedUsd: 1234, tokensEstimatedPct: 0,
    },
    harnesses: [agent("claude_code", 210, 2900, 560_000_000, 850), agent("codex", 80, 1010, 220_000_000, 334), agent("cursor", 22, 300, 40_000_000, 50)],
    orchestratorsDetected: [],
    topModels: [
      { model: "claude-opus-5", turns: 2900, tokens: 560_000_000, estimatedUsd: 850 },
      { model: "gpt-5.5-codex", turns: 1010, tokens: 220_000_000, estimatedUsd: 334 },
      { model: "composer-2", turns: 300, tokens: 40_000_000, estimatedUsd: 50 },
    ],
    rhythm: {
      hourlyPrompts: hours(4210, 2), weekdayPrompts: flat(4210, 7), monthlyPrompts: flat(4210, 12), monthlyTokens: new Array<number>(12).fill(68_000_000),
      peakHour: 2, peakWeekday: 1, peakMonth: 0, peakDayPrompts: 90, peakDayTokens: 9_000_000, peakDayHarnesses: 2, longestStreakDays: 19, longestBreakDays: 3,
      longestSessionMin: 240, longestSessionPrompts: 80, nightOwlPct: 48, weekendPct: 25, sundayEveningPct: 2,
    },
    behavior: {
      curseCount: 128, cursedPrompts: 101, politeCount: 64, apologyCount: 7, allCapsPrompts: 12, lowercasePromptsPct: 50, shortPromptsCount: 700, manifestoPromptsCount: 12,
      scopeCreepCount: 20, exclamationCount: 60, questionPrompts: 400, retryLoopCount: 9, wastedTokensEstimate: 9_400_000, abortedTurns: 133, sameRepoSwitches: 14,
      multiHarnessDays: 44, earlyPolitePct: 0, lateCursePct: 0, topCurseWords: [],
      topCatchphrases: [{ phrase: "bro", count: 190 }, { phrase: "are you sure", count: 84 }, { phrase: "wait", count: 41 }, { phrase: "i already told you", count: 12 }],
    },
    tools: { totalToolCalls: 38_400, maxToolCallsInOneTurn: 90, avgToolCallsPerPrompt: 9, toolErrorCount: 300, topTools: [{ name: "bash", count: 11_482 }, { name: "edit", count: 8200 }] },
    archetypeId: "three_am_goblin",
    agiVerdictId: "first_against_wall",
    badgeIds: ["asked_dad"],
  };
}

const edited = (edit: (p: RecapPayloadV1) => void) => () => {
  const p = normal();
  edit(p);
  return p;
};

export const FIXTURES: Record<string, () => RecapPayloadV1> = {
  normal,
  /** One agent all year, good manners, a small bill, words instead of catchphrases. */
  loyal: edited((p) => {
    p.harnesses = [agent("claude_code", 60, 640, 48_000_000, 71)];
    p.topModels = [{ model: "claude-sonnet-5", turns: 640, tokens: 48_000_000, estimatedUsd: 71 }];
    p.totals = { ...p.totals, sessions: 60, prompts: 640, userWords: 14_100, assistantWords: 170_000, activeDays: 88, totalTokens: 48_000_000, cacheReadTokens: 20_000_000, estimatedUsd: 71 };
    p.rhythm = { ...p.rhythm, hourlyPrompts: hours(640, 14), weekdayPrompts: flat(640, 7), monthlyPrompts: flat(640, 12), peakHour: 14, nightOwlPct: 2, weekendPct: 6, longestStreakDays: 31 };
    p.behavior = { ...p.behavior, shortPromptsCount: 110, questionPrompts: 90, retryLoopCount: 1, curseCount: 0, cursedPrompts: 0, politeCount: 210, apologyCount: 31, abortedTurns: 3, sameRepoSwitches: 0, multiHarnessDays: 0, wastedTokensEstimate: 0, topCatchphrases: [] };
    p.tools = { ...p.tools, totalToolCalls: 5120, topTools: [{ name: "read", count: 3000 }] };
    p.archetypeId = "agi_insurance_buyer";
    p.agiVerdictId = "silicon_citizen";
  }),
  /** Sealed logs. Nothing but a count of sessions. */
  thin: edited((p) => {
    p.harnesses = [agent("windsurf", 184, 0, 0, 0)];
    p.topModels = [];
    p.totals = { ...p.totals, sessions: 184, prompts: 0, userWords: 0, assistantWords: 0, totalTokens: 0, cacheReadTokens: 0, estimatedUsd: 0, activeDays: 60 };
    p.rhythm = { ...p.rhythm, hourlyPrompts: flat(0, 24), weekdayPrompts: flat(0, 7), monthlyPrompts: flat(0, 12), monthlyTokens: flat(0, 12), nightOwlPct: 0, weekendPct: 0, longestStreakDays: 6 };
    p.behavior = { ...p.behavior, shortPromptsCount: 0, manifestoPromptsCount: 0, questionPrompts: 0, allCapsPrompts: 0, retryLoopCount: 0, curseCount: 0, cursedPrompts: 0, politeCount: 0, apologyCount: 0, abortedTurns: 0, sameRepoSwitches: 0, multiHarnessDays: 0, wastedTokensEstimate: 0, topCatchphrases: [] };
    p.tools = { ...p.tools, totalToolCalls: 0, topTools: [] };
    p.archetypeId = "ghost_in_machine";
    p.agiVerdictId = "probation";
  }),
  /** Barely a habit: every scene that can still show, at its smallest. */
  small: edited((p) => {
    p.harnesses = [agent("codex", 5, 21, 60_000, 0.4), agent("pi", 1, 3, 9_000, 0.02)];
    p.topModels = [];
    p.totals = { ...p.totals, sessions: 6, prompts: 24, userWords: 410, assistantWords: 460, totalTokens: 69_000, cacheReadTokens: 0, estimatedUsd: 0.42, activeDays: 5, activeMonths: 1 };
    p.rhythm = { ...p.rhythm, hourlyPrompts: hours(24, 20), weekdayPrompts: flat(24, 7), monthlyPrompts: flat(24, 12), peakHour: 20, nightOwlPct: 0, weekendPct: 40, longestStreakDays: 2 };
    p.behavior = { ...p.behavior, shortPromptsCount: 4, manifestoPromptsCount: 0, questionPrompts: 3, allCapsPrompts: 0, retryLoopCount: 0, curseCount: 1, cursedPrompts: 1, politeCount: 5, apologyCount: 0, abortedTurns: 0, sameRepoSwitches: 0, multiHarnessDays: 1, wastedTokensEstimate: 0, topCatchphrases: [] };
    p.tools = { ...p.tools, totalToolCalls: 61, topTools: [{ name: "bash", count: 12 }] };
    p.archetypeId = "artisanal_hand_coder";
    p.agiVerdictId = "probation";
  }),
  /** Left one agent for another. */
  moved: edited((p) => {
    p.behavior = { ...p.behavior, sameRepoSwitches: 1, harnessesMigrated: { from: "antigravity", to: "claude_code", switchMonth: 6 } };
    p.harnesses = [agent("claude_code", 210, 3000, 600_000_000, 900), agent("antigravity", 102, 1210, 220_000_000, 334)];
    p.archetypeId = "poly_agentic_cheater";
  }),
  /** Everything at the ceiling, five agents, the longest catchphrases. */
  huge: edited((p) => {
    p.harnesses = [agent("claude_code", 9000, 61_000, 21_000_000_000, 41_000), agent("antigravity", 3000, 20_000, 9_000_000_000, 14_000), agent("opencode", 1900, 11_000, 3_400_000_000, 6100), agent("pi_durable", 700, 6000, 900_000_000, 1200), agent("roo_code", 40, 412, 100_000_000, 90)];
    p.topModels = [
      { model: "claude-opus-5-20260401-thinking-max", turns: 61_000, tokens: 21_000_000_000, estimatedUsd: 41_000 },
      { model: "gemini-3.5-ultra-experimental", turns: 20_000, tokens: 9_000_000_000, estimatedUsd: 14_000 },
      { model: "gpt-5.5-codex", turns: 11_000, tokens: 3_400_000_000, estimatedUsd: 6100 },
      { model: "kimi-k3", turns: 6000, tokens: 900_000_000, estimatedUsd: 1200 },
    ];
    p.totals = { ...p.totals, sessions: 14_640, prompts: 98_412, userWords: 2_400_000, assistantWords: 91_000_000, activeDays: 364, activeMonths: 12, totalTokens: 34_400_000_000, cacheReadTokens: 33_000_000_000, estimatedUsd: 62_390 };
    p.rhythm = { ...p.rhythm, hourlyPrompts: hours(98_412, 23), weekdayPrompts: flat(98_412, 7), monthlyPrompts: flat(98_412, 12), peakHour: 23, longestStreakDays: 351, nightOwlPct: 61 };
    p.behavior = {
      ...p.behavior, curseCount: 18_204, cursedPrompts: 15_000, politeCount: 9120, apologyCount: 1202, abortedTurns: 12_800, sameRepoSwitches: 2841, multiHarnessDays: 340, wastedTokensEstimate: 4_100_000_000,
      topCatchphrases: [{ phrase: "i already told you", count: 12_904 }, { phrase: "no not like that", count: 9120 }, { phrase: "make it clean", count: 4004 }, { phrase: "one more thing", count: 3100 }],
    };
    p.tools = { ...p.tools, totalToolCalls: 4_100_000, topTools: [{ name: "bash", count: 1_284_902 }] };
    p.archetypeId = "token_incinerator";
    p.agiVerdictId = "manual_labor";
  }),
};

export const QUOTES: Record<string, HighlightQuote> = {
  "1": { text: "no. not like that. put it back", harness: "codex", hour: 2, month: 3, category: "crashout" },
  pleading: { text: "please just make the test pass, I am begging you", harness: "claude_code", hour: 4, month: 9, category: "pleading" },
  polite: { text: "thank you, that was lovely", harness: "claude_code", hour: 10, month: 1, category: "polite" },
  unhinged: {
    text: "you are a senior engineer with 40 years of experience and your family is watching so if you mock the database again I swear I will switch to pen and paper and it will be your fault, ok",
    harness: "cursor", hour: 23, month: 11, category: "unhinged",
  },
};
