import {
  APOLOGY_REGEX,
  CATCHPHRASES,
  CURSE_REGEX,
  POLITE_REGEX,
  RETRY_TRIGGER_REGEX,
  SCOPE_CREEP_REGEX,
  computeAgiVerdictId,
  computeArchetypeId,
  computeBadges,
  containsBlockedContent,
  estimateCostUsd,
  normalizeCurseStem,
  normalizeModelName,
  scrubQuoteText,
  stripCodeAndPaths,
  type HarnessId,
  type HighlightQuote,
  type NormalizedEvent,
  type QuoteCategory,
  type WorstSpiral,
  type RecapPayloadV1,
} from "@agentrecap/shared";
import type { GitScanStats } from "../git.js";
import { getLocalDateParts } from "../utils.js";

export interface CandidateQuote extends HighlightQuote {
  score: number;
}

export interface AggregateResult {
  payload: RecapPayloadV1;
  candidateQuotes: CandidateQuote[];
}

function countRegexMatches(text: string, regex: RegExp): number {
  const rx = new RegExp(regex.source, regex.flags.includes("g") ? regex.flags : `${regex.flags}g`);
  let count = 0;
  while (rx.exec(text) !== null) {
    count++;
    if (count > 500) break;
  }
  return count;
}

function wordCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function analyzeLetterCase(text: string): { isAllCaps: boolean; isLowercaseOnly: boolean; alphaCount: number } {
  let upper = 0;
  let lower = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch >= "A" && ch <= "Z") upper++;
    else if (ch >= "a" && ch <= "z") lower++;
  }
  const alphaCount = upper + lower;
  return {
    isAllCaps: text.length >= 12 && alphaCount >= 8 && upper / alphaCount >= 0.7,
    isLowercaseOnly: alphaCount >= 10 && upper === 0,
    alphaCount,
  };
}

function scoreCandidateQuote(
  rawText: string,
  cleanText: string,
  harness: HarnessId,
  hour: number,
  month: number,
  hasCurse: boolean,
  isAllCaps: boolean,
  isRetry: boolean,
  politeHits: number,
  apologyHits: number,
): CandidateQuote | null {
  const scrubbed = scrubQuoteText(rawText);
  if (scrubbed.length < 22 || scrubbed.length > 165) return null;
  if (containsBlockedContent(scrubbed, { checkSecretsAndPii: true })) return null;
  // Reject quotes that are mostly placeholder tokens or code
  if ((scrubbed.match(/\[(redacted|code|path|url|email|ip)\]/g)?.length ?? 0) >= 2) return null;

  const lower = cleanText.toLowerCase();
  const isLateNight = hour >= 0 && hour <= 4;

  // Determine best matching category + comedic score
  const scores: Array<{ category: QuoteCategory; score: number }> = [];

  if (hasCurse || isAllCaps || isRetry) {
    let s = 3;
    if (hasCurse) s += 4;
    if (isAllCaps) s += 2;
    if (isRetry) s += 2;
    if (isLateNight) s += 2;
    if (/\b(literally|begged|why did you|again|i swear|stop|bro)\b/i.test(lower)) s += 3;
    if (scrubbed.length >= 30 && scrubbed.length <= 120) s += 1;
    scores.push({ category: "crashout", score: s });
  }

  if (
    /\b(please|pls|plz|beg|begging)\b/i.test(lower) &&
    /\b(just work|don'?t break|i need|save me|one job|stop|help|fix)\b/i.test(lower)
  ) {
    let s = 6 + (isLateNight ? 2 : 0);
    if (scrubbed.length <= 120) s += 1;
    scores.push({ category: "pleading", score: s });
  }

  if (
    (hour >= 1 && hour <= 4) ||
    /\b(bro|listen to me|swear to god|going insane|delete everything|losing my mind)\b/i.test(lower)
  ) {
    if (scrubbed.length >= 28 && scrubbed.length <= 130) {
      let s = 4;
      if (hour >= 1 && hour <= 4) s += 3;
      if (/\b(bro|listen to me|swear to god|going insane|delete everything|losing my mind)\b/i.test(lower)) {
        s += 4;
      }
      scores.push({ category: "unhinged", score: s });
    }
  }

  if (
    (politeHits > 0 && apologyHits > 0) ||
    /\b(thank you so much|saved my life|love you|appreciate you|you'?re the best)\b/i.test(lower)
  ) {
    let s = 6 + Math.min(3, politeHits + apologyHits);
    scores.push({ category: "polite", score: s });
  }

  if (scores.length === 0) return null;
  scores.sort((a, b) => b.score - a.score);
  return {
    text: scrubbed,
    harness,
    hour,
    month,
    category: scores[0].category,
    score: scores[0].score,
  };
}

export function aggregateEvents(options: {
  events: NormalizedEvent[];
  year: number;
  tzOffsetMin: number;
  orchestratorsDetected: string[];
  git?: GitScanStats;
  metadataOnlyHarnesses?: Set<HarnessId>;
}): AggregateResult {
  const {
    events,
    year,
    tzOffsetMin,
    orchestratorsDetected,
    git,
    metadataOnlyHarnesses = new Set<HarnessId>(["windsurf"]),
  } = options;

  // Sort chronologically for session/streak/spiral/same-repo-switch analysis
  const sorted = [...events].sort((a, b) => a.timestampMs - b.timestampMs);

  // Deduplicate token usage events by (harness, sessionId, dedupKey)
  const seenDedup = new Set<string>();

  const hourlyPrompts = new Array<number>(24).fill(0);
  const weekdayPrompts = new Array<number>(7).fill(0);
  const monthlyPrompts = new Array<number>(12).fill(0);
  const monthlyTokens = new Array<number>(12).fill(0);

  const activeDayDates = new Set<string>();
  const activeMonthsSet = new Set<number>();
  const distinctProjectSet = new Set<string>();
  const allSessions = new Set<string>();

  // Per-day aggregates for peakDay & multiHarnessDays
  const dayStats = new Map<
    string,
    { prompts: number; tokens: number; harnesses: Set<HarnessId> }
  >();

  // Per-harness aggregates
  const harnessMap = new Map<
    HarnessId,
    {
      sessions: Set<string>;
      prompts: number;
      tokens: number;
      estimatedUsd: number;
      firstSeenMonth: number;
      lastSeenMonth: number;
      h1Prompts: number;
      h2Prompts: number;
      monthlyPrompts: number[];
      metadataOnly: boolean;
    }
  >();

  const getOrInitHarness = (id: HarnessId, month: number) => {
    let rec = harnessMap.get(id);
    if (!rec) {
      rec = {
        sessions: new Set<string>(),
        prompts: 0,
        tokens: 0,
        estimatedUsd: 0,
        firstSeenMonth: month,
        lastSeenMonth: month,
        h1Prompts: 0,
        h2Prompts: 0,
        monthlyPrompts: new Array<number>(12).fill(0),
        metadataOnly: metadataOnlyHarnesses.has(id),
      };
      harnessMap.set(id, rec);
    }
    rec.firstSeenMonth = Math.min(rec.firstSeenMonth, month);
    rec.lastSeenMonth = Math.max(rec.lastSeenMonth, month);
    return rec;
  };

  // Per-model aggregates
  const modelMap = new Map<string, { turns: number; tokens: number; estimatedUsd: number }>();

  // Per-session state
  interface SessionState {
    harness: HarnessId;
    startTs: number;
    lastTs: number;
    humanPrompts: number;
    lastAssistantTs: number;
    lastTurnAborted: boolean;
    hadCurse: boolean;
    currentTurnToolCalls: number;
    spiralPrompts: number;
    spiralTokens: number;
    spiralUsd: number;
    spiralMonth: number;
    spiralHour: number;
    inSpiral: boolean;
  }
  const sessionsMap = new Map<string, SessionState>();

  // Same-repo harness switching state ("Asked Dad")
  const lastHarnessByProject = new Map<string, { harness: HarnessId; ts: number }>();

  // Totals & behavioral counters
  let totalPrompts = 0;
  let subagentTurns = 0;
  let userWords = 0;
  let assistantChars = 0;
  let longestPromptWords = 0;

  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let cacheWriteTokens = 0;
  let reasoningTokens = 0;
  let estimatedTokensTotal = 0;
  let estimatedUsd = 0;

  let curseCount = 0;
  let cursedPrompts = 0;
  let politeCount = 0;
  let apologyCount = 0;
  let allCapsPrompts = 0;
  let lowercaseEligible = 0;
  let lowercaseOnlyCount = 0;
  let shortPromptsCount = 0;
  let manifestoPromptsCount = 0;
  let scopeCreepCount = 0;
  let exclamationCount = 0;
  let questionPrompts = 0;
  let retryLoopCount = 0;
  let wastedTokensEstimate = 0;
  let abortedTurns = 0;
  let sameRepoSwitches = 0;
  let fastestCrashoutSec: number | undefined;

  let earlyPromptTotal = 0;
  let earlyPoliteTotal = 0;
  let latePromptTotal = 0;
  let lateCurseTotal = 0;

  let worstSpiral: WorstSpiral | undefined;

  const curseWordCounts = new Map<string, number>();
  const catchphraseCounts = new Map<string, number>();

  let totalToolCalls = 0;
  let maxToolCallsInOneTurn = 0;
  let toolErrorCount = 0;
  const toolCounts = new Map<string, number>();

  const bestQuoteByCategory = new Map<QuoteCategory, CandidateQuote>();

  const flushSpiral = (st: SessionState) => {
    if (st.inSpiral && st.spiralPrompts >= 3) {
      if (!worstSpiral || st.spiralTokens > worstSpiral.wastedTokens) {
        worstSpiral = {
          month: st.spiralMonth,
          hour: st.spiralHour,
          prompts: st.spiralPrompts,
          wastedTokens: Math.round(st.spiralTokens),
          estimatedUsd: Number(st.spiralUsd.toFixed(2)),
          harness: st.harness,
        };
      }
    }
    st.inSpiral = false;
    st.spiralPrompts = 0;
    st.spiralTokens = 0;
    st.spiralUsd = 0;
  };

  for (const ev of sorted) {
    const parts = getLocalDateParts(ev.timestampMs, tzOffsetMin);
    if (parts.year !== year) continue;

    const sessionKey = `${ev.harness}:${ev.sessionId}`;
    allSessions.add(sessionKey);
    const hRec = getOrInitHarness(ev.harness, parts.month);
    hRec.sessions.add(ev.sessionId);

    if (ev.projectHash) distinctProjectSet.add(ev.projectHash);

    let sState = sessionsMap.get(sessionKey);
    if (!sState) {
      sState = {
        harness: ev.harness,
        startTs: ev.timestampMs,
        lastTs: ev.timestampMs,
        humanPrompts: 0,
        lastAssistantTs: 0,
        lastTurnAborted: false,
        hadCurse: false,
        currentTurnToolCalls: 0,
        spiralPrompts: 0,
        spiralTokens: 0,
        spiralUsd: 0,
        spiralMonth: parts.month,
        spiralHour: parts.hour,
        inSpiral: false,
      };
      sessionsMap.set(sessionKey, sState);
    } else {
      sState.lastTs = Math.max(sState.lastTs, ev.timestampMs);
    }

    // Track active days even for metadata-only harnesses
    if (hRec.metadataOnly) {
      activeDayDates.add(parts.dateKey);
      activeMonthsSet.add(parts.month);
    }

    if (ev.abortedByUser) {
      abortedTurns++;
      sState.lastTurnAborted = true;
    }
    if (ev.toolErrors && ev.toolErrors > 0) {
      toolErrorCount += ev.toolErrors;
    }
    if (ev.toolCalls && ev.toolCalls.length > 0) {
      totalToolCalls += ev.toolCalls.length;
      sState.currentTurnToolCalls += ev.toolCalls.length;
      if (sState.currentTurnToolCalls > maxToolCallsInOneTurn) {
        maxToolCallsInOneTurn = sState.currentTurnToolCalls;
      }
      for (const tool of ev.toolCalls) {
        toolCounts.set(tool, (toolCounts.get(tool) ?? 0) + 1);
      }
    }

    if (ev.role === "user") {
      if (ev.isSidechain) {
        subagentTurns++;
        continue;
      }

      // Real human prompt
      sState.currentTurnToolCalls = 0;
      totalPrompts++;
      sState.humanPrompts++;
      hRec.prompts++;
      hRec.monthlyPrompts[parts.month]++;
      if (parts.month < 6) hRec.h1Prompts++;
      else hRec.h2Prompts++;

      hourlyPrompts[parts.hour]++;
      weekdayPrompts[parts.weekday]++;
      monthlyPrompts[parts.month]++;
      activeDayDates.add(parts.dateKey);
      activeMonthsSet.add(parts.month);

      let dStat = dayStats.get(parts.dateKey);
      if (!dStat) {
        dStat = { prompts: 0, tokens: 0, harnesses: new Set<HarnessId>() };
        dayStats.set(parts.dateKey, dStat);
      }
      dStat.prompts++;
      dStat.harnesses.add(ev.harness);

      // Same-repo harness switch ("Asked Dad") within 30 minutes
      if (ev.projectHash) {
        const prev = lastHarnessByProject.get(ev.projectHash);
        if (prev && prev.harness !== ev.harness && ev.timestampMs - prev.ts <= 30 * 60_000) {
          sameRepoSwitches++;
        }
        lastHarnessByProject.set(ev.projectHash, { harness: ev.harness, ts: ev.timestampMs });
      }

      const rawText = ev.userText ?? "";
      const cleanText = stripCodeAndPaths(rawText);
      const words = wordCount(cleanText || rawText);
      userWords += words;
      if (words > longestPromptWords) longestPromptWords = words;
      if (words >= 1 && words <= 3) shortPromptsCount++;
      else if (words >= 200) manifestoPromptsCount++;

      // Tone & dictionaries
      const caseInfo = analyzeLetterCase(cleanText);
      if (caseInfo.isAllCaps) allCapsPrompts++;
      if (caseInfo.alphaCount >= 10) {
        lowercaseEligible++;
        if (caseInfo.isLowercaseOnly) lowercaseOnlyCount++;
      }

      const exclamations = (cleanText.match(/!/g) ?? []).length;
      exclamationCount += Math.min(20, exclamations);
      if (cleanText.includes("?")) questionPrompts++;

      // Curses
      const curseRx = new RegExp(CURSE_REGEX.source, "gi");
      let promptCurseHits = 0;
      let match: RegExpExecArray | null;
      while ((match = curseRx.exec(cleanText)) !== null) {
        promptCurseHits++;
        const stem = normalizeCurseStem(match[0]);
        curseWordCounts.set(stem, (curseWordCounts.get(stem) ?? 0) + 1);
        if (promptCurseHits >= 10) break; // keep per-prompt cap aligned with schema invariant
      }
      if (promptCurseHits > 0) {
        curseCount += promptCurseHits;
        cursedPrompts++;
        if (!sState.hadCurse) {
          sState.hadCurse = true;
          const elapsedSec = Math.max(0, Math.round((ev.timestampMs - sState.startTs) / 1000));
          if (fastestCrashoutSec === undefined || elapsedSec < fastestCrashoutSec) {
            fastestCrashoutSec = elapsedSec;
          }
        }
      }

      // Politeness & apologies
      const promptPoliteHits = countRegexMatches(cleanText, POLITE_REGEX);
      const promptApologyHits = countRegexMatches(cleanText, APOLOGY_REGEX);
      politeCount += promptPoliteHits;
      apologyCount += promptApologyHits;

      // Early polite vs late curse decay
      if (sState.humanPrompts <= 3) {
        earlyPromptTotal++;
        if (promptPoliteHits > 0) earlyPoliteTotal++;
      } else if (sState.humanPrompts >= 12) {
        latePromptTotal++;
        if (promptCurseHits > 0) lateCurseTotal++;
      }

      // Scope creep
      scopeCreepCount += countRegexMatches(cleanText, SCOPE_CREEP_REGEX);

      // Catchphrases (max 1 hit per phrase per prompt)
      for (const cp of CATCHPHRASES) {
        if (cp.patterns.some((p) => p.test(cleanText))) {
          catchphraseCounts.set(cp.phrase, (catchphraseCounts.get(cp.phrase) ?? 0) + 1);
        }
      }

      // Retry / correction loop detection (<= 120s after previous assistant turn or aborted)
      const sinceAssistant = sState.lastAssistantTs > 0 ? ev.timestampMs - sState.lastAssistantTs : Infinity;
      const isRetry =
        (sinceAssistant >= 0 && sinceAssistant <= 120_000 && RETRY_TRIGGER_REGEX.test(cleanText)) ||
        sState.lastTurnAborted;

      sState.lastTurnAborted = false;

      if (isRetry) {
        retryLoopCount++;
        if (!sState.inSpiral) {
          sState.inSpiral = true;
          sState.spiralPrompts = 1;
          sState.spiralTokens = 0;
          sState.spiralUsd = 0;
          sState.spiralMonth = parts.month;
          sState.spiralHour = parts.hour;
        } else {
          sState.spiralPrompts++;
        }
      } else {
        flushSpiral(sState);
      }

      // Candidate quote scoring (100% local, aggressively scrubbed)
      const cand = scoreCandidateQuote(
        rawText,
        cleanText,
        ev.harness,
        parts.hour,
        parts.month,
        promptCurseHits > 0,
        caseInfo.isAllCaps,
        isRetry,
        promptPoliteHits,
        promptApologyHits,
      );
      if (cand) {
        const prev = bestQuoteByCategory.get(cand.category);
        if (!prev || cand.score > prev.score) {
          bestQuoteByCategory.set(cand.category, cand);
        }
      }
    } else if (ev.role === "assistant") {
      if (ev.isSidechain) {
        subagentTurns++;
      }
      sState.lastAssistantTs = ev.timestampMs;

      if (ev.assistantCharCount) {
        assistantChars += ev.assistantCharCount;
      }

      // Deduplicate token usage
      if (ev.dedupKey) {
        const dk = `${ev.harness}:${ev.sessionId}:${ev.dedupKey}`;
        if (seenDedup.has(dk)) continue;
        seenDedup.add(dk);
      }

      const model = normalizeModelName(ev.model);
      const t = ev.tokens;
      let turnTokens = 0;
      let turnUsd = 0;

      if (t) {
        const inp = Math.max(0, Math.round(t.input || 0));
        const out = Math.max(0, Math.round(t.output || 0));
        const cr = Math.max(0, Math.round(t.cacheRead || 0));
        const cw = Math.max(0, Math.round(t.cacheWrite || 0));
        const reas = Math.max(0, Math.round(t.reasoning || 0));
        turnTokens = inp + out + cr + cw + reas;

        inputTokens += inp;
        outputTokens += out;
        cacheReadTokens += cr;
        cacheWriteTokens += cw;
        reasoningTokens += reas;
        if (t.estimated) estimatedTokensTotal += turnTokens;

        turnUsd =
          typeof ev.costUsd === "number" && Number.isFinite(ev.costUsd) && ev.costUsd >= 0
            ? ev.costUsd
            : estimateCostUsd(model, {
                input: inp,
                output: out,
                cacheRead: cr,
                cacheWrite: cw,
                reasoning: reas,
              });

        estimatedUsd += turnUsd;
        hRec.tokens += turnTokens;
        hRec.estimatedUsd += turnUsd;
        monthlyTokens[parts.month] += turnTokens;

        let dStat = dayStats.get(parts.dateKey);
        if (!dStat) {
          dStat = { prompts: 0, tokens: 0, harnesses: new Set<HarnessId>() };
          dayStats.set(parts.dateKey, dStat);
        }
        dStat.tokens += turnTokens;

        if (sState.inSpiral) {
          wastedTokensEstimate += turnTokens;
          sState.spiralTokens += turnTokens;
          sState.spiralUsd += turnUsd;
        }
      }

      if (model) {
        const mRec = modelMap.get(model) ?? { turns: 0, tokens: 0, estimatedUsd: 0 };
        mRec.turns++;
        mRec.tokens += turnTokens;
        mRec.estimatedUsd += turnUsd;
        modelMap.set(model, mRec);
      }
    }
  }

  // Flush any open spirals
  for (const st of sessionsMap.values()) {
    flushSpiral(st);
  }

  const totalTokens =
    inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens + reasoningTokens;
  const assistantWords =
    assistantChars > 0 ? Math.round(assistantChars / 5) : Math.round(outputTokens * 0.75);
  const avgPromptWords = totalPrompts > 0 ? Math.round(userWords / totalPrompts) : 0;
  const tokensEstimatedPct =
    totalTokens > 0 ? Math.min(100, Math.round((estimatedTokensTotal / totalTokens) * 100)) : 0;

  // Peak hour, weekday, month
  const argMax = (arr: number[]) => {
    let bestIdx = 0;
    let bestVal = -1;
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] > bestVal) {
        bestVal = arr[i];
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  const peakHour = argMax(hourlyPrompts);
  const peakWeekday = argMax(weekdayPrompts);
  const peakMonth = argMax(monthlyPrompts);

  // Peak day & multi-harness days
  let peakDayDate: string | undefined;
  let peakDayPrompts = 0;
  let peakDayTokens = 0;
  let peakDayHarnesses = 0;
  let multiHarnessDays = 0;

  for (const [dateKey, st] of dayStats.entries()) {
    if (st.harnesses.size >= 2 && activeDayDates.has(dateKey)) multiHarnessDays++;
    if (
      st.prompts > peakDayPrompts ||
      (st.prompts === peakDayPrompts && st.tokens > peakDayTokens)
    ) {
      peakDayDate = dateKey;
      peakDayPrompts = st.prompts;
      peakDayTokens = st.tokens;
      peakDayHarnesses = st.harnesses.size;
    }
  }

  // Streaks & Touch Grass Gap (longestBreakDays)
  const sortedDates = [...activeDayDates].sort();
  let longestStreakDays = sortedDates.length > 0 ? 1 : 0;
  let longestBreakDays = 0;
  let currentStreak = sortedDates.length > 0 ? 1 : 0;

  for (let i = 1; i < sortedDates.length; i++) {
    const prevMs = Date.parse(`${sortedDates[i - 1]}T00:00:00Z`);
    const currMs = Date.parse(`${sortedDates[i]}T00:00:00Z`);
    const diffDays = Math.round((currMs - prevMs) / 86_400_000);
    if (diffDays === 1) {
      currentStreak++;
      if (currentStreak > longestStreakDays) longestStreakDays = currentStreak;
    } else if (diffDays > 1) {
      currentStreak = 1;
      const gap = diffDays - 1;
      if (gap > longestBreakDays) longestBreakDays = gap;
    }
  }

  // Longest session duration & prompts
  let longestSessionMin = 0;
  let longestSessionPrompts = 0;
  for (const st of sessionsMap.values()) {
    const mins = Math.min(1440 * 7, Math.max(0, Math.round((st.lastTs - st.startTs) / 60_000)));
    if (
      st.humanPrompts > longestSessionPrompts ||
      (st.humanPrompts === longestSessionPrompts && mins > longestSessionMin)
    ) {
      longestSessionPrompts = st.humanPrompts;
      longestSessionMin = mins;
    }
  }

  // Night owl, weekend, Sunday evening %
  const nightOwlPrompts =
    hourlyPrompts[0] + hourlyPrompts[1] + hourlyPrompts[2] + hourlyPrompts[3] + hourlyPrompts[4];
  const nightOwlPct =
    totalPrompts > 0 ? Math.min(100, Math.round((nightOwlPrompts / totalPrompts) * 100)) : 0;
  const weekendPrompts = weekdayPrompts[0] + weekdayPrompts[6];
  const weekendPct =
    totalPrompts > 0 ? Math.min(100, Math.round((weekendPrompts / totalPrompts) * 100)) : 0;

  let sundayEveningCount = 0;
  for (const ev of sorted) {
    if (ev.role !== "user" || ev.isSidechain) continue;
    const parts = getLocalDateParts(ev.timestampMs, tzOffsetMin);
    if (parts.year === year && parts.weekday === 0 && parts.hour >= 18) {
      sundayEveningCount++;
    }
  }
  const sundayEveningPct =
    totalPrompts > 0 ? Math.min(100, Math.round((sundayEveningCount / totalPrompts) * 100)) : 0;

  // Harnesses array sorted descending by prompts, then sessions
  const harnesses = [...harnessMap.entries()]
    .map(([id, rec]) => ({
      id,
      sessions: rec.sessions.size,
      prompts: rec.prompts,
      tokens: Math.round(rec.tokens),
      estimatedUsd: Number(rec.estimatedUsd.toFixed(2)),
      firstSeenMonth: rec.firstSeenMonth,
      lastSeenMonth: rec.lastSeenMonth,
      ...(rec.metadataOnly ? { metadataOnly: true } : {}),
    }))
    .sort((a, b) => b.prompts - a.prompts || b.sessions - a.sessions);

  // Detect harness migration (H1 top != H2 top)
  let harnessesMigrated: { from: HarnessId; to: HarnessId; switchMonth: number } | undefined;
  const h1Entries = [...harnessMap.entries()]
    .filter(([, r]) => r.h1Prompts >= 10)
    .sort((a, b) => b[1].h1Prompts - a[1].h1Prompts);
  const h2Entries = [...harnessMap.entries()]
    .filter(([, r]) => r.h2Prompts >= 10)
    .sort((a, b) => b[1].h2Prompts - a[1].h2Prompts);

  if (h1Entries[0] && h2Entries[0] && h1Entries[0][0] !== h2Entries[0][0]) {
    const fromId = h1Entries[0][0];
    const toId = h2Entries[0][0];
    const fromRec = harnessMap.get(fromId)!;
    const toRec = harnessMap.get(toId)!;
    let switchMonth = 6;
    for (let m = 0; m < 12; m++) {
      if (toRec.monthlyPrompts[m] > fromRec.monthlyPrompts[m] && toRec.monthlyPrompts[m] >= 5) {
        switchMonth = m;
        break;
      }
    }
    harnessesMigrated = { from: fromId, to: toId, switchMonth };
  }

  // Top models (top 8 by tokens, then turns)
  const topModels = [...modelMap.entries()]
    .map(([model, r]) => ({
      model,
      turns: r.turns,
      tokens: Math.round(r.tokens),
      estimatedUsd: Number(r.estimatedUsd.toFixed(2)),
    }))
    .sort((a, b) => b.tokens - a.tokens || b.turns - a.turns)
    .slice(0, 8);

  const topCurseWords = [...curseWordCounts.entries()]
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const topCatchphrases = [...catchphraseCounts.entries()]
    .map(([phrase, count]) => ({ phrase, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const topTools = [...toolCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  // Ensure worstSpiral wastedTokens <= totalTokens invariant
  if (worstSpiral && worstSpiral.wastedTokens > totalTokens) {
    worstSpiral.wastedTokens = totalTokens;
  }

  const basePayload: RecapPayloadV1 = {
    schemaVersion: 1,
    year,
    generatedAt: new Date().toISOString(),
    timezoneOffsetMin: tzOffsetMin,
    totals: {
      sessions: allSessions.size,
      prompts: totalPrompts,
      subagentTurns,
      userWords,
      assistantWords,
      avgPromptWords,
      longestPromptWords,
      activeDays: activeDayDates.size,
      activeMonths: activeMonthsSet.size,
      distinctProjects: distinctProjectSet.size,
      totalTokens,
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      reasoningTokens,
      estimatedUsd: Number(estimatedUsd.toFixed(2)),
      tokensEstimatedPct,
    },
    harnesses,
    orchestratorsDetected,
    topModels,
    rhythm: {
      hourlyPrompts,
      weekdayPrompts,
      monthlyPrompts,
      monthlyTokens,
      peakHour,
      peakWeekday,
      peakMonth,
      ...(peakDayDate ? { peakDayDate } : {}),
      peakDayPrompts,
      peakDayTokens,
      peakDayHarnesses,
      longestStreakDays,
      longestBreakDays: Math.min(365, longestBreakDays),
      longestSessionMin,
      longestSessionPrompts,
      nightOwlPct,
      weekendPct,
      sundayEveningPct,
    },
    behavior: {
      curseCount: Math.min(curseCount, totalPrompts * 10),
      cursedPrompts,
      politeCount,
      apologyCount,
      allCapsPrompts,
      lowercasePromptsPct:
        lowercaseEligible > 0
          ? Math.min(100, Math.round((lowercaseOnlyCount / lowercaseEligible) * 100))
          : 0,
      shortPromptsCount,
      manifestoPromptsCount,
      scopeCreepCount,
      exclamationCount,
      questionPrompts,
      retryLoopCount,
      wastedTokensEstimate: Math.min(totalTokens, wastedTokensEstimate),
      abortedTurns,
      sameRepoSwitches: Math.min(totalPrompts, sameRepoSwitches),
      multiHarnessDays: Math.min(activeDayDates.size, multiHarnessDays),
      ...(fastestCrashoutSec !== undefined ? { fastestCrashoutSec } : {}),
      earlyPolitePct:
        earlyPromptTotal > 0 ? Math.min(100, Math.round((earlyPoliteTotal / earlyPromptTotal) * 100)) : 0,
      lateCursePct:
        latePromptTotal > 0 ? Math.min(100, Math.round((lateCurseTotal / latePromptTotal) * 100)) : 0,
      ...(worstSpiral ? { worstSpiral } : {}),
      topCurseWords,
      topCatchphrases,
      ...(harnessesMigrated ? { harnessesMigrated } : {}),
    },
    tools: {
      totalToolCalls,
      maxToolCallsInOneTurn,
      avgToolCallsPerPrompt:
        totalPrompts > 0 ? Number((totalToolCalls / totalPrompts).toFixed(1)) : 0,
      toolErrorCount,
      topTools,
    },
    ...(git ? { git } : {}),
    archetypeId: "vibe_architect",
    agiVerdictId: "probation",
    badgeIds: [],
  };

  // Compute deterministic classifications
  basePayload.agiVerdictId = computeAgiVerdictId(basePayload);
  basePayload.archetypeId = computeArchetypeId(basePayload);
  basePayload.badgeIds = computeBadges(basePayload, 5).map((b) => b.id);

  const candidateQuotes = [...bestQuoteByCategory.values()].sort((a, b) => b.score - a.score);

  return { payload: basePayload, candidateQuotes };
}
