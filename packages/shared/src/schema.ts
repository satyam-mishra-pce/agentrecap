import { z } from "zod";
import {
  AGI_VERDICT_IDS,
  HARNESS_IDS,
  PROMO_PLATFORMS,
  QUOTE_CATEGORIES,
  type RecapPayloadV1,
} from "./types.js";

const IP_LITERAL_REGEX =
  /^(?:\d{1,3}\.){3}\d{1,3}$|^\[?[0-9a-fA-F:]+\]?$/;

export function isValidPromoUrl(raw: string): boolean {
  if (!raw || raw.length > 200) return false;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return false;
    if (!parsed.hostname || !parsed.hostname.includes(".")) return false;
    if (parsed.hostname === "localhost" || IP_LITERAL_REGEX.test(parsed.hostname)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export const promoLinkSchema = z.object({
  platform: z.enum(PROMO_PLATFORMS),
  url: z
    .string()
    .trim()
    .max(200)
    .refine(isValidPromoUrl, { message: "Promo links must be valid https:// URLs" }),
});

export const harnessIdSchema = z.enum(HARNESS_IDS);

const nonNegInt = z.number().int().min(0);
const pctInt = z.number().int().min(0).max(100);

export const recapPayloadV1Schema = z
  .object({
    schemaVersion: z.literal(1),
    year: z.number().int().min(2024).max(2030),
    generatedAt: z.string().min(10).max(64),
    timezoneOffsetMin: z.number().int().min(-840).max(840),

    totals: z.object({
      sessions: nonNegInt.max(500_000),
      prompts: nonNegInt.max(500_000),
      subagentTurns: nonNegInt.max(5_000_000),
      userWords: nonNegInt.max(500_000_000),
      assistantWords: nonNegInt.max(5_000_000_000),
      avgPromptWords: nonNegInt.max(50_000),
      longestPromptWords: nonNegInt.max(500_000),
      activeDays: nonNegInt.max(366),
      activeMonths: nonNegInt.max(12),
      distinctProjects: nonNegInt.max(50_000),
      totalTokens: nonNegInt.max(50_000_000_000),
      inputTokens: nonNegInt.max(50_000_000_000),
      outputTokens: nonNegInt.max(50_000_000_000),
      cacheReadTokens: nonNegInt.max(50_000_000_000),
      cacheWriteTokens: nonNegInt.max(50_000_000_000),
      reasoningTokens: nonNegInt.max(50_000_000_000),
      estimatedUsd: z.number().finite().min(0).max(1_000_000),
      tokensEstimatedPct: pctInt,
    }),

    harnesses: z
      .array(
        z.object({
          id: harnessIdSchema,
          sessions: nonNegInt.max(500_000),
          prompts: nonNegInt.max(500_000),
          tokens: nonNegInt.max(50_000_000_000),
          estimatedUsd: z.number().finite().min(0).max(1_000_000),
          firstSeenMonth: z.number().int().min(0).max(11),
          lastSeenMonth: z.number().int().min(0).max(11),
          metadataOnly: z.boolean().optional(),
        }),
      )
      .max(20),

    orchestratorsDetected: z.array(z.string().min(1).max(32)).max(10),

    topModels: z
      .array(
        z.object({
          model: z.string().min(1).max(100),
          turns: nonNegInt.max(5_000_000),
          tokens: nonNegInt.max(50_000_000_000),
          estimatedUsd: z.number().finite().min(0).max(1_000_000),
        }),
      )
      .max(8),

    rhythm: z.object({
      hourlyPrompts: z.array(nonNegInt.max(500_000)).length(24),
      weekdayPrompts: z.array(nonNegInt.max(500_000)).length(7),
      monthlyPrompts: z.array(nonNegInt.max(500_000)).length(12),
      monthlyTokens: z.array(nonNegInt.max(50_000_000_000)).length(12),
      peakHour: z.number().int().min(0).max(23),
      peakWeekday: z.number().int().min(0).max(6),
      peakMonth: z.number().int().min(0).max(11),
      peakDayDate: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional(),
      peakDayPrompts: nonNegInt.max(500_000),
      peakDayTokens: nonNegInt.max(50_000_000_000),
      peakDayHarnesses: nonNegInt.max(20),
      longestStreakDays: nonNegInt.max(366),
      longestBreakDays: nonNegInt.max(365),
      longestSessionMin: nonNegInt.max(100_000),
      longestSessionPrompts: nonNegInt.max(500_000),
      nightOwlPct: pctInt,
      weekendPct: pctInt,
      sundayEveningPct: pctInt,
    }),

    behavior: z.object({
      curseCount: nonNegInt.max(5_000_000),
      cursedPrompts: nonNegInt.max(500_000),
      politeCount: nonNegInt.max(5_000_000),
      apologyCount: nonNegInt.max(5_000_000),
      allCapsPrompts: nonNegInt.max(500_000),
      lowercasePromptsPct: pctInt,
      shortPromptsCount: nonNegInt.max(500_000),
      manifestoPromptsCount: nonNegInt.max(500_000),
      scopeCreepCount: nonNegInt.max(5_000_000),
      exclamationCount: nonNegInt.max(5_000_000),
      questionPrompts: nonNegInt.max(500_000),
      retryLoopCount: nonNegInt.max(500_000),
      wastedTokensEstimate: nonNegInt.max(50_000_000_000),
      abortedTurns: nonNegInt.max(500_000),
      sameRepoSwitches: nonNegInt.max(500_000),
      multiHarnessDays: nonNegInt.max(366),
      fastestCrashoutSec: nonNegInt.max(86_400 * 30).optional(),
      earlyPolitePct: pctInt,
      lateCursePct: pctInt,
      worstSpiral: z
        .object({
          month: z.number().int().min(0).max(11),
          hour: z.number().int().min(0).max(23),
          prompts: z.number().int().min(3).max(500_000),
          wastedTokens: nonNegInt.max(50_000_000_000),
          estimatedUsd: z.number().finite().min(0).max(1_000_000),
          harness: harnessIdSchema,
        })
        .optional(),
      topCurseWords: z
        .array(z.object({ word: z.string().min(1).max(32), count: z.number().int().min(1) }))
        .max(5),
      topCatchphrases: z
        .array(z.object({ phrase: z.string().min(1).max(40), count: z.number().int().min(1) }))
        .max(5),
      harnessesMigrated: z
        .object({
          from: harnessIdSchema,
          to: harnessIdSchema,
          switchMonth: z.number().int().min(0).max(11),
        })
        .optional(),
    }),

    tools: z.object({
      totalToolCalls: nonNegInt.max(50_000_000),
      maxToolCallsInOneTurn: nonNegInt.max(100_000),
      avgToolCallsPerPrompt: z.number().finite().min(0).max(10_000),
      toolErrorCount: nonNegInt.max(50_000_000),
      topTools: z
        .array(z.object({ name: z.string().min(1).max(40), count: z.number().int().min(1) }))
        .max(12),
    }),

    git: z
      .object({
        reposScanned: nonNegInt.max(1000),
        commits: nonNegInt.max(500_000),
        lateNightCommits: nonNegInt.max(500_000),
        fixOrRevertCommits: nonNegInt.max(500_000),
        coAuthoredAiCommits: nonNegInt.max(500_000),
      })
      .optional(),

    highlightQuote: z
      .object({
        text: z.string().trim().min(1).max(180),
        harness: harnessIdSchema,
        hour: z.number().int().min(0).max(23),
        month: z.number().int().min(0).max(11),
        category: z.enum(QUOTE_CATEGORIES),
      })
      .optional(),

    archetypeId: z.string().min(1).max(48),
    agiVerdictId: z.enum(AGI_VERDICT_IDS),
    badgeIds: z.array(z.string().min(1).max(48)).max(10),
  })
  .superRefine((data, ctx) => {
    const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0);

    const harnessPromptsSum = sum(data.harnesses.map((h) => h.prompts));
    if (harnessPromptsSum !== data.totals.prompts) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["harnesses"],
        message: `sum(harnesses[].prompts) (${harnessPromptsSum}) must equal totals.prompts (${data.totals.prompts})`,
      });
    }

    const hourlySum = sum(data.rhythm.hourlyPrompts);
    if (hourlySum !== data.totals.prompts) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rhythm", "hourlyPrompts"],
        message: `sum(hourlyPrompts) (${hourlySum}) must equal totals.prompts (${data.totals.prompts})`,
      });
    }

    const weekdaySum = sum(data.rhythm.weekdayPrompts);
    if (weekdaySum !== data.totals.prompts) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rhythm", "weekdayPrompts"],
        message: `sum(weekdayPrompts) (${weekdaySum}) must equal totals.prompts (${data.totals.prompts})`,
      });
    }

    const monthlySum = sum(data.rhythm.monthlyPrompts);
    if (monthlySum !== data.totals.prompts) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rhythm", "monthlyPrompts"],
        message: `sum(monthlyPrompts) (${monthlySum}) must equal totals.prompts (${data.totals.prompts})`,
      });
    }

    if (data.behavior.curseCount > data.totals.prompts * 10) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["behavior", "curseCount"],
        message: "curseCount exceeds plausible bound (prompts * 10)",
      });
    }

    if (data.behavior.cursedPrompts > data.totals.prompts) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["behavior", "cursedPrompts"],
        message: "cursedPrompts cannot exceed totals.prompts",
      });
    }

    if (data.behavior.shortPromptsCount + data.behavior.manifestoPromptsCount > data.totals.prompts) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["behavior", "shortPromptsCount"],
        message: "shortPromptsCount + manifestoPromptsCount cannot exceed totals.prompts",
      });
    }

    if (data.behavior.multiHarnessDays > data.totals.activeDays) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["behavior", "multiHarnessDays"],
        message: "multiHarnessDays cannot exceed totals.activeDays",
      });
    }

    if (data.behavior.sameRepoSwitches > data.totals.prompts) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["behavior", "sameRepoSwitches"],
        message: "sameRepoSwitches cannot exceed totals.prompts",
      });
    }

    if (
      data.behavior.worstSpiral &&
      data.behavior.worstSpiral.wastedTokens > data.totals.totalTokens
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["behavior", "worstSpiral", "wastedTokens"],
        message: "worstSpiral.wastedTokens cannot exceed totals.totalTokens",
      });
    }
  });

export const createRecapRequestSchema = z
  .object({
    payload: recapPayloadV1Schema,
    visibility: z.enum(["unlisted", "public"]).default("unlisted"),
    displayName: z.string().trim().min(1).max(40).nullable().optional(),
    promoLinks: z.array(promoLinkSchema).max(5).optional().default([]),
    cliVersion: z.string().trim().min(1).max(32).optional().default("1.0.0"),
  })
  .superRefine((data, ctx) => {
    if (data.visibility === "public" && (!data.displayName || data.displayName.trim().length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["displayName"],
        message: "Display name is required when publishing to the Public Gallery",
      });
    }
  });

export const patchRecapRequestSchema = z
  .object({
    visibility: z.enum(["unlisted", "public"]).optional(),
    displayName: z.string().trim().max(40).nullable().optional(),
    promoLinks: z.array(promoLinkSchema).max(5).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.visibility === "public" &&
      data.displayName !== undefined &&
      (!data.displayName || data.displayName.trim().length === 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["displayName"],
        message: "Display name is required for public recaps",
      });
    }
  });

export const reportRecapRequestSchema = z.object({
  reason: z.string().trim().max(240).optional(),
});

export const waitlistRequestSchema = z.object({
  email: z.string().trim().email().max(160),
  sourceSlug: z.string().trim().max(64).optional(),
});

export const adminModerateRequestSchema = z.object({
  slug: z.string().trim().min(4).max(64),
  moderationStatus: z.enum(["approved", "pending", "hidden", "flagged"]).optional(),
  isFeatured: z.boolean().optional(),
  isPlausible: z.boolean().optional(),
});

/**
 * Extreme-but-possible outliers are still stored as valid recaps,
 * but marked is_plausible = false so public leaderboards stay clean.
 */
export function isPayloadPlausible(payload: RecapPayloadV1): boolean {
  if (payload.totals.totalTokens > 30_000_000_000) return false;
  if (payload.totals.prompts > 100_000) return false;
  if (payload.totals.estimatedUsd > 100_000) return false;
  if (payload.behavior.curseCount > 20_000) return false;
  return true;
}
