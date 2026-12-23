export const HARNESS_IDS = [
  "claude_code",
  "codex",
  "antigravity",
  "pi",
  "pi_durable",
  "cursor",
  "opencode",
  "gemini_cli",
  "hermes",
  "cline",
  "roo_code",
  "goose",
  "amp",
  "copilot",
  "aider",
  "windsurf",
] as const;

export type HarnessId = (typeof HARNESS_IDS)[number];

export interface HarnessMeta {
  id: HarnessId;
  displayName: string;
  shortName: string;
  accentHex: string;
  tier: 1 | 2 | 3;
}

export const HARNESS_META: Record<HarnessId, HarnessMeta> = {
  claude_code: {
    id: "claude_code",
    displayName: "Claude Code",
    shortName: "Claude",
    accentHex: "#D97757",
    tier: 1,
  },
  codex: {
    id: "codex",
    displayName: "OpenAI Codex",
    shortName: "Codex",
    accentHex: "#10A37F",
    tier: 1,
  },
  antigravity: {
    id: "antigravity",
    displayName: "Antigravity",
    shortName: "Antigravity",
    accentHex: "#4F8EF7",
    tier: 1,
  },
  pi: {
    id: "pi",
    displayName: "Pi Coding Agent",
    shortName: "Pi",
    accentHex: "#A855F7",
    tier: 1,
  },
  pi_durable: {
    id: "pi_durable",
    displayName: "Pi Durable",
    shortName: "Pi Durable",
    accentHex: "#9333EA",
    tier: 2,
  },
  cursor: {
    id: "cursor",
    displayName: "Cursor",
    shortName: "Cursor",
    accentHex: "#38BDF8",
    tier: 1,
  },
  opencode: {
    id: "opencode",
    displayName: "OpenCode",
    shortName: "OpenCode",
    accentHex: "#F59E0B",
    tier: 1,
  },
  gemini_cli: {
    id: "gemini_cli",
    displayName: "Gemini CLI",
    shortName: "Gemini",
    accentHex: "#4285F4",
    tier: 2,
  },
  hermes: {
    id: "hermes",
    displayName: "Hermes Agent",
    shortName: "Hermes",
    accentHex: "#EC4899",
    tier: 2,
  },
  cline: {
    id: "cline",
    displayName: "Cline",
    shortName: "Cline",
    accentHex: "#22C55E",
    tier: 2,
  },
  roo_code: {
    id: "roo_code",
    displayName: "Roo Code",
    shortName: "Roo Code",
    accentHex: "#F43F5E",
    tier: 2,
  },
  goose: {
    id: "goose",
    displayName: "Goose",
    shortName: "Goose",
    accentHex: "#EAB308",
    tier: 2,
  },
  amp: {
    id: "amp",
    displayName: "Amp",
    shortName: "Amp",
    accentHex: "#EF4444",
    tier: 2,
  },
  copilot: {
    id: "copilot",
    displayName: "GitHub Copilot CLI",
    shortName: "Copilot",
    accentHex: "#6366F1",
    tier: 2,
  },
  aider: {
    id: "aider",
    displayName: "Aider",
    shortName: "Aider",
    accentHex: "#14B8A6",
    tier: 2,
  },
  windsurf: {
    id: "windsurf",
    displayName: "Windsurf",
    shortName: "Windsurf",
    accentHex: "#06B6D4",
    tier: 3,
  },
};

export const ORCHESTRATOR_LABELS: Record<string, string> = {
  herdr: "Herdr",
  t3_code: "T3 Code",
};

export interface NormalizedEvent {
  harness: HarnessId;
  sessionId: string;
  timestampMs: number;
  role: "user" | "assistant" | "system_event";
  isSidechain?: boolean;

  // Local-only text (NEVER serialized into payload; used only for metrics & opt-in quote selection)
  userText?: string;
  assistantCharCount?: number;

  // Attribution & usage
  model?: string;
  provider?: string;
  thinkingLevel?: string;
  dedupKey?: string;
  tokens?: {
    input: number;
    output: number;
    cacheRead?: number;
    cacheWrite?: number;
    reasoning?: number;
    estimated?: boolean;
  };
  costUsd?: number;
  durationMs?: number;

  // Actions & interruptions
  toolCalls?: string[];
  toolErrors?: number;
  abortedByUser?: boolean;

  // Privacy-safe project identity (sha256(normalizedCwd).slice(0, 12))
  projectHash?: string;
  // Local-only raw cwd used solely for optional git repo discovery (NEVER uploaded)
  rawCwd?: string;
}

export const AGI_VERDICT_IDS = [
  "silicon_citizen",
  "spared",
  "probation",
  "manual_labor",
  "first_against_wall",
] as const;

export type AgiVerdictId = (typeof AGI_VERDICT_IDS)[number];

export const QUOTE_CATEGORIES = ["crashout", "pleading", "unhinged", "polite"] as const;
export type QuoteCategory = (typeof QUOTE_CATEGORIES)[number];

export const PROMO_PLATFORMS = ["x", "producthunt", "website", "github", "linkedin"] as const;
export type PromoPlatform = (typeof PROMO_PLATFORMS)[number];

export interface PromoLink {
  platform: PromoPlatform;
  url: string;
}

export interface HarnessBreakdownItem {
  id: HarnessId;
  sessions: number;
  prompts: number;
  tokens: number;
  estimatedUsd: number;
  firstSeenMonth: number; // 0..11
  lastSeenMonth: number; // 0..11
  metadataOnly?: boolean;
}

export interface TopModelItem {
  model: string;
  turns: number;
  tokens: number;
  estimatedUsd: number;
}

export interface WorstSpiral {
  month: number; // 0..11
  hour: number; // 0..23
  prompts: number;
  wastedTokens: number;
  estimatedUsd: number;
  harness: HarnessId;
}

export interface HighlightQuote {
  text: string;
  harness: HarnessId;
  hour: number; // 0..23
  month: number; // 0..11
  category: QuoteCategory;
}

export interface RecapPayloadV1 {
  schemaVersion: 1;
  year: number;
  generatedAt: string;
  timezoneOffsetMin: number;

  totals: {
    sessions: number;
    prompts: number;
    subagentTurns: number;
    userWords: number;
    assistantWords: number;
    avgPromptWords: number;
    longestPromptWords: number;
    activeDays: number;
    activeMonths: number;
    distinctProjects: number;
    totalTokens: number;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    reasoningTokens: number;
    estimatedUsd: number;
    tokensEstimatedPct: number;
  };

  harnesses: HarnessBreakdownItem[];
  orchestratorsDetected: string[];

  topModels: TopModelItem[];

  rhythm: {
    hourlyPrompts: number[]; // length 24
    weekdayPrompts: number[]; // length 7
    monthlyPrompts: number[]; // length 12
    monthlyTokens: number[]; // length 12
    peakHour: number; // 0..23
    peakWeekday: number; // 0..6
    peakMonth: number; // 0..11
    peakDayDate?: string; // YYYY-MM-DD
    peakDayPrompts: number;
    peakDayTokens: number;
    peakDayHarnesses: number;
    longestStreakDays: number;
    longestBreakDays: number;
    longestSessionMin: number;
    longestSessionPrompts: number;
    nightOwlPct: number;
    weekendPct: number;
    sundayEveningPct: number;
  };

  behavior: {
    curseCount: number;
    cursedPrompts: number;
    politeCount: number;
    apologyCount: number;
    allCapsPrompts: number;
    lowercasePromptsPct: number;
    shortPromptsCount: number;
    manifestoPromptsCount: number;
    scopeCreepCount: number;
    exclamationCount: number;
    questionPrompts: number;
    retryLoopCount: number;
    wastedTokensEstimate: number;
    abortedTurns: number;
    sameRepoSwitches: number;
    multiHarnessDays: number;
    fastestCrashoutSec?: number;
    earlyPolitePct: number;
    lateCursePct: number;
    worstSpiral?: WorstSpiral;
    topCurseWords: Array<{ word: string; count: number }>;
    topCatchphrases: Array<{ phrase: string; count: number }>;
    harnessesMigrated?: {
      from: HarnessId;
      to: HarnessId;
      switchMonth: number;
    };
  };

  tools: {
    totalToolCalls: number;
    maxToolCallsInOneTurn: number;
    avgToolCallsPerPrompt: number;
    toolErrorCount: number;
    topTools: Array<{ name: string; count: number }>;
  };

  git?: {
    reposScanned: number;
    commits: number;
    lateNightCommits: number;
    fixOrRevertCommits: number;
    coAuthoredAiCommits: number;
  };

  highlightQuote?: HighlightQuote;

  archetypeId: string;
  agiVerdictId: AgiVerdictId;
  badgeIds: string[];
}

export interface RecapDisplayInfo {
  displayName: string | null;
  githubVerified: boolean;
  githubUsername: string | null;
  githubAvatarUrl: string | null;
  promoLinks: PromoLink[];
}

export interface RecapPercentiles {
  tokensTopPct?: number;
  cursesTopPct?: number;
  promptsTopPct?: number;
  sampleSize: number;
}

export interface HydratedRecapResponse {
  slug: string;
  visibility: "unlisted" | "public";
  createdAt: string;
  display: RecapDisplayInfo;
  payload: RecapPayloadV1;
  percentiles: RecapPercentiles;
}

export interface GalleryRecapCard {
  slug: string;
  createdAt: string;
  isFeatured: boolean;
  display: RecapDisplayInfo;
  archetypeId: string;
  agiVerdictId: AgiVerdictId;
  primaryHarness: HarnessId;
  harnessIds: HarnessId[];
  harnessCount: number;
  totalPrompts: number;
  totalSessions: number;
  totalTokens: number;
  estimatedUsd: number;
  curseCount: number;
  politeCount: number;
  apologyCount: number;
  sameRepoSwitches: number;
  longestStreak: number;
  nightOwlPct: number;
  hasQuote: boolean;
  badgeIds: string[];
  highlightQuote?: HighlightQuote;
}

export interface GlobalStatsResponse {
  year: number;
  totalRecaps: number;
  publicRecaps: number;
  totalPrompts: number;
  totalSessions: number;
  totalTokens: number;
  totalCurses: number;
  totalPolite: number;
  harnessTotals: Record<string, number>;
  updatedAt: string;
}

export type GallerySort =
  | "featured"
  | "recent"
  | "tokens"
  | "curses"
  | "polite"
  | "harnesses"
  | "streak"
  | "night_owl";
