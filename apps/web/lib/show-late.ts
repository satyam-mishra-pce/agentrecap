import {
  AGI_VERDICTS,
  formatHour,
  formatNumber,
  formatTokens,
  formatUsd,
  generatePerformanceReview,
  getArchetype,
  getCacheReadPct,
  getPeakHourPersona,
  harnessShortName,
  monthName,
  type HighlightQuote,
  type RecapPayloadV1,
} from "@agentrecap/shared";
import type { Pick } from "./mix";
import { sentence } from "./text";

/** The second half of the show, in words: hours, manners, the quote or the bill, the report, the poster. */
export interface Clock24 {
  hours: number[];
  peak: number;
  line: string;
  note: string;
}

export interface Manners {
  polite: number;
  curses: number;
  verdict: string;
  note: string;
}

export interface Receipt {
  items: Array<{ name: string; qty: string; price: string }>;
  total: string;
  note: string;
}

export interface Report {
  grades: Array<{ subject: string; grade: string; note: string }>;
  verdict: string;
  remark: string;
  signed: string;
}

export function buildClock(p: RecapPayloadV1, pick: Pick): Clock24 | null {
  const { rhythm } = p;
  if (rhythm.hourlyPrompts.reduce((a, b) => a + b, 0) < 10) return null;
  const persona = getPeakHourPersona(rhythm.peakHour);
  return {
    hours: rhythm.hourlyPrompts,
    peak: rhythm.peakHour,
    line: `${sentence(persona.title)}.`,
    note:
      rhythm.nightOwlPct >= 10
        ? `${rhythm.nightOwlPct}% of it happened after midnight.`
        : rhythm.weekendPct >= 25
          ? `${rhythm.weekendPct}% of it happened on a weekend.`
          : `Your longest streak was ${rhythm.longestStreakDays} days.`,
  };
}

export function buildManners(p: RecapPayloadV1, pick: Pick): Manners | null {
  const { politeCount, apologyCount, curseCount } = p.behavior;
  if (politeCount + apologyCount + curseCount < 5) return null;
  const verdict = AGI_VERDICTS[p.agiVerdictId] ?? AGI_VERDICTS.probation;
  return {
    polite: politeCount + apologyCount,
    curses: curseCount,
    verdict: sentence(verdict.title.replace(/[()]/g, "")),
    note: verdict.oneLiner,
  };
}

export function buildReceipt(p: RecapPayloadV1, pick: Pick): Receipt | null {
  const { topModels, totals, behavior } = p;
  if (topModels.length === 0 || totals.totalTokens < 100_000) return null;
  const items = topModels.slice(0, 4).map((m) => ({ name: m.model, qty: formatTokens(m.tokens), price: formatUsd(m.estimatedUsd) }));
  if (behavior.wastedTokensEstimate >= 100_000) {
    items.push({ name: "arguing", qty: formatTokens(behavior.wastedTokensEstimate), price: "priceless" });
  }
  const saved = Math.round(totals.estimatedUsd - totals.activeMonths * 200);
  return {
    items,
    total: formatUsd(totals.estimatedUsd),
    note: saved > 100 ? `Investors covered about ${formatUsd(saved)} of this.` : "No refunds.",
  };
}

function grade(value: number, steps: Array<[number, string]>, last: string): string {
  for (const [limit, mark] of steps) if (value <= limit) return mark;
  return last;
}

export function buildReport(p: RecapPayloadV1, pick: Pick): Report | null {
  const { totals, behavior, rhythm, harnesses } = p;
  if (totals.prompts < 20) return null;
  const curses = behavior.curseCount;
  const polite = behavior.politeCount;
  const aborted = (behavior.abortedTurns / totals.prompts) * 100;
  const cache = getCacheReadPct(p);
  const review = generatePerformanceReview(p);
  return {
    grades: [
      {
        subject: "Manners",
        grade: curses === 0 ? "A+" : grade(-polite / curses, [[-4, "A"], [-2, "B"], [-1, "C"], [-0.4, "D"]], "F"),
        note: curses === 0 ? "not one curse" : `${formatNumber(curses)} curses`,
      },
      {
        subject: "Loyalty",
        grade: harnesses.length === 1 ? "A+" : grade(behavior.sameRepoSwitches, [[0, "A"], [2, "B"], [9, "C"], [24, "D"]], "F"),
        note: harnesses.length === 1 ? "never strayed" : `${harnesses.length} agents`,
      },
      {
        subject: "Sleep",
        grade: grade(rhythm.nightOwlPct, [[3, "A"], [10, "B"], [20, "C"], [35, "D"]], "F"),
        note: `${rhythm.nightOwlPct}% after midnight`,
      },
      {
        subject: "Patience",
        grade: grade(aborted, [[1, "A"], [3, "B"], [6, "C"], [10, "D"]], "F"),
        note: `${formatNumber(behavior.abortedTurns)} interruptions`,
      },
      cache > 0
        ? { subject: "Letting go", grade: grade(cache, [[50, "A"], [70, "B"], [85, "C"], [94, "D"]], "F"), note: `${cache}% stale context` }
        : { subject: "Attendance", grade: grade(-rhythm.longestStreakDays, [[-30, "A+"], [-14, "A"], [-7, "B"], [-3, "C"]], "D"), note: `${rhythm.longestStreakDays} days straight` },
    ],
    verdict: sentence(review.verdictTitle.replace(/\.$/, "")),
    remark: review.verdictBody,
    signed: review.reviewer,
  };
}

const RULING: Record<HighlightQuote["category"], string> = {
  crashout: "Submitted without comment.",
  pleading: "Bargaining is stage three.",
  unhinged: "We cannot explain the context either.",
  polite: "Framed, and hung in the hall of mercy.",
};

export function quoteCaption(quote: HighlightQuote, pick: Pick): { said: string; ruling: string } {
  return {
    said: `You, to ${harnessShortName(quote.harness)}, ${formatHour(quote.hour)} in ${monthName(quote.month)}`,
    ruling: RULING[quote.category] ?? RULING.crashout,
  };
}

/** The line under the title on the poster. */
export function roastFor(archetypeId: string, pick: Pick): string {
  return getArchetype(archetypeId).roast;
}
