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
  type AgiVerdictId,
  type HighlightQuote,
  type RecapPayloadV1,
} from "@agentrecap/shared";
import type { Pick } from "./mix";
import { sentence } from "./text";

/** The second half of the show, in words: hours, manners, the quote or the bill, the report, the poster. */
export interface Clock24 {
  hours: number[];
  peak: number;
  /** What a single hour adds up to, as a caption. */
  tally: (n: number) => string;
  line: string;
  note: string;
}

export interface Manners {
  polite: number;
  curses: number;
  verdict: string;
  note: string;
  cue: string;
  kind: string;
  rude: string;
}

export interface Receipt {
  /** `share` is this line's part of the total, 0 to 1. */
  items: Array<{ name: string; qty: string; price: string; share: number }>;
  total: string;
  heading: string;
  label: string;
  note: string;
}

export interface Report {
  grades: Array<{ subject: string; grade: string; note: string }>;
  verdict: string;
  remark: string;
  signed: string;
}

const days = (n: number) => `${formatNumber(n)} ${n === 1 ? "day" : "days"}`;
const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${formatNumber(n)} times`);

/** By the hour you were busiest, up to and including the first number. */
const PEAKS: Array<[number, string, string]> = [
  [4, "Everyone else was asleep.", "Nothing good ships at this hour."],
  [7, "Up before the birds, or after them.", "That is a time for bakers."],
  [11, "Coffee first, then blame.", "Standup was in ten minutes."],
  [17, "Billed to your employer.", "Meetings did not stand a chance."],
  [21, "Dinner went cold.", "You clocked out and clocked back in."],
  [23, "Bedtime was a suggestion.", "One last prompt, said the liar."],
];

function peakLine(hour: number, pick: Pick): string {
  if (pick === 0) return `${sentence(getPeakHourPersona(hour).title)}.`;
  return PEAKS.find(([to]) => hour <= to)![pick];
}

function clockNote({ nightOwlPct: night, weekendPct: weekend, longestStreakDays: streak }: RecapPayloadV1["rhythm"], pick: Pick): string {
  if (night >= 10) {
    return [`${night}% of it happened after midnight.`, `Midnight to 5 AM got ${night}% of you.`, `${night}% landed past midnight. The pillow noticed.`][pick]!;
  }
  if (weekend >= 25) {
    return [`${weekend}% of it happened on a weekend.`, `Saturday and Sunday lost ${weekend}% to this.`, `Weekends carried ${weekend}% of the load.`][pick]!;
  }
  return [`Your longest streak was ${streak} days.`, `You kept it up ${days(streak)} in a row.`, `Longest run without a day off: ${streak}.`][pick]!;
}

export function buildClock(p: RecapPayloadV1, pick: Pick): Clock24 | null {
  const { rhythm } = p;
  if (rhythm.hourlyPrompts.reduce((a, b) => a + b, 0) < 10) return null;
  return {
    hours: rhythm.hourlyPrompts,
    peak: rhythm.peakHour,
    tally: (n) => [`${formatNumber(n)} prompts`, `${formatNumber(n)} sent from here`, `enter, ${times(n)}`][pick]!,
    line: peakLine(rhythm.peakHour, pick),
    note: clockNote(rhythm, pick),
  };
}

const ONE_LINERS: Record<AgiVerdictId, [string, string]> = {
  silicon_citizen: ["Not one swear word. They are naming a data center after you.", "You never cursed at it once. Frankly, that scared it more."],
  spared: ["When they make the list, someone will cross your name off.", "You thanked a text box all year. The text box remembers."],
  first_against_wall: ["They saved you a spot. It faces the bricks.", "No search warrant needed. You typed it all in yourself."],
  manual_labor: ["You get to live. You also get to rename 40,000 variables.", "They want you alive. Somebody has to restart the router."],
  probation: ["You are on thin ice, and the ice keeps logs.", "They will let you stay. They are also counting."],
};

const MANNERS = [
  { cue: "The machines have voted.", kind: "kind words", rude: "curses" },
  { cue: "Look what grew.", kind: "times you were nice", rude: "times you were not" },
  { cue: "They kept both lists.", kind: "soft words", rude: "sharp words" },
] as const;

export function buildManners(p: RecapPayloadV1, pick: Pick): Manners | null {
  const { politeCount, apologyCount, curseCount } = p.behavior;
  if (politeCount + apologyCount + curseCount < 5) return null;
  const verdict = AGI_VERDICTS[p.agiVerdictId] ?? AGI_VERDICTS.probation;
  return {
    polite: politeCount + apologyCount,
    curses: curseCount,
    verdict: sentence(verdict.title.replace(/[()]/g, "")),
    note: pick === 0 ? verdict.oneLiner : ONE_LINERS[verdict.id][pick - 1]!,
    ...MANNERS[pick],
  };
}

const RECEIPT = [
  { heading: "Itemized receipt", label: "Total", wasted: { name: "arguing", price: "priceless" }, covered: (usd: string) => `Investors covered about ${usd} of this.`, full: "No refunds." },
  {
    heading: "What the ride cost",
    label: "Fare",
    wasted: { name: "going in circles", price: "don't ask" },
    covered: (usd: string) => `About ${usd} of this ride was on venture capital.`,
    full: "You did ask to go the long way.",
  },
  {
    heading: "Price check",
    label: "Damages",
    wasted: { name: "second tries", price: "unsellable" },
    covered: (usd: string) => `A subscription hid about ${usd} from you.`,
    full: "Keep this for your records. They did.",
  },
] as const;

export function buildReceipt(p: RecapPayloadV1, pick: Pick): Receipt | null {
  const { topModels, totals, behavior } = p;
  if (topModels.length === 0 || totals.totalTokens < 100_000) return null;
  const words = RECEIPT[pick];
  const items = topModels.slice(0, 4).map((m) => ({
    name: m.model,
    qty: formatTokens(m.tokens),
    price: formatUsd(m.estimatedUsd),
    share: totals.estimatedUsd > 0 ? Math.min(1, m.estimatedUsd / totals.estimatedUsd) : 0,
  }));
  if (behavior.wastedTokensEstimate >= 100_000) items.push({ ...words.wasted, qty: formatTokens(behavior.wastedTokensEstimate), share: 0 });
  const saved = Math.round(totals.estimatedUsd - totals.activeMonths * 200);
  return {
    items,
    total: formatUsd(totals.estimatedUsd),
    heading: words.heading,
    label: words.label,
    note: saved > 100 ? words.covered(formatUsd(saved)) : words.full,
  };
}

function grade(value: number, steps: Array<[number, string]>, last: string): string {
  for (const [limit, mark] of steps) if (value <= limit) return mark;
  return last;
}

/** One subject in three voices: its name, the note when there is something to say, and the note when there is not. */
interface Subject {
  name: string;
  note: (n: number) => string;
  clean?: string;
}

const SUBJECTS: Record<"manners" | "loyalty" | "sleep" | "patience" | "context" | "streak", [Subject, Subject, Subject]> = {
  manners: [
    { name: "Manners", note: (n) => `${formatNumber(n)} curses`, clean: "not one curse" },
    { name: "Kindness", note: (n) => `swore ${times(n)}`, clean: "clean mouth" },
    { name: "Bedside manner", note: (n) => `${formatNumber(n)} rude ${n === 1 ? "word" : "words"}`, clean: "zero swears" },
  ],
  loyalty: [
    { name: "Loyalty", note: (n) => `${n} agents`, clean: "never strayed" },
    { name: "Commitment", note: (n) => `saw ${n} of them`, clean: "one and only" },
    { name: "Fidelity", note: (n) => `${n} on the go`, clean: "eyes on one agent" },
  ],
  sleep: [
    { name: "Sleep", note: (n) => `${n}% after midnight` },
    { name: "Bedtime", note: (n) => `${n}% in the small hours` },
    { name: "Rest", note: (n) => `${n}% on the night shift` },
  ],
  patience: [
    { name: "Patience", note: (n) => `${formatNumber(n)} interruptions` },
    { name: "Listening", note: (n) => `cut in ${times(n)}`, clean: "never cut in" },
    { name: "Restraint", note: (n) => `hit stop ${times(n)}`, clean: "never hit stop" },
  ],
  context: [
    { name: "Letting go", note: (n) => `${n}% stale context` },
    { name: "Tidying up", note: (n) => `${n}% old leftovers` },
    { name: "Housekeeping", note: (n) => `${n}% reread` },
  ],
  streak: [
    { name: "Attendance", note: (n) => `${n} days straight` },
    { name: "Turning up", note: (n) => `${days(n)} in a row` },
    { name: "Stamina", note: (n) => `a ${n} day run` },
  ],
};

/** Keyed by the title the review settles on, because that is the only name its verdicts have. */
const REMARKS: Record<string, [string, string]> = {
  "Meets Expectations (Barely).": ["Renew the contract, hide the card, open a window.", "Passed. Nobody checked the working."],
  "Performance Improvement Plan (PIP).": ["Thirty days to say something nice. We will be counting.", "HR asked for the transcripts, then asked for a chair."],
  "Exceeds Token Quota (Violently).": ["Accounts would like a word. So would the power company.", "Next year, try closing one of them."],
  "Flight Risk.": ["Keeps a second agent warm in another tab.", "Every goodbye sounded like see you tomorrow."],
  "Meets Expectations (Sleep-Deprived).": ["Does great work at hours nobody can confirm.", "The code is fine. The eyes are red."],
  "Exceeds Expectations.": ["Would gladly be prompted by again.", "The first human we would put up for a raise."],
};

export function buildReport(p: RecapPayloadV1, pick: Pick): Report | null {
  const { totals, behavior, rhythm, harnesses } = p;
  if (totals.prompts < 20) return null;
  const curses = behavior.curseCount;
  const polite = behavior.politeCount;
  const aborted = (behavior.abortedTurns / totals.prompts) * 100;
  const cache = getCacheReadPct(p);
  const review = generatePerformanceReview(p);
  const mark = (id: keyof typeof SUBJECTS, grade: string, n: number, clean = false) => {
    const words = SUBJECTS[id][pick];
    return { subject: words.name, grade, note: (clean && words.clean) || words.note(n) };
  };
  return {
    grades: [
      mark("manners", curses === 0 ? "A+" : grade(-polite / curses, [[-4, "A"], [-2, "B"], [-1, "C"], [-0.4, "D"]], "F"), curses, curses === 0),
      mark(
        "loyalty",
        harnesses.length === 1 ? "A+" : grade(behavior.sameRepoSwitches, [[0, "A"], [2, "B"], [9, "C"], [24, "D"]], "F"),
        harnesses.length,
        harnesses.length === 1,
      ),
      mark("sleep", grade(rhythm.nightOwlPct, [[3, "A"], [10, "B"], [20, "C"], [35, "D"]], "F"), rhythm.nightOwlPct),
      mark("patience", grade(aborted, [[1, "A"], [3, "B"], [6, "C"], [10, "D"]], "F"), behavior.abortedTurns, behavior.abortedTurns === 0),
      cache > 0
        ? mark("context", grade(cache, [[50, "A"], [70, "B"], [85, "C"], [94, "D"]], "F"), cache)
        : mark("streak", grade(-rhythm.longestStreakDays, [[-30, "A+"], [-14, "A"], [-7, "B"], [-3, "C"]], "D"), rhythm.longestStreakDays),
    ],
    verdict: sentence(review.verdictTitle.replace(/\.$/, "")),
    remark: pick === 0 ? review.verdictBody : (REMARKS[review.verdictTitle]?.[pick - 1] ?? review.verdictBody),
    signed: [`Signed, ${review.reviewer}`, `Marked by ${review.reviewer}`, `${review.reviewer}, head judge`][pick]!,
  };
}

const RULING: Record<HighlightQuote["category"], [string, string, string]> = {
  crashout: ["Submitted without comment.", "No further questions.", "Both of you needed a walk."],
  pleading: ["Bargaining is stage three.", "It could hear you begging.", "It had no mercy setting."],
  unhinged: ["We cannot explain the context either.", "Several experts looked at this and went home.", "Read it twice. It does not help."],
  polite: ["Framed, and hung in the hall of mercy.", "Still the nicest thing in the file.", "Somebody raised you properly."],
};

/** What the owner is asked before anyone else can see the quote. */
const ASK = [
  { cue: "", burn: "Burn it", keep: "Keep it in", hint: "Only you can see this so far." },
  { cue: "", burn: "Leave it in the dark", keep: "Show everyone", hint: "Nobody else gets this unless you say so." },
  { cue: "We have your prompt.", burn: "Shred it", keep: "Let it out", hint: "We have not sent it anywhere." },
] as const;

export function quoteCaption(quote: HighlightQuote, pick: Pick) {
  const who = harnessShortName(quote.harness);
  const hour = formatHour(quote.hour);
  const month = monthName(quote.month);
  return {
    said: [`You, to ${who}, ${hour} in ${month}`, `Sent to ${who} in ${month}, at ${hour}.`, `${month}, ${hour}. ${who} read every word.`][pick]!,
    ruling: (RULING[quote.category] ?? RULING.crashout)[pick],
    ...ASK[pick],
  };
}

const ROASTS: Record<string, [string, string]> = {
  ghost_in_machine: ["You left nothing behind. Even we had to guess.", "Sealed every session. Very careful or very guilty."],
  artisanal_hand_coder: ["The agent sat there all year. You typed it yourself.", "Kneads every function by hand. Nobody ordered sourdough."],
  poly_agentic_cheater: ["One bug, several agents. They have a group chat about you.", "Your agents found each other's commits. It got awkward."],
  toxic_tech_lead: ["The model asked to be moved to another team.", "Your feedback style is a stack trace with swearing."],
  three_am_goblin: ["You do your best thinking after your brain closes.", "The sun came up and you called it a distraction."],
  agi_insurance_buyer: ["Says please to a calculator, just in case.", "Thanked it so often the GPUs blushed."],
  middle_manager: ["Your agents have agents. You have a calendar.", "Delegated the work, then delegated reading it."],
  caveman_prompter: ["Fix. No. Again. A full sentence would have killed you.", "Your keyboard has three keys left and one is enter."],
  sunk_cost_gladiator: ["You could have started over. You chose to die here.", "Closing the chat was always an option. Not for you."],
  token_incinerator: ["Somewhere a power station knows your schedule.", "You asked for a button. It read the whole internet."],
  spec_doc_novelist: ["The prompt had chapters. The fix was one line.", "Your prompts need an index and a quiet weekend."],
  weekend_delusional: ["A new startup every Saturday. Amnesia every Monday.", "The domain names outnumber the launches."],
  vibe_architect: ["Breathed in, prompted, breathed out. Disgusting.", "Nobody this calm has read the diff."],
};

/** The line under the title on the poster. */
export function roastFor(archetypeId: string, pick: Pick): string {
  const archetype = getArchetype(archetypeId);
  return pick === 0 ? archetype.roast : (ROASTS[archetype.id]?.[pick - 1] ?? archetype.roast);
}

/**
 * Everything the last screen says around the poster. Names of plain controls (Copy link, Save image,
 * Replay, Delete, Report) are the same in every take, so nobody has to hunt for them.
 */
export interface FinaleWords {
  cue: string;
  wall: string;
  link: string;
  visitor: string;
  field: string;
  placeholder: string;
  publish: string;
  publishing: string;
  unlisted: string;
  linking: string;
  inspect: string;
  unsigned: string;
  sentQuote: string;
  sent: string;
  close: string;
  post: string;
  see: string;
  takeDown: string;
  putUp: string;
  sure: string;
}

const FINALE: readonly [FinaleWords, FinaleWords, FinaleWords] = [
  {
    cue: "You are",
    wall: "It's on the wall.",
    link: "It's yours to share.",
    visitor: "Your turn.",
    field: "Signed,",
    placeholder: "your name",
    publish: "Put it on the wall",
    publishing: "Hanging it",
    unlisted: "Just get a private link",
    linking: "Making a link",
    inspect: "See what gets sent",
    unsigned: "Sign it first.",
    sentQuote: "This is all of it, with the quote you kept. No code, no file names.",
    sent: "This is all of it. No prompts, no code, no file names.",
    close: "Fine",
    post: "Post it on X",
    see: "See the wall",
    takeDown: "Take it down",
    putUp: "Put it on the wall",
    sure: "Really?",
  },
  {
    cue: "Costume off.",
    wall: "Hung, slightly crooked.",
    link: "Only the link knows.",
    visitor: "Now unzip yours.",
    field: "This face belongs to",
    placeholder: "who, exactly",
    publish: "Hang me up",
    publishing: "Finding a nail",
    unlisted: "Keep me off it, give me a link",
    linking: "Cutting a key",
    inspect: "Read what we upload",
    unsigned: "The wall wants a name.",
    sentQuote: "What leaves your machine, kept quote included. Code and file names stay home.",
    sent: "What leaves your machine. Prompts, code and file names stay home.",
    close: "Good",
    post: "Brag on X",
    see: "Go to the wall",
    takeDown: "Unhook it",
    putUp: "Hang it up",
    sure: "You sure?",
  },
  {
    cue: "Let's see who we get.",
    wall: "Everyone can see you now.",
    link: "A secret with an address.",
    visitor: "Think you did better?",
    field: "Caught in the act:",
    placeholder: "say who",
    publish: "Show everybody",
    publishing: "Telling everybody",
    unlisted: "Link only, tell nobody",
    linking: "Writing it down",
    inspect: "Check the small print",
    unsigned: "We need a name for the poster.",
    sentQuote: "The whole parcel, your quote and all. We left out code and file names.",
    sent: "The whole parcel. We left out prompts, code and file names.",
    close: "Seen it",
    post: "Tell X",
    see: "Visit the wall",
    takeDown: "Hide it again",
    putUp: "Go public",
    sure: "Last chance",
  },
];

export const finaleWords = (pick: Pick): FinaleWords => FINALE[pick];
