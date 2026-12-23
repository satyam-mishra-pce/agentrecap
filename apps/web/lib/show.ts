import {
  AGI_VERDICTS,
  HARNESS_META,
  buildAdaptiveStatTiles,
  formatHour,
  formatNumber,
  formatTokens,
  formatUsd,
  generatePerformanceReview,
  getArchetype,
  getBashCount,
  getCacheReadPct,
  getCostAnalogy,
  getPeakHourPersona,
  harnessShortName,
  monthName,
  type HighlightQuote,
  type RecapPayloadV1,
  type StatTile,
} from "@agentrecap/shared";
import { castFor, type CastMember } from "./cast";
import { sentence } from "./text";

/** Turns a payload into what each scene says and draws. No scene does its own arithmetic. */
export interface ShowData {
  year: number;
  payload: RecapPayloadV1;
  character: CastMember;
  title: string;
  roast: string;
  stats: StatTile[];
  meal: string[];
  damage: Damage;
  affair: Affair | null;
  voice: Voice | null;
  trust: Trust | null;
  clock: Clock24 | null;
  manners: Manners | null;
  receipt: Receipt | null;
  report: Report | null;
}

export interface Damage {
  value: string;
  unit: string;
  balls: Array<{ color: string; count: number }>;
  total: number;
  /** What one ball stands for, as a sentence. */
  each: string;
  /** Share of the real total shown when `n` balls have landed. */
  at: (n: number) => string;
  line: string;
  note: string;
}

export interface Lover {
  name: string;
  color: string;
  pct: number;
}

export interface Affair {
  lovers: Lover[];
  hops: number;
  line: string;
  note: string;
}

export interface Voice {
  rows: Array<{ text: string; count: number }>;
  line: string;
  note: string;
}

export interface Trust {
  count: number;
  dots: number;
  line: string;
  note: string;
}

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

const COMEBACKS: Record<string, string> = {
  actually: "It was never actually.",
  bro: "It is not your bro.",
  "fix it": "It did not fix it.",
  "still broken": "It was still broken.",
  "no not like that": "It was exactly like that.",
  "one more thing": "It was never one.",
  "don't touch": "It touched it.",
  "why did you": "It does not know why.",
  "you literally": "It literally did.",
  "i already told you": "It already forgot.",
  "keep it simple": "It added a factory.",
  "just do it": "It asked three questions.",
  "are you sure": "It was sure. It was wrong.",
  continue: "It continued.",
  lgtm: "You did not read it.",
  revert: "Git remembers.",
  "read the file": "It skimmed the file.",
  "make it clean": "It made it purple.",
  "never mind": "It minded.",
  wait: "It did not wait.",
  ultrathink: "It thought a normal amount.",
  "ship it": "It shipped it. To main.",
  "try again": "It tried the same thing.",
  wtf: "Fair.",
  "plz / pls": "Manners cost tokens.",
  stop: "It did not stop.",
  "make sure": "It did not make sure.",
  "it worked!": "Once.",
};

/** Rounds to 1, 2 or 5 times a power of ten, so "one ball is 50M tokens" reads as a fact. */
export function niceUnit(total: number, target: number): number {
  if (total <= target) return 1;
  const raw = total / target;
  const power = 10 ** Math.floor(Math.log10(raw));
  for (const step of [1, 2, 5, 10]) if (step * power >= raw) return step * power;
  return 10 * power;
}

function buildDamage(p: RecapPayloadV1): Damage {
  const { totals, harnesses } = p;
  const byTokens = totals.totalTokens >= 100_000;
  const total = byTokens ? totals.totalTokens : Math.max(1, totals.prompts || totals.sessions);
  const format = byTokens ? formatTokens : formatNumber;
  const unitName = byTokens ? "tokens" : totals.prompts ? "prompts" : "sessions";
  const size = niceUnit(total, 210);
  const count = Math.max(1, Math.round(total / size));
  const weights = harnesses.map((h) => ({
    color: HARNESS_META[h.id]?.accentHex ?? "#ffffff",
    n: byTokens ? h.tokens : totals.prompts ? h.prompts : h.sessions,
  }));
  const sum = weights.reduce((a, w) => a + w.n, 0) || 1;
  const balls = weights.map((w) => ({ color: w.color, count: Math.max(w.n > 0 ? 1 : 0, Math.round((w.n / sum) * count)) }));
  const landed = balls.reduce((a, b) => a + b.count, 0);

  let line = `${formatNumber(totals.prompts)} prompts in ${formatNumber(totals.activeDays)} days.`;
  let note = "Barely a habit. Honestly, respect.";
  if (totals.prompts === 0) {
    line = "Every one of them sealed.";
    note = "They saw it all and they will not say.";
  } else if (totals.estimatedUsd >= 5) {
    line = `${formatUsd(totals.estimatedUsd)} at API prices.`;
    note = `That's ${getCostAnalogy(totals.estimatedUsd)}.`;
  } else if (totals.prompts >= 50) {
    note = "They remember every one.";
  }
  return {
    value: format(total),
    unit: unitName,
    balls,
    total: landed,
    each: size === 1 ? "One ball each." : `One ball is ${format(size)}.`,
    at: (n) => format((Math.min(n, landed) / landed) * total),
    line,
    note,
  };
}

function buildAffair(p: RecapPayloadV1): Affair | null {
  const all = p.harnesses.filter((h) => h.prompts > 0 || h.sessions > 0);
  if (all.length === 0) return null;
  const weigh = (h: (typeof all)[number]) => (p.totals.prompts > 0 ? h.prompts : h.sessions);
  const sum = all.reduce((a, h) => a + weigh(h), 0) || 1;
  const lovers = all.slice(0, 5).map((h) => ({
    name: harnessShortName(h.id),
    color: HARNESS_META[h.id]?.accentHex ?? "#17110f",
    pct: (weigh(h) / sum) * 100,
  }));
  const top = lovers[0]!;
  const second = lovers[1];
  const share = Math.round(top.pct);
  const moved = p.behavior.harnessesMigrated;
  const hops = p.behavior.sameRepoSwitches;

  if (!second) {
    return { lovers, hops: 0, line: `100% loyal to ${top.name}.`, note: "All year. Nobody does that." };
  }
  if (hops >= 3) {
    return {
      lovers,
      hops,
      line: `You went behind ${top.name}'s back ${formatNumber(hops)} times.`,
      note: "Same repo. Same bug. Different agent.",
    };
  }
  if (moved) {
    return {
      lovers,
      hops: 1,
      line: `You left ${harnessShortName(moved.from)} for ${harnessShortName(moved.to)}.`,
      note: `It was ${monthName(moved.switchMonth)}. They talk about it.`,
    };
  }
  return {
    lovers,
    hops: 1,
    line: `${top.name} was your main. ${second.name} was on the side.`,
    note: `${top.name} got ${share >= 100 ? 99 : share}%. The rest got scraps.`,
  };
}

function buildVoice(p: RecapPayloadV1): Voice | null {
  const said = p.behavior.topCatchphrases.filter((c) => c.count >= 3).slice(0, 4);
  const top = said[0];
  if (top && said.length >= 2) {
    return {
      rows: said.map((c) => ({ text: c.phrase.split(" / ")[0]!, count: c.count })),
      line: `You said “${top.phrase.split(" / ")[0]}” ${formatNumber(top.count)} times.`,
      note: COMEBACKS[top.phrase] ?? "They counted.",
    };
  }
  const { userWords, assistantWords } = p.totals;
  if (userWords < 200 || assistantWords < userWords) return null;
  const back = Math.round(assistantWords / userWords);
  return {
    rows: [
      { text: "you", count: userWords },
      { text: "them", count: assistantWords },
    ],
    line: back >= 2 ? `For every word you typed, they typed ${back} back.` : "They matched you word for word.",
    note: `${formatNumber(userWords)} words, all in confidence.`,
  };
}

const MAX_DOTS = 90_000;

function buildTrust(p: RecapPayloadV1): Trust | null {
  const bash = getBashCount(p);
  const calls = p.tools.totalToolCalls;
  if (bash >= 50) {
    return {
      count: bash,
      dots: Math.min(MAX_DOTS, bash),
      line: "shell commands, unsupervised.",
      note: "Your ~/.ssh survived on vibes.",
    };
  }
  if (calls >= 50) {
    return {
      count: calls,
      dots: Math.min(MAX_DOTS, calls),
      line: "tool calls on your behalf.",
      note: "You watched maybe four.",
    };
  }
  return null;
}

function buildClock(p: RecapPayloadV1): Clock24 | null {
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

function buildManners(p: RecapPayloadV1): Manners | null {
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

function buildReceipt(p: RecapPayloadV1): Receipt | null {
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

function buildReport(p: RecapPayloadV1): Report | null {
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

export function buildShow(payload: RecapPayloadV1): ShowData {
  const archetype = getArchetype(payload.archetypeId);
  const { totals, behavior, rhythm, tools } = payload;
  const meal: Array<[number, string]> = [
    [totals.sessions, "sessions"],
    [totals.prompts, "prompts"],
    [behavior.politeCount, "pleases"],
    [tools.totalToolCalls, "tool calls"],
    [behavior.curseCount, "curses"],
    [rhythm.longestStreakDays, "days straight"],
  ];
  return {
    year: payload.year,
    payload,
    character: castFor(payload.archetypeId),
    title: archetype.title,
    roast: archetype.roast,
    stats: buildAdaptiveStatTiles(payload).map((s) => ({ label: sentence(s.label), value: s.value.replace("×", "x") })),
    meal: [
      ...meal.filter(([n]) => n > 0).map(([n, what]) => `${formatNumber(n)} ${what}`),
      ...(totals.totalTokens > 0 ? [`${formatTokens(totals.totalTokens)} tokens`] : []),
    ],
    damage: buildDamage(payload),
    affair: buildAffair(payload),
    voice: buildVoice(payload),
    trust: buildTrust(payload),
    clock: buildClock(payload),
    manners: buildManners(payload),
    receipt: buildReceipt(payload),
    report: buildReport(payload),
  };
}

const RULING: Record<HighlightQuote["category"], string> = {
  crashout: "Submitted without comment.",
  pleading: "Bargaining is stage three.",
  unhinged: "We cannot explain the context either.",
  polite: "Framed, and hung in the hall of mercy.",
};

export function quoteCaption(quote: HighlightQuote): { said: string; ruling: string } {
  return {
    said: `You, to ${harnessShortName(quote.harness)}, ${formatHour(quote.hour)} in ${monthName(quote.month)}`,
    ruling: RULING[quote.category] ?? RULING.crashout,
  };
}
