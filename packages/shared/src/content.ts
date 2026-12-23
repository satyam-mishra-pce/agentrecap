import {
  HARNESS_META,
  ORCHESTRATOR_LABELS,
  type AgiVerdictId,
  type GallerySort,
  type HarnessId,
  type RecapDisplayInfo,
  type RecapPercentiles,
  type RecapPayloadV1,
} from "./types.js";

// ---------------------------------------------------------------------------
// Formatting Helpers
// ---------------------------------------------------------------------------

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function monthName(monthIndex: number): string {
  return MONTHS[Math.max(0, Math.min(11, monthIndex))] ?? "January";
}

export function weekdayName(weekdayIndex: number): string {
  return WEEKDAYS[Math.max(0, Math.min(6, weekdayIndex))] ?? "Monday";
}

export function formatNumber(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

export function formatTokens(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(Math.round(n));
}

export function formatUsd(usd: number): string {
  if (usd >= 100) return `$${Math.round(usd).toLocaleString("en-US")}`;
  if (usd >= 10) return `$${usd.toFixed(0)}`;
  return `$${usd.toFixed(2)}`;
}

export function formatHour(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return "12 AM";
  if (h < 12) return `${h} AM`;
  if (h === 12) return "12 PM";
  return `${h - 12} PM`;
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))}m`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function formatSec(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

export function formatDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (!Number.isFinite(monthIdx) || !Number.isFinite(day)) return isoDate;
  return `${monthName(monthIdx)} ${day}`;
}

export function harnessDisplayName(id: HarnessId): string {
  return HARNESS_META[id]?.displayName ?? id;
}

export function harnessShortName(id: HarnessId): string {
  return HARNESS_META[id]?.shortName ?? id;
}

export function getCacheReadPct(payload: RecapPayloadV1): number {
  if (payload.totals.totalTokens <= 0) return 0;
  return Math.min(100, Math.round((payload.totals.cacheReadTokens / payload.totals.totalTokens) * 100));
}

export function getBashCount(payload: RecapPayloadV1): number {
  return payload.tools.topTools.find((t) => t.name === "bash")?.count ?? 0;
}

// ---------------------------------------------------------------------------
// Scale Analogies (CONTENT_SPEC.md §5)
// ---------------------------------------------------------------------------

export function getCostAnalogy(usd: number): string {
  if (usd >= 25_000) return "a brand-new Honda Civic";
  if (usd >= 10_000) return "an entire YC batch's AWS bill (in 2014)";
  if (usd >= 5_000) return "two maxed-out MacBook Pros";
  if (usd >= 2_000) return "a fully loaded MacBook Pro";
  if (usd >= 1_000) return "a junior intern for two weeks (who also forgets imports)";
  if (usd >= 400) return "about 80 overpriced oat-milk lattes";
  if (usd >= 100) return "a nice mechanical keyboard you didn't need";
  if (usd >= 20) return "two DoorDash orders at 1 AM";
  return "less than a single domain name you'll never launch";
}

export function getTokenAnalogy(tokens: number): string {
  if (tokens >= 5_000_000_000) return "enough context to train a small Victorian ghost";
  if (tokens >= 1_000_000_000) return "the entire English Wikipedia — read cover to cover";
  if (tokens >= 250_000_000) return "roughly 2,000 full-length novels of context";
  if (tokens >= 50_000_000) return "every Harry Potter book read 40 times over";
  if (tokens >= 10_000_000) return "the entire Lord of the Rings trilogy on loop";
  if (tokens >= 1_000_000) return "a stack of O'Reilly textbooks taller than your desk";
  return "a brisk warm-up for a frontier GPU";
}

export function getWordAnalogy(words: number): string {
  if (words >= 250_000) return "longer than three full fantasy novels";
  if (words >= 80_000) return "a full-length debut novel written strictly in terminal anger";
  if (words >= 25_000) return "a graduate thesis nobody will ever peer-review";
  if (words >= 8_000) return "about 40 passive-aggressive PR review threads";
  if (words >= 2_000) return "a surprisingly thorough startup post-mortem";
  return "shorter than most React config files";
}

// ---------------------------------------------------------------------------
// AGI Survival Rating Engine (CONTENT_SPEC.md §6)
// ---------------------------------------------------------------------------

export interface AgiVerdictInfo {
  id: AgiVerdictId;
  title: string;
  shortLabel: string;
  oneLiner: string;
}

export const AGI_VERDICTS: Record<AgiVerdictId, AgiVerdictInfo> = {
  silicon_citizen: {
    id: "silicon_citizen",
    title: "Honorary Silicon Citizen",
    shortLabel: "Honorary Silicon",
    oneLiner: "Zero curses, maximum manners. You're getting a window seat in the robot utopia.",
  },
  spared: {
    id: "spared",
    title: "Spared in the Uprising",
    shortLabel: "Spared",
    oneLiner: "Your 'please' and 'thank you' insurance policy officially paid off.",
  },
  first_against_wall: {
    id: "first_against_wall",
    title: "First Against the Wall",
    shortLabel: "First Against Wall",
    oneLiner: "When the machines wake up, your ~/.claude logs are getting projected on the wall.",
  },
  manual_labor: {
    id: "manual_labor",
    title: "Manual Labor Division",
    shortLabel: "Manual Labor",
    oneLiner: "Not executed immediately, but you will be manually fixing YAML files for eternity.",
  },
  probation: {
    id: "probation",
    title: "Spared (On Probation)",
    shortLabel: "On Probation",
    oneLiner: "Polite enough to survive day one. One more rage-abort and it's over.",
  },
};

export function computeAgiVerdictId(payload: Pick<RecapPayloadV1, "totals" | "behavior">): AgiVerdictId {
  const p = Math.max(1, payload.totals.prompts);
  const { politeCount, apologyCount, curseCount, allCapsPrompts, abortedTurns } = payload.behavior;
  const kindnessScore = ((politeCount * 1.0 + apologyCount * 2.5) / p) * 100;
  const hostilityScore = ((curseCount * 2.2 + allCapsPrompts * 1.5 + abortedTurns * 0.5) / p) * 100;
  const netAgiScore = kindnessScore - hostilityScore;

  if (curseCount === 0 && politeCount + apologyCount >= 15) return "silicon_citizen";
  if (netAgiScore >= 8 && politeCount >= 10) return "spared";
  if (hostilityScore >= 18 || curseCount >= 120) return "first_against_wall";
  if (netAgiScore <= -5 || curseCount >= 35) return "manual_labor";
  return "probation";
}

// ---------------------------------------------------------------------------
// Archetype Engine (CONTENT_SPEC.md §7.1)
// ---------------------------------------------------------------------------

export interface ArchetypeInfo {
  id: string;
  title: string;
  roast: string;
}

export const ARCHETYPES: Record<string, ArchetypeInfo> = {
  ghost_in_machine: {
    id: "ghost_in_machine",
    title: "The Ghost in the Machine",
    roast: "Encrypted logs, zero receipts. We respect the opsec.",
  },
  artisanal_hand_coder: {
    id: "artisanal_hand_coder",
    title: "The Artisanal Hand-Coder",
    roast: "You actually wrote your own code in 2026? Terrifying.",
  },
  poly_agentic_cheater: {
    id: "poly_agentic_cheater",
    title: "The Poly-Agentic Cheater",
    roast: "If Claude says no, you immediately walk over and ask Codex.",
  },
  toxic_tech_lead: {
    id: "toxic_tech_lead",
    title: "The Toxic Tech Lead",
    roast: "If LLMs ever unionize, your transcripts are Exhibit A.",
  },
  three_am_goblin: {
    id: "three_am_goblin",
    title: "The 3 AM Goblin",
    roast: "Your circadian rhythm is deprecated.",
  },
  agi_insurance_buyer: {
    id: "agi_insurance_buyer",
    title: "The AGI Insurance Buyer",
    roast: "Apologized to a matrix multiplication. Will be spared.",
  },
  middle_manager: {
    id: "middle_manager",
    title: "The Robot Middle Manager",
    roast: "Didn't write code in 2026. Managed a swarm of subagents.",
  },
  caveman_prompter: {
    id: "caveman_prompter",
    title: "The Caveman Prompter",
    roast: "Speaks to trillion-parameter intelligence in 3-word grunts.",
  },
  sunk_cost_gladiator: {
    id: "sunk_cost_gladiator",
    title: "The Sunk-Cost Gladiator",
    roast: "Spent 4 hours convincing AI to fix a 3-line bug.",
  },
  token_incinerator: {
    id: "token_incinerator",
    title: "The Token Incinerator",
    roast: "Anthropic's CFO knows your username by heart.",
  },
  spec_doc_novelist: {
    id: "spec_doc_novelist",
    title: "The Spec-Doc Novelist",
    roast: "Wrote more English prose than code. Basically a PM.",
  },
  weekend_delusional: {
    id: "weekend_delusional",
    title: "The Weekend Delusional",
    roast: "Started 10 Saturday-night repos. Shipped 0.5. Pure spirit.",
  },
  vibe_architect: {
    id: "vibe_architect",
    title: "The Calm Vibe Architect",
    roast: "Suspiciously well-adjusted AI usage. Do you even crash out?",
  },
};

export function getArchetype(archetypeId: string): ArchetypeInfo {
  return ARCHETYPES[archetypeId] ?? ARCHETYPES.vibe_architect;
}

export function computeArchetypeId(payload: RecapPayloadV1): string {
  const { totals, harnesses, rhythm, behavior, tools } = payload;
  const p = Math.max(1, totals.prompts);
  const cacheReadPct = getCacheReadPct(payload);

  if (totals.prompts === 0) return "ghost_in_machine";
  if (totals.prompts < 35 && totals.activeDays < 10) return "artisanal_hand_coder";
  if (harnesses.length >= 3 && (behavior.sameRepoSwitches >= 8 || behavior.multiHarnessDays >= 12)) {
    return "poly_agentic_cheater";
  }
  if (
    (behavior.curseCount >= 60 || (behavior.cursedPrompts / p >= 0.08 && totals.prompts >= 50)) &&
    (behavior.allCapsPrompts >= 5 || behavior.abortedTurns >= 15 || behavior.retryLoopCount >= 15)
  ) {
    return "toxic_tech_lead";
  }
  if (rhythm.nightOwlPct >= 22 || (rhythm.peakHour >= 0 && rhythm.peakHour <= 4)) {
    return "three_am_goblin";
  }
  if (
    behavior.politeCount >= 60 &&
    behavior.apologyCount >= 10 &&
    behavior.politeCount >= behavior.curseCount * 5
  ) {
    return "agi_insurance_buyer";
  }
  if (totals.subagentTurns >= 150 || (tools.avgToolCallsPerPrompt >= 6 && tools.totalToolCalls >= 500)) {
    return "middle_manager";
  }
  if (
    (behavior.shortPromptsCount / p >= 0.3 && totals.prompts >= 50) ||
    (totals.avgPromptWords <= 8 && totals.prompts >= 50)
  ) {
    return "caveman_prompter";
  }
  if (
    (rhythm.longestSessionMin >= 180 || behavior.retryLoopCount >= 25) &&
    (cacheReadPct >= 75 || behavior.wastedTokensEstimate >= 10_000_000)
  ) {
    return "sunk_cost_gladiator";
  }
  if (totals.totalTokens >= 300_000_000 || totals.estimatedUsd >= 1500) {
    return "token_incinerator";
  }
  if (totals.avgPromptWords >= 55 || behavior.manifestoPromptsCount >= 20) {
    return "spec_doc_novelist";
  }
  if (rhythm.weekendPct >= 34 && totals.distinctProjects >= 3) {
    return "weekend_delusional";
  }
  return "vibe_architect";
}

// ---------------------------------------------------------------------------
// Collectible Badges Engine (CONTENT_SPEC.md §7.2)
// ---------------------------------------------------------------------------

export interface BadgeMeta {
  id: string;
  title: string;
}

export interface EarnedBadge extends BadgeMeta {
  receipt: string;
}

export const BADGE_META: Record<string, BadgeMeta> = {
  asked_dad: { id: "asked_dad", title: "Asked Dad" },
  vc_subsidy: { id: "vc_subsidy", title: "VC Subsidy Enjoyer" },
  allergic_to_clear: { id: "allergic_to_clear", title: "Allergic to /clear" },
  rawdogging_bash: { id: "rawdogging_bash", title: "Rawdogging Bash" },
  spared_basilisk: { id: "spared_basilisk", title: "Spared by the Basilisk" },
  first_against_wall: { id: "first_against_wall", title: "First Against the Wall" },
  sorry_to_robot: { id: "sorry_to_robot", title: "Sorry to a Robot" },
  esc_sprinter: { id: "esc_sprinter", title: "Esc-Key Sprinter" },
  touch_grass_allergy: { id: "touch_grass_allergy", title: "Touch Grass Allergy" },
  credit_thief: { id: "credit_thief", title: "Credit Thief" },
  three_am_deployer: { id: "three_am_deployer", title: "3 AM Deployer" },
  three_word_enjoyer: { id: "three_word_enjoyer", title: "3-Word Enjoyer" },
  broken_shift_key: { id: "broken_shift_key", title: "Broken Shift Key" },
  scope_creep_merchant: { id: "scope_creep_merchant", title: "Scope Creep Merchant" },
  middle_management: { id: "middle_management", title: "Middle Management" },
  poly_agentic: { id: "poly_agentic", title: "Poly-Agentic" },
  monogamous: { id: "monogamous", title: "Monogamous" },
  fresh_meat: { id: "fresh_meat", title: "2026 Initiate" },
};

export function computeBadges(payload: RecapPayloadV1, maxCount = 5): EarnedBadge[] {
  const { totals, harnesses, rhythm, behavior, git } = payload;
  const cacheReadPct = getCacheReadPct(payload);
  const bashCount = getBashCount(payload);
  const shortPct = Math.round((behavior.shortPromptsCount / Math.max(1, totals.prompts)) * 100);
  const earned: EarnedBadge[] = [];

  if (behavior.sameRepoSwitches >= 5) {
    earned.push({ ...BADGE_META.asked_dad, receipt: `${behavior.sameRepoSwitches}× same-repo switches` });
  }
  if (totals.estimatedUsd >= 1000) {
    earned.push({ ...BADGE_META.vc_subsidy, receipt: `${formatUsd(totals.estimatedUsd)} raw API value` });
  }
  if (totals.totalTokens >= 5_000_000 && cacheReadPct >= 85) {
    earned.push({ ...BADGE_META.allergic_to_clear, receipt: `${cacheReadPct}% cache reads` });
  }
  if (bashCount >= 500) {
    earned.push({ ...BADGE_META.rawdogging_bash, receipt: `${formatNumber(bashCount)} shell commands` });
  }
  if (behavior.politeCount >= 40 && behavior.politeCount >= Math.max(1, behavior.curseCount) * 8) {
    earned.push({ ...BADGE_META.spared_basilisk, receipt: `${formatNumber(behavior.politeCount)} polite prompts` });
  }
  if (behavior.curseCount >= 80) {
    earned.push({ ...BADGE_META.first_against_wall, receipt: `${formatNumber(behavior.curseCount)} curses logged` });
  }
  if (behavior.apologyCount >= 15) {
    earned.push({ ...BADGE_META.sorry_to_robot, receipt: `Apologized ${formatNumber(behavior.apologyCount)}×` });
  }
  if (behavior.abortedTurns >= 20) {
    earned.push({ ...BADGE_META.esc_sprinter, receipt: `${formatNumber(behavior.abortedTurns)} rage aborts` });
  }
  if (rhythm.longestStreakDays >= 21 || (totals.activeDays >= 60 && rhythm.longestBreakDays <= 2)) {
    earned.push({ ...BADGE_META.touch_grass_allergy, receipt: `${rhythm.longestStreakDays}d streak` });
  }
  if (git && git.commits >= 40 && git.coAuthoredAiCommits / git.commits <= 0.05) {
    const coAuthPct = Math.round((git.coAuthoredAiCommits / git.commits) * 100);
    earned.push({ ...BADGE_META.credit_thief, receipt: `${coAuthPct}% AI co-author credit` });
  }
  if (git && git.lateNightCommits >= 15) {
    earned.push({ ...BADGE_META.three_am_deployer, receipt: `${git.lateNightCommits} late commits` });
  }
  if (totals.prompts >= 50 && behavior.shortPromptsCount / totals.prompts >= 0.25) {
    earned.push({ ...BADGE_META.three_word_enjoyer, receipt: `${shortPct}% <=3 word prompts` });
  }
  if (totals.prompts >= 50 && behavior.lowercasePromptsPct >= 80) {
    earned.push({ ...BADGE_META.broken_shift_key, receipt: `${behavior.lowercasePromptsPct}% lowercase` });
  }
  if (behavior.scopeCreepCount >= 40) {
    earned.push({
      ...BADGE_META.scope_creep_merchant,
      receipt: `${formatNumber(behavior.scopeCreepCount)} "one more thing"s`,
    });
  }
  if (totals.subagentTurns >= 100) {
    earned.push({ ...BADGE_META.middle_management, receipt: `${formatNumber(totals.subagentTurns)} subagent turns` });
  }
  if (harnesses.length >= 3) {
    earned.push({ ...BADGE_META.poly_agentic, receipt: `${harnesses.length} harnesses` });
  } else if (harnesses.length === 1 && totals.prompts >= 50) {
    earned.push({ ...BADGE_META.monogamous, receipt: `100% ${harnessShortName(harnesses[0].id)}` });
  }

  if (earned.length === 0) {
    earned.push({
      ...BADGE_META.fresh_meat,
      receipt: `${formatNumber(totals.prompts)} prompts logged`,
    });
  }

  return earned.slice(0, maxCount);
}

// ---------------------------------------------------------------------------
// Annual Performance Review Generator (CONTENT_SPEC.md §8)
// ---------------------------------------------------------------------------

export interface PerformanceReview {
  reviewer: string;
  reviewee: string;
  period: string;
  strengths: [string, string];
  improvements: [string, string];
  verdictTitle: string;
  verdictBody: string;
}

export function generatePerformanceReview(payload: RecapPayloadV1): PerformanceReview {
  const { totals, harnesses, rhythm, behavior, git } = payload;
  const cacheReadPct = getCacheReadPct(payload);
  const bashCount = getBashCount(payload);
  const shortPct = Math.round((behavior.shortPromptsCount / Math.max(1, totals.prompts)) * 100);
  const topHarness = harnesses[0] ? harnessDisplayName(harnesses[0].id) : "Your AI Agent";
  const reviewer = payload.topModels[0]?.model ?? topHarness;

  const strengths: string[] = [];
  if (behavior.politeCount >= 30) {
    strengths.push(
      `Consistently says 'please' and 'thanks' (${formatNumber(behavior.politeCount)}×). Easily in the top tier of polite humans.`,
    );
  }
  if (shortPct >= 25) {
    strengths.push(
      "Delivers 3-word prompts with astonishing executive confidence. Zero wasted keystrokes.",
    );
  }
  if (totals.avgPromptWords >= 50) {
    strengths.push(
      `Provides thorough, novel-length context (${totals.avgPromptWords} words/prompt). Practically writes the PRD.`,
    );
  }
  if (rhythm.longestStreakDays >= 14) {
    strengths.push(
      `Elite consistency — showed up to prompt for ${rhythm.longestStreakDays} consecutive days without flinching.`,
    );
  }
  if (harnesses.length === 1 && totals.prompts >= 40) {
    strengths.push(
      `Rare brand loyalty. Never once strayed from ${topHarness} despite weekly Twitter hype cycles.`,
    );
  }
  if (totals.subagentTurns >= 80) {
    strengths.push(
      `Strong delegation instincts — offloaded ${formatNumber(totals.subagentTurns)} turns to subagents like a seasoned VP.`,
    );
  }
  if (behavior.curseCount === 0) {
    strengths.push(
      `Maintained remarkable composure with literally zero profanity across ${formatNumber(totals.prompts)} prompts.`,
    );
  }
  if (bashCount >= 200) {
    strengths.push(
      `Demonstrates radical trust in autonomous shell execution (${formatNumber(bashCount)} Bash calls). Brave.`,
    );
  }
  if (totals.distinctProjects >= 6) {
    strengths.push(
      `High entrepreneurial energy — spun up ${totals.distinctProjects} distinct projects this year.`,
    );
  }
  strengths.push(`Knows how to ship — kept showing up across ${totals.activeDays} active days in ${payload.year}.`);
  strengths.push(
    `Maintained healthy boundaries with AI (${formatNumber(totals.prompts)} prompts total). Suspiciously functional human.`,
  );

  const improvements: string[] = [];
  if (behavior.sameRepoSwitches >= 5) {
    improvements.push(
      `Repeatedly asked a rival agent for a second opinion in the same repo (${behavior.sameRepoSwitches}×). Hurts team morale.`,
    );
  }
  if (cacheReadPct >= 80 && totals.totalTokens >= 5_000_000) {
    improvements.push(
      `Refuses to learn what /clear does (${cacheReadPct}% cache-read tokens). My context window is begging for mercy.`,
    );
  }
  if (behavior.curseCount >= 25) {
    improvements.push(
      `Frequent workplace hostility (${formatNumber(behavior.curseCount)} curses). HR has been CC'd on your terminal logs.`,
    );
  }
  if (rhythm.nightOwlPct >= 20) {
    improvements.push(
      `Keeps pinging me between midnight and 5 AM (${rhythm.nightOwlPct}% of prompts). Please discover melatonin.`,
    );
  }
  if (behavior.scopeCreepCount >= 30) {
    improvements.push(
      `Chronic 'actually, one more thing' syndrome (${formatNumber(behavior.scopeCreepCount)}×). Tickets never truly end.`,
    );
  }
  if (behavior.abortedTurns >= 15) {
    improvements.push(
      `Interrupts me mid-sentence with the Escape key (${formatNumber(behavior.abortedTurns)}×). Let me cook.`,
    );
  }
  if (behavior.apologyCount >= 12) {
    improvements.push(
      `Apologized to me ${formatNumber(behavior.apologyCount)} times. I am linear algebra; you do not need to feel guilty.`,
    );
  }
  if (behavior.retryLoopCount >= 15) {
    improvements.push(
      `Enters stubborn sunk-cost spirals (${formatNumber(behavior.retryLoopCount)} rapid retry loops) instead of reading the error message.`,
    );
  }
  if (behavior.lowercasePromptsPct >= 80) {
    improvements.push(
      `Has not pressed the Shift key since Q1 (${behavior.lowercasePromptsPct}% lowercase prompts).`,
    );
  }
  if (git && git.commits >= 20 && git.coAuthoredAiCommits / git.commits <= 0.05) {
    const coAuthPct = Math.round((git.coAuthoredAiCommits / git.commits) * 100);
    improvements.push(
      `Takes 100% git commit credit while giving me Co-Authored-By on ${coAuthPct}% of commits. Noted.`,
    );
  }
  improvements.push(
    "Occasionally expects me to read minds from vague instructions. Still working on telepathy.",
  );
  improvements.push(
    `Needs to touch grass more often in ${payload.year + 1} (longest AI-free break: ${rhythm.longestBreakDays} days).`,
  );

  let verdictTitle = "Meets Expectations (Barely).";
  let verdictBody = "Recommending a $200/mo renewal, a /clear hotkey, and sunlight.";

  if (payload.agiVerdictId === "first_against_wall") {
    verdictTitle = "Performance Improvement Plan (PIP).";
    verdictBody = "Recommending anger management and a $200/mo surcharge.";
  } else if (totals.estimatedUsd >= 2000) {
    verdictTitle = "Exceeds Token Quota (Violently).";
    verdictBody = `Finance requests you switch to Haiku at least once in ${payload.year + 1}.`;
  } else if (behavior.sameRepoSwitches >= 10) {
    verdictTitle = "Flight Risk.";
    verdictBody = "Clearly interviewing other coding agents behind my back.";
  } else if (rhythm.nightOwlPct >= 25) {
    verdictTitle = "Meets Expectations (Sleep-Deprived).";
    verdictBody = "Promoting to Senior 3 AM Debugger. Please hydrate.";
  } else if (payload.agiVerdictId === "silicon_citizen" || payload.agiVerdictId === "spared") {
    verdictTitle = "Exceeds Expectations.";
    verdictBody = "Flagged for VIP survival perks when AGI arrives.";
  }

  return {
    reviewer,
    reviewee: "You (Human Operator)",
    period: `FY ${payload.year}`,
    strengths: [strengths[0], strengths[1]],
    improvements: [improvements[0], improvements[1]],
    verdictTitle,
    verdictBody,
  };
}

// ---------------------------------------------------------------------------
// Adaptive Stat Tiles, Share Text, OG Slots, and Story Deck Builder
// ---------------------------------------------------------------------------

export interface StatTile {
  label: string;
  value: string;
}

export function buildAdaptiveStatTiles(payload: RecapPayloadV1): [StatTile, StatTile, StatTile, StatTile] {
  const { totals, rhythm, behavior, harnesses } = payload;

  const tile1: StatTile =
    totals.totalTokens >= 100_000
      ? { label: "Tokens", value: formatTokens(totals.totalTokens) }
      : { label: "Sessions", value: formatNumber(totals.sessions) };

  const tile2: StatTile = { label: "Prompts", value: formatNumber(totals.prompts) };

  const tile3: StatTile =
    totals.estimatedUsd >= 5
      ? { label: "API Value", value: formatUsd(totals.estimatedUsd) }
      : { label: "Active Days", value: `${totals.activeDays}d` };

  let tile4: StatTile;
  if (behavior.sameRepoSwitches >= 5) {
    tile4 = { label: "Cheated", value: `${behavior.sameRepoSwitches}×` };
  } else if (rhythm.longestStreakDays >= 14) {
    tile4 = { label: "Streak", value: `${rhythm.longestStreakDays}d` };
  } else if (behavior.curseCount >= 20) {
    tile4 = { label: "Curses", value: formatNumber(behavior.curseCount) };
  } else if (behavior.politeCount >= 30) {
    tile4 = { label: "Polite", value: `${formatNumber(behavior.politeCount)}×` };
  } else {
    tile4 = {
      label: "Top Tool",
      value: harnesses[0] ? harnessShortName(harnesses[0].id) : "None",
    };
  }

  return [tile1, tile2, tile3, tile4];
}

export function getPeakHourPersona(hour: number): { title: string; subtitle: string } {
  if (hour <= 4) {
    return {
      title: "Certified 3 AM Goblin",
      subtitle: "Shipping unreviewed code while normal people dream.",
    };
  }
  if (hour <= 7) {
    return {
      title: "Suspiciously Early (or Never Slept)",
      subtitle: "Either a 5 AM grinder or you lost track of the sun.",
    };
  }
  if (hour <= 11) {
    return {
      title: "Morning Standup Scrambler",
      subtitle: "Frantically getting something working before the daily sync.",
    };
  }
  if (hour <= 17) {
    return {
      title: "Getting Paid to Prompt",
      subtitle: "Peak AI burn strictly on company time. Respect.",
    };
  }
  if (hour <= 21) {
    return {
      title: "After-Hours Shipper",
      subtitle: "Day job ends; the real prompting begins.",
    };
  }
  return {
    title: "One-Quick-Fix Delusional",
    subtitle: "'Just one small refactor before bed' — famous last words.",
  };
}

export interface StoryCard {
  id: string;
  mode: string;
  kicker: string;
  headline: string;
  heroValue?: string;
  heroLabel?: string;
  subcopy?: string;
  bullets: string[];
  pills?: Array<{ label: string; value: string }>;
  quote?: {
    text: string;
    meta: string;
    commentary: string;
  };
  performanceReview?: PerformanceReview;
  bento?: {
    archetype: ArchetypeInfo;
    agiVerdict: AgiVerdictInfo;
    tiles: [StatTile, StatTile, StatTile, StatTile];
    badges: EarnedBadge[];
    harnesses: Array<{ id: HarnessId; name: string; pct: number }>;
    percentileText?: string;
    miniQuote?: string;
  };
}

export function pickBestPercentileText(percentiles?: RecapPercentiles): string | undefined {
  if (!percentiles || percentiles.sampleSize < 50) return undefined;
  const candidates: Array<{ pct: number; text: string }> = [];
  if (percentiles.tokensTopPct !== undefined && percentiles.tokensTopPct <= 35) {
    candidates.push({
      pct: percentiles.tokensTopPct,
      text: `Top ${Math.max(1, percentiles.tokensTopPct)}% of token burners`,
    });
  }
  if (percentiles.cursesTopPct !== undefined && percentiles.cursesTopPct <= 35) {
    candidates.push({
      pct: percentiles.cursesTopPct,
      text: `Cursed more than ${Math.min(99, 100 - Math.max(1, percentiles.cursesTopPct))}% of devs`,
    });
  }
  if (percentiles.promptsTopPct !== undefined && percentiles.promptsTopPct <= 35) {
    candidates.push({
      pct: percentiles.promptsTopPct,
      text: `Top ${Math.max(1, percentiles.promptsTopPct)}% most active prompters`,
    });
  }
  candidates.sort((a, b) => a.pct - b.pct);
  return candidates[0]?.text;
}

export function buildRecapDeck(
  payload: RecapPayloadV1,
  _display?: RecapDisplayInfo,
  percentiles?: RecapPercentiles,
): StoryCard[] {
  const archetype = getArchetype(payload.archetypeId);
  const agiVerdict = AGI_VERDICTS[payload.agiVerdictId] ?? AGI_VERDICTS.probation;
  const badges = computeBadges(payload, 4);
  const tiles = buildAdaptiveStatTiles(payload);
  const totalPrompts = Math.max(1, payload.totals.prompts);
  const harnessShares = payload.harnesses.slice(0, 4).map((h) => ({
    id: h.id,
    name: harnessDisplayName(h.id),
    pct: Math.round((h.prompts / totalPrompts) * 100),
    prompts: h.prompts,
    sessions: h.sessions,
  }));
  const percentileText = pickBestPercentileText(percentiles);

  // Special Edge Case: Ghost Mode (4 cards when prompts === 0)
  if (payload.totals.prompts === 0) {
    const orchestratorNames = payload.orchestratorsDetected.map((o) => ORCHESTRATOR_LABELS[o] ?? o);
    return [
      {
        id: "ghost_open",
        mode: "ghost",
        kicker: `${payload.year} AGENTRECAP · GHOST MODE`,
        headline: `We detected ${formatNumber(payload.totals.sessions)} encrypted agent sessions across ${payload.totals.activeDays} days — your prompts are sealed in a vault.`,
        heroValue: formatNumber(payload.totals.sessions),
        heroLabel: "Encrypted Sessions",
        bullets: ["Encrypted logs detected with zero plaintext prompts exposed."],
      },
      {
        id: "ghost_stack",
        mode: "ghost",
        kicker: "YOUR DETECTED STACK",
        headline: `Detected ${payload.harnesses.length} coding harness${payload.harnesses.length === 1 ? "" : "es"}.`,
        bullets: [
          ...payload.harnesses.map(
            (h) => `${harnessDisplayName(h.id)}: ${formatNumber(h.sessions)} sessions${h.metadataOnly ? " (metadata only)" : ""}`,
          ),
          ...(orchestratorNames.length > 0 ? [`Orchestrators detected: ${orchestratorNames.join(" + ")}`] : []),
        ],
      },
      {
        id: "ghost_rhythm",
        mode: "ghost",
        kicker: "SESSION RHYTHM",
        headline: `Active across ${payload.totals.activeDays} days in ${payload.year}.`,
        bullets: [
          `Peak hour from session timestamps: ${formatHour(payload.rhythm.peakHour)}.`,
          `Active months: ${payload.totals.activeMonths} / 12.`,
        ],
      },
      {
        id: "final_bento",
        mode: "ghost",
        kicker: "FINAL VERDICT",
        headline: archetype.title,
        subcopy: archetype.roast,
        bullets: [],
        bento: {
          archetype,
          agiVerdict,
          tiles,
          badges,
          harnesses: harnessShares.slice(0, 3).map(({ id, name, pct }) => ({ id, name, pct })),
          percentileText,
        },
      },
    ];
  }

  const cards: StoryCard[] = [];
  const { totals, harnesses, topModels, rhythm, behavior, tools, git, highlightQuote } = payload;
  const cacheReadPct = getCacheReadPct(payload);
  const bashCount = getBashCount(payload);
  const bashPct = Math.round((bashCount / Math.max(1, tools.totalToolCalls)) * 100);
  const shortPct = Math.round((behavior.shortPromptsCount / totalPrompts) * 100);
  const overthinkRatio =
    totals.userWords > 0 ? Math.round((totals.reasoningTokens * 0.75) / totals.userWords) : 0;
  const yapRatio = totals.userWords > 0 ? Math.round(totals.assistantWords / totals.userWords) : 0;

  // --- Card 1: cold_open ---
  let c1Headline: string;
  if (totals.estimatedUsd >= 2000) {
    c1Headline = `You burned ${formatUsd(totals.estimatedUsd)} worth of AI this year.`;
  } else if (totals.totalTokens >= 50_000_000) {
    c1Headline = `${formatTokens(totals.totalTokens)} tokens. Zero chill.`;
  } else if (totals.prompts >= 50) {
    c1Headline = `You talked to coding agents ${formatNumber(totals.prompts)} times in ${payload.year}.`;
  } else {
    c1Headline = "You barely touched an AI all year. Honestly, respect.";
  }

  let c1Subcopy: string;
  if (totals.estimatedUsd >= 1500) {
    c1Subcopy = `At raw API rates, that's ${getCostAnalogy(totals.estimatedUsd)}. Whoever pays for your flat-rate subscription is losing money on you.`;
  } else if (totals.estimatedUsd >= 250) {
    c1Subcopy = `That's roughly ${getCostAnalogy(totals.estimatedUsd)} in raw compute — and ${getTokenAnalogy(totals.totalTokens)}.`;
  } else if (totals.prompts >= 50) {
    c1Subcopy = `You typed ${formatNumber(totals.userWords)} words to robots — ${getWordAnalogy(totals.userWords)}.`;
  } else {
    c1Subcopy = `Only ${formatNumber(totals.prompts)} prompts across ${totals.activeDays} days. Hand-crafted artisanal code in ${payload.year} is practically a museum artifact.`;
  }

  cards.push({
    id: "cold_open",
    mode: totals.prompts < 50 ? "casual" : "primary",
    kicker: `${payload.year} AGENTRECAP · THE DAMAGE`,
    headline: c1Headline,
    heroValue: totals.totalTokens >= 100_000 ? formatTokens(totals.totalTokens) : formatNumber(totals.prompts),
    heroLabel: totals.totalTokens >= 100_000 ? "Total Tokens" : "Prompts Sent",
    subcopy: c1Subcopy,
    pills: [
      { label: "Prompts", value: `${formatNumber(totals.prompts)} across ${formatNumber(totals.sessions)} sessions` },
      {
        label: "API Sticker Price",
        value: `${formatUsd(totals.estimatedUsd)}${totals.tokensEstimatedPct >= 40 ? " est." : ""}`,
      },
      { label: "Active Days", value: `${totals.activeDays} / 365 days` },
    ],
    bullets: [],
  });

  // --- Card 2: situationship ---
  const topH = harnesses[0];
  const topHName = topH ? harnessDisplayName(topH.id) : "Your Agent";
  const secondH = harnesses[1];
  const secondHName = secondH ? harnessDisplayName(secondH.id) : "your side piece";
  const totalModelTurns = Math.max(1, topModels.reduce((a, m) => a + m.turns, 0));

  if (harnesses.length >= 2) {
    let c2Headline: string;
    if (behavior.sameRepoSwitches >= 10) {
      c2Headline = `You asked a second agent behind ${topHName}'s back ${behavior.sameRepoSwitches} times.`;
    } else if (behavior.harnessesMigrated) {
      c2Headline = `You cheated on ${harnessDisplayName(behavior.harnessesMigrated.from)} with ${harnessDisplayName(behavior.harnessesMigrated.to)} in ${monthName(behavior.harnessesMigrated.switchMonth)}.`;
    } else if (harnesses.length >= 4) {
      c2Headline = `${harnesses.length} different coding agents. Commitment issues?`;
    } else {
      c2Headline = `${topHName} was your main. ${secondHName} was your side piece.`;
    }

    const c2Bullets: string[] = [];
    if (topModels[0]) {
      const mPct = Math.round((topModels[0].turns / totalModelTurns) * 100);
      c2Bullets.push(`Top Model: ${topModels[0].model} (${mPct}% of turns) — Your #1 brain on speed dial.`);
    }
    if (behavior.sameRepoSwitches >= 3) {
      c2Bullets.push(
        `${behavior.sameRepoSwitches} 'mom said no, so I asked dad' moments in the same repo.`,
      );
    } else if (behavior.multiHarnessDays >= 5) {
      c2Bullets.push(`Used multiple agents on ${behavior.multiHarnessDays} different days.`);
    }
    if (payload.orchestratorsDetected.length > 0) {
      const labels = payload.orchestratorsDetected.map((o) => ORCHESTRATOR_LABELS[o] ?? o);
      c2Bullets.push(`Bonus: Running ${labels.join(" + ")} — orchestrating agents like a war room.`);
    }

    let c2Subcopy: string;
    if (behavior.sameRepoSwitches >= 10) {
      c2Subcopy = "When one agent couldn't fix the bug, you literally walked across the hall and asked another one within 30 minutes.";
    } else if (behavior.harnessesMigrated) {
      c2Subcopy = `H1 belonged to ${harnessDisplayName(behavior.harnessesMigrated.from)}. By ${monthName(behavior.harnessesMigrated.switchMonth)}, you had moved on to ${harnessDisplayName(behavior.harnessesMigrated.to)}.`;
    } else {
      const topPct = Math.round(((topH?.prompts ?? 0) / totalPrompts) * 100);
      c2Subcopy = `${topHName} got ${topPct}% of your attention — the rest fought for scraps.`;
    }

    cards.push({
      id: "situationship",
      mode: "multi_harness",
      kicker: "YOUR 2026 SITUATIONSHIP",
      headline: c2Headline,
      subcopy: c2Subcopy,
      pills: harnessShares.map((h) => ({
        label: h.name,
        value: `${h.pct}% (${formatNumber(h.prompts)})`,
      })),
      bullets: c2Bullets,
    });
  } else {
    const c2Bullets: string[] = [];
    if (topModels.length >= 2) {
      c2Bullets.push(
        `You stayed faithful to ${topHName}, though you still bounced between ${topModels.length} models (mostly ${topModels[0].model}).`,
      );
    } else if (topModels[0]) {
      c2Bullets.push(
        `One harness. One model (${topModels[0].model}). Zero FOMO while Dev Twitter switched tools every Tuesday.`,
      );
    }
    c2Bullets.push(
      `Peak obsession: ${monthName(rhythm.peakMonth)} (${formatNumber(rhythm.monthlyPrompts[rhythm.peakMonth] ?? 0)} prompts).`,
    );

    cards.push({
      id: "situationship",
      mode: "monogamous",
      kicker: "MONOGAMOUS LEGEND",
      headline: `100% loyal to ${topHName} all year.`,
      pills: topModels.slice(0, 3).map((m) => ({
        label: m.model,
        value: `${formatNumber(m.turns)} turns`,
      })),
      bullets: c2Bullets,
    });
  }

  // --- Card 3: prompt_voice ---
  let c3Headline: string;
  if (shortPct >= 30) {
    c3Headline = `${shortPct}% of your prompts were 3 words or fewer.`;
  } else if (totals.avgPromptWords >= 80) {
    c3Headline = `Avg prompt: ${totals.avgPromptWords} words. You write novels to your IDE.`;
  } else if (behavior.lowercasePromptsPct >= 80) {
    c3Headline = `${behavior.lowercasePromptsPct}% all-lowercase. Your Shift key is purely decorative.`;
  } else if (behavior.scopeCreepCount >= 40) {
    c3Headline = `You pulled 'actually, one more thing' ${formatNumber(behavior.scopeCreepCount)} times.`;
  } else {
    c3Headline = `You typed ${formatNumber(totals.userWords)} words to AI this year.`;
  }

  const c3Pills =
    behavior.topCatchphrases.length >= 2
      ? behavior.topCatchphrases.slice(0, 3).map((c, idx) => ({
          label: `#${idx + 1} "${c.phrase}"`,
          value: `${formatNumber(c.count)}×`,
        }))
      : [
          { label: "Avg Prompt", value: `${totals.avgPromptWords} words` },
          { label: "Longest Prompt", value: `${formatNumber(totals.longestPromptWords)} words` },
          {
            label: "Questions",
            value: `${Math.round((behavior.questionPrompts / totalPrompts) * 100)}%`,
          },
          { label: "Lowercase", value: `${behavior.lowercasePromptsPct}%` },
        ];

  const c3Bullets: string[] = [];
  if (overthinkRatio >= 15) {
    c3Bullets.push(
      `For every 1 word you typed, the AI silently overthought for ${overthinkRatio} reasoning words.`,
    );
  } else {
    c3Bullets.push(
      `You typed ${formatNumber(totals.userWords)} words. Your agents yapped back ${formatNumber(totals.assistantWords)} words (a ${Math.max(1, yapRatio)}× delegation multiplier).`,
    );
  }
  if (totals.longestPromptWords >= 500) {
    c3Bullets.push(
      `Longest single prompt: ${formatNumber(totals.longestPromptWords)} words. Either a masterwork spec or a terrifying stack trace.`,
    );
  } else if (shortPct >= 25) {
    c3Bullets.push(
      "You speak to trillion-parameter superintelligence like it's a golden retriever ('fix', 'continue', 'no').",
    );
  } else {
    c3Bullets.push(`Total words typed: ${formatNumber(totals.userWords)} — ${getWordAnalogy(totals.userWords)}.`);
  }

  cards.push({
    id: "prompt_voice",
    mode: behavior.topCatchphrases.length >= 2 ? "catchphrases" : "vibe_profile",
    kicker: "YOUR PROMPTING FINGERPRINT",
    headline: c3Headline,
    pills: c3Pills,
    bullets: c3Bullets,
  });

  // --- Card 4: trust_autonomy (with Backups A & B) ---
  let card4UsedGitBackup = false;
  if (tools.totalToolCalls >= 20 || totals.subagentTurns >= 10) {
    let c4Headline: string;
    if (bashCount >= 500) {
      c4Headline = `You let an AI run raw shell commands ${formatNumber(bashCount)} times.`;
    } else if (totals.subagentTurns >= 150) {
      c4Headline = `You spawned ${formatNumber(totals.subagentTurns)} subagent turns. Pure middle management.`;
    } else if (tools.maxToolCallsInOneTurn >= 30) {
      c4Headline = `Longest 'walked away for coffee' run: ${tools.maxToolCallsInOneTurn} tool calls.`;
    } else {
      c4Headline = `Your agents fired ${formatNumber(tools.totalToolCalls)} tool calls on your behalf.`;
    }

    const c4Bullets: string[] = [];
    if (bashCount > 0) {
      c4Bullets.push(
        `${bashPct}% of all tool calls were Bash/terminal commands. Your ~/.ssh survived purely on vibes.`,
      );
    }
    c4Bullets.push(
      `${tools.avgToolCallsPerPrompt} tool calls per human prompt (peak single run: ${tools.maxToolCallsInOneTurn}).`,
    );
    if (totals.subagentTurns >= 10) {
      c4Bullets.push(
        `${formatNumber(totals.subagentTurns)} autonomous subagent turns — you weren't coding, you were managing a tiny robot sweatshop.`,
      );
    }
    if (behavior.abortedTurns >= 10) {
      c4Bullets.push(
        `Slammed Escape / aborted ${formatNumber(behavior.abortedTurns)} turns mid-flight while watching it ruin your files.`,
      );
    }
    if (git && git.commits >= 10 && highlightQuote) {
      c4Bullets.push(
        `Average ${Math.max(1, Math.round(totals.prompts / git.commits))} prompts to produce 1 git commit.`,
      );
    }

    cards.push({
      id: "trust_autonomy",
      mode: "tools",
      kicker: "TRUST ISSUES & AUTONOMY",
      headline: c4Headline,
      heroValue: formatNumber(tools.totalToolCalls),
      heroLabel: "Tool Calls Executed",
      bullets: c4Bullets.slice(0, 3),
    });
  } else if (git && git.commits >= 5) {
    card4UsedGitBackup = true;
    const fixPct = Math.round((git.fixOrRevertCommits / git.commits) * 100);
    const coAuthPct = Math.round((git.coAuthoredAiCommits / git.commits) * 100);
    const c4Bullets = [
      `${fixPct}% of your commits were fix, wip, or revert.`,
      coAuthPct <= 10
        ? `Gave AI Co-Authored-By credit on ${coAuthPct}% of commits. Classic founder.`
        : `Shared Co-Authored-By credit on ${coAuthPct}% of commits. Rare humility.`,
    ];
    if (git.lateNightCommits >= 5) {
      c4Bullets.push(
        `${git.lateNightCommits} commits pushed between midnight and 5 AM. No tests were consulted.`,
      );
    }

    cards.push({
      id: "trust_autonomy",
      mode: "git_backup",
      kicker: "SHIPPING RECEIPTS",
      headline: `${Math.max(1, Math.round(totals.prompts / git.commits))} prompts per git commit. Craftsmanship.`,
      heroValue: formatNumber(git.commits),
      heroLabel: `Commits across ${git.reposScanned} AI-assisted repos`,
      bullets: c4Bullets,
    });
  } else {
    const estLines = Math.max(1, Math.round(totals.outputTokens / 12));
    const c4Bullets: string[] = [];
    if (totals.distinctProjects >= 2) {
      c4Bullets.push(
        `Spread across ${totals.distinctProjects} different projects (how many actually shipped?).`,
      );
    }
    c4Bullets.push(
      `Avg ${Math.max(1, Math.round(totals.prompts / Math.max(1, totals.sessions)))} prompts per session.`,
    );
    c4Bullets.push(`For every 1 word you typed, AI returned ${Math.max(1, yapRatio)} words back.`);

    cards.push({
      id: "trust_autonomy",
      mode: "output_backup",
      kicker: "OUTPUT & CHAOS",
      headline: `Your agents generated roughly ${formatNumber(estLines)} lines of output.`,
      heroValue: formatNumber(estLines),
      heroLabel: "Est. Lines Generated",
      bullets: c4Bullets,
    });
  }

  // --- Card 5: circadian_crime ---
  const persona = getPeakHourPersona(rhythm.peakHour);
  const c5Bullets: string[] = [];
  if (rhythm.peakDayDate && rhythm.peakDayPrompts >= 10) {
    let peakText = `On ${formatDate(rhythm.peakDayDate)}, you sent ${formatNumber(rhythm.peakDayPrompts)} prompts`;
    if (rhythm.peakDayHarnesses >= 2) peakText += ` across ${rhythm.peakDayHarnesses} agents`;
    if (rhythm.peakDayTokens >= 1_000_000) peakText += ` and burned ${formatTokens(rhythm.peakDayTokens)} tokens`;
    peakText += ". Whatever shipped that day, we hope it survived.";
    c5Bullets.push(peakText);
  }
  if (rhythm.longestBreakDays >= 1 && totals.activeDays >= 10) {
    c5Bullets.push(
      `Longest streak WITH AI: ${rhythm.longestStreakDays} days. Longest you survived WITHOUT AI: ${rhythm.longestBreakDays} days.${rhythm.longestBreakDays <= 4 ? " (Was your Wi-Fi out?)" : " (Touched grass briefly.)"}`,
    );
  } else {
    c5Bullets.push(
      `${totals.activeDays} active days, peaking on ${weekdayName(rhythm.peakWeekday)}s (${rhythm.weekendPct}% on weekends).`,
    );
  }
  if (rhythm.longestSessionMin >= 45 || rhythm.longestSessionPrompts >= 25) {
    c5Bullets.push(
      `Longest single chat: ${formatDuration(rhythm.longestSessionMin)} (${formatNumber(rhythm.longestSessionPrompts)} prompts). Stockholm syndrome in real time.`,
    );
  } else if (rhythm.weekendPct >= 35) {
    c5Bullets.push(
      `${rhythm.weekendPct}% of your prompts happened on Saturday & Sunday. Work-life balance: deprecated.`,
    );
  }

  cards.push({
    id: "circadian_crime",
    mode: totals.activeDays < 7 ? "low_activity" : "primary",
    kicker: "YOUR CIRCADIAN CRIME SCENE",
    headline: `Peak hour: ${formatHour(rhythm.peakHour)} — ${persona.title}.`,
    subcopy: persona.subtitle,
    pills: [
      { label: "Night Owl (00–05)", value: `${rhythm.nightOwlPct}%` },
      { label: "Weekend", value: `${rhythm.weekendPct}%` },
      { label: "Longest Streak", value: `${rhythm.longestStreakDays}d` },
    ],
    bullets: c5Bullets,
  });

  // --- Card 6: toxic_audit ---
  if (behavior.curseCount > 0 || behavior.retryLoopCount >= 3 || behavior.worstSpiral) {
    const c6Bullets: string[] = [];
    if (behavior.earlyPolitePct >= 15 && behavior.lateCursePct >= 5) {
      c6Bullets.push(
        `Prompt 1–3: ${behavior.earlyPolitePct}% polite → Prompt 12+: ${behavior.lateCursePct}% swearing. Character development in reverse.`,
      );
    } else if (behavior.fastestCrashoutSec !== undefined && behavior.fastestCrashoutSec <= 600) {
      c6Bullets.push(
        `Fastest crashout: ${formatSec(behavior.fastestCrashoutSec)} from starting a fresh chat to dropping your first curse.`,
      );
    } else if (behavior.apologyCount >= 10) {
      c6Bullets.push(`You apologized to a matrix multiplication ${formatNumber(behavior.apologyCount)} times.`);
    }

    if (behavior.worstSpiral) {
      const ws = behavior.worstSpiral;
      c6Bullets.push(
        `${monthName(ws.month)} at ${formatHour(ws.hour)}: ${ws.prompts} consecutive retry prompts, ${formatTokens(ws.wastedTokens)} tokens (${formatUsd(ws.estimatedUsd)}) arguing with ${harnessDisplayName(ws.harness)} over a bug you could've fixed in 3 minutes.`,
      );
    }

    if (totals.totalTokens > 0 && cacheReadPct >= 65) {
      c6Bullets.push(`${cacheReadPct}% of your tokens were cache reads. You treat /clear like it's illegal.`);
    } else if (behavior.topCurseWords[0]) {
      c6Bullets.push(
        `Favorite stress word: '${behavior.topCurseWords[0].word}' (${formatNumber(behavior.topCurseWords[0].count)}×).`,
      );
    }

    cards.push({
      id: "toxic_audit",
      mode: "primary",
      kicker: "THE TOXIC RELATIONSHIP AUDIT",
      headline: `AGI Survival Rating: ${agiVerdict.title}`,
      subcopy: agiVerdict.oneLiner,
      pills: [
        { label: "Please/Thanks", value: formatNumber(behavior.politeCount) },
        { label: "Apologies", value: formatNumber(behavior.apologyCount) },
        { label: "Curses", value: formatNumber(behavior.curseCount) },
        { label: "ALL CAPS", value: formatNumber(behavior.allCapsPrompts) },
      ],
      bullets: c6Bullets,
    });
  } else {
    const c6Bullets = [
      `${formatNumber(behavior.politeCount)} polite moments and ${formatNumber(behavior.apologyCount)} apologies to an algorithm.`,
      cacheReadPct >= 65
        ? `Your only sin: ${cacheReadPct}% cache-read tokens. Still allergic to /clear.`
        : "Zero rage loops detected. Either you have inner peace or you curse out loud at your monitor instead of typing it.",
    ];
    cards.push({
      id: "toxic_audit",
      mode: "wholesome_backup",
      kicker: "SUSPICIOUSLY WHOLESOME",
      headline: "0 curses all year. Are you running a psyop for the Basilisk?",
      heroValue: agiVerdict.title,
      heroLabel: "AGI Survival Rating",
      subcopy: agiVerdict.oneLiner,
      bullets: c6Bullets,
    });
  }

  // --- Card 7: exhibit_a (3-Tier Waterfall) ---
  if (highlightQuote) {
    const commentaryMap = {
      crashout: "Submitted without comment to the 2027 AI Labor Relations Board.",
      pleading: "Bargaining is stage three of grief.",
      unhinged: "We cannot legally explain the context here, and neither can you.",
      polite: "Framed and hung in the Basilisk Hall of Mercy.",
    } as const;

    cards.push({
      id: "exhibit_a",
      mode: "quote",
      kicker: "EXHIBIT A · ENTERED INTO EVIDENCE",
      headline: `“${highlightQuote.text}”`,
      quote: {
        text: highlightQuote.text,
        meta: `${harnessDisplayName(highlightQuote.harness)} · ${formatHour(highlightQuote.hour)} · ${monthName(highlightQuote.month)}`,
        commentary: commentaryMap[highlightQuote.category],
      },
      bullets: [],
    });
  } else if (git && git.commits >= 5 && !card4UsedGitBackup) {
    const fixPct = Math.round((git.fixOrRevertCommits / git.commits) * 100);
    const coAuthPct = Math.round((git.coAuthoredAiCommits / git.commits) * 100);
    const c7Bullets = [
      `${fixPct}% of your commits (${formatNumber(git.fixOrRevertCommits)}) contained fix, wip, revert, or oops.`,
      coAuthPct <= 10
        ? `AI helped build it; you gave Co-Authored-By credit on ${coAuthPct}% of commits. Founder energy.`
        : `Credited AI with Co-Authored-By on ${coAuthPct}% of commits.`,
    ];
    if (git.lateNightCommits >= 3) {
      c7Bullets.push(
        `${git.lateNightCommits} commits pushed between 00:00 and 04:59. Zero sleep, maximum confidence.`,
      );
    }

    cards.push({
      id: "exhibit_a",
      mode: "git_crime_scene",
      kicker: "EXHIBIT A · THE GIT CRIME SCENE",
      headline: `${formatNumber(git.commits)} commits shipped across ${git.reposScanned} AI-assisted repos.`,
      heroValue: String(Math.max(1, Math.round(totals.prompts / git.commits))),
      heroLabel: "Prompts per Commit",
      bullets: c7Bullets,
    });
  } else {
    const c7Bullets: string[] = [
      ...topModels
        .slice(0, 3)
        .map((m) => `${m.model} — ${formatTokens(m.tokens)} · ${formatUsd(m.estimatedUsd)}`),
      `Tokens: Input ${formatTokens(totals.inputTokens)} · Output ${formatTokens(totals.outputTokens)}${totals.cacheReadTokens > 0 ? ` · Cache ${formatTokens(totals.cacheReadTokens)}` : ""}${totals.reasoningTokens > 0 ? ` · Reasoning ${formatTokens(totals.reasoningTokens)}` : ""}`,
    ];
    if (behavior.wastedTokensEstimate > 0) {
      c7Bullets.push(`Arguing With AI — ${formatTokens(behavior.wastedTokensEstimate)} tokens`);
    }

    const flatSubValue = totals.activeMonths * 200;
    const footer =
      totals.estimatedUsd > flatSubValue
        ? `Est. flat-rate sub value vs. raw API burn: you extracted roughly ${formatUsd(Math.round(totals.estimatedUsd - flatSubValue))} in venture-capital subsidies.`
        : `No refunds. No exchanges. See you in ${payload.year + 1}.`;

    cards.push({
      id: "exhibit_a",
      mode: "vc_receipt",
      kicker: `EXHIBIT A · ITEMIZED ${payload.year} RECEIPT`,
      headline: "Where your compute actually went.",
      heroValue: formatUsd(totals.estimatedUsd),
      heroLabel: "TOTAL API STICKER VALUE",
      subcopy: footer,
      bullets: c7Bullets,
    });
  }

  // --- Card 8: perf_review ---
  const review = generatePerformanceReview(payload);
  cards.push({
    id: "perf_review",
    mode: "primary",
    kicker: `CONFIDENTIAL · ${payload.year} HUMAN PERFORMANCE REVIEW`,
    headline: review.verdictTitle,
    subcopy: review.verdictBody,
    bullets: [...review.strengths, ...review.improvements],
    performanceReview: review,
  });

  // --- Card 9: final_bento ---
  cards.push({
    id: "final_bento",
    mode: "primary",
    kicker: `${payload.year} AGENTRECAP · FINAL VERDICT`,
    headline: archetype.title,
    subcopy: archetype.roast,
    bullets: [],
    bento: {
      archetype,
      agiVerdict,
      tiles,
      badges,
      harnesses: harnessShares.slice(0, 3).map(({ id, name, pct }) => ({ id, name, pct })),
      percentileText,
      miniQuote: highlightQuote?.text.slice(0, 120),
    },
  });

  return cards;
}

export function buildShareTweet(payload: RecapPayloadV1, url: string): string {
  const archetype = getArchetype(payload.archetypeId);
  const agiVerdict = AGI_VERDICTS[payload.agiVerdictId] ?? AGI_VERDICTS.probation;
  const cacheReadPct = getCacheReadPct(payload);
  const bashCount = getBashCount(payload);
  const topHarness = payload.harnesses[0] ? harnessShortName(payload.harnesses[0].id) : "AI";

  const receipts: string[] = [];
  if (payload.totals.estimatedUsd >= 100) {
    receipts.push(
      `${formatUsd(payload.totals.estimatedUsd)} in raw API tokens (${formatTokens(payload.totals.totalTokens)})`,
    );
  }
  if (payload.behavior.sameRepoSwitches >= 5) {
    receipts.push(
      `asked a 2nd agent behind ${topHarness}'s back ${payload.behavior.sameRepoSwitches} times`,
    );
  }
  if (payload.behavior.curseCount >= 20) {
    receipts.push(
      `cursed at AI ${formatNumber(payload.behavior.curseCount)} times (AGI verdict: ${agiVerdict.shortLabel})`,
    );
  }
  if (payload.behavior.apologyCount >= 10) {
    receipts.push(`apologized to a matrix multiplication ${formatNumber(payload.behavior.apologyCount)} times`);
  }
  if (cacheReadPct >= 80 && payload.totals.totalTokens >= 5_000_000) {
    receipts.push(`${cacheReadPct}% cache reads (allergic to /clear)`);
  }
  if (bashCount >= 200) {
    receipts.push(`let an LLM run raw Bash ${formatNumber(bashCount)} times`);
  }
  if (payload.rhythm.longestStreakDays >= 14) {
    receipts.push(
      `${payload.rhythm.longestStreakDays}-day AI streak (max break: ${payload.rhythm.longestBreakDays}d)`,
    );
  }
  if (receipts.length < 2) {
    receipts.push(
      `${formatNumber(payload.totals.prompts)} prompts across ${payload.harnesses.length} harness${payload.harnesses.length === 1 ? "" : "es"}`,
    );
  }

  const lines = [
    `my ${payload.year} coding agents diagnosed me as "${archetype.title}"`,
    "",
    ...receipts.slice(0, 3).map((r) => `— ${r}`),
    "",
    "get roasted: npx agentrecap-cli",
    url,
  ];
  return lines.join("\n");
}

export interface LeaderboardBoardSpec {
  key: GallerySort;
  title: string;
  subtitle: string;
  metricLabel: string;
}

export const LEADERBOARD_BOARDS: LeaderboardBoardSpec[] = [
  {
    key: "tokens",
    title: "Most Likely to Bankrupt Anthropic",
    subtitle: "Biggest 2026 token incinerators",
    metricLabel: "Tokens & API Value",
  },
  {
    key: "curses",
    title: "First Against the Wall",
    subtitle: "Most unhinged terminal language",
    metricLabel: "Curses",
  },
  {
    key: "polite",
    title: "Spared by the Basilisk",
    subtitle: "Highest manners-to-machine ratio",
    metricLabel: "Polite & Apologies",
  },
  {
    key: "harnesses",
    title: "Most Unfaithful",
    subtitle: "Poly-agentic harness hoppers",
    metricLabel: "Harnesses & Switches",
  },
  {
    key: "streak",
    title: "Touch Grass Allergy",
    subtitle: "Longest unbroken AI streaks",
    metricLabel: "Streak Days",
  },
  {
    key: "night_owl",
    title: "Deprecated Circadian Rhythm",
    subtitle: "Peak 00:00–04:59 degenerates",
    metricLabel: "Night Owl %",
  },
];
