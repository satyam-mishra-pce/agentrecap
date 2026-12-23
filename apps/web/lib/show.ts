import {
  HARNESS_META,
  buildAdaptiveStatTiles,
  formatNumber,
  formatTokens,
  formatUsd,
  getArchetype,
  getBashCount,
  getCostAnalogy,
  harnessShortName,
  monthName,
  type RecapPayloadV1,
  type StatTile,
} from "@agentrecap/shared";
import { castFor, type CastMember } from "./cast";
import { mixFor, type Mix, type Pick } from "./mix";
import { buildClock, buildManners, buildReceipt, buildReport, roastFor, type Clock24, type Manners, type Receipt, type Report } from "./show-late";
import { possessive, sentence } from "./text";

/** Turns a payload into what each scene says and draws. No scene does its own arithmetic. */
export interface ShowData {
  year: number;
  /** Which take of each scene this recap gets. */
  mix: Mix;
  payload: RecapPayloadV1;
  character: CastMember;
  title: string;
  roast: string;
  stats: StatTile[];
  hello: Hello;
  intake: Intake;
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

/** One version for each take. */
type Three<T> = readonly [T, T, T];

export interface Hello {
  /** What goes in front of the year. */
  who: (name: string | null) => string;
  bubble: string;
}

export interface Intake {
  bubble: string;
  foot: string;
}

export interface Damage {
  value: string;
  unit: string;
  balls: Array<{ color: string; count: number }>;
  total: number;
  /** The real total behind `value`, unrounded. */
  exact: number;
  /** Follows the number. */
  label: string;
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

export interface Message {
  /** Index into the lovers. */
  from: number;
  text: string;
}

export interface Affair {
  lovers: Lover[];
  /** What they say about you when you are in the room. */
  chat: Message[];
  hops: number;
  /** Whoever you left the other one for. */
  settled?: number;
  line: string;
  note: string;
}

export interface Voice {
  /** Said before the line, by whoever is running this. */
  cue: string;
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

const HELLO: Three<Hello> = [
  { who: (name) => possessive(name ?? "Somebody"), bubble: "We need to talk." },
  { who: (name) => `${name ?? "Somebody"} in`, bubble: "Sit down for this one." },
  { who: (name) => `${name ?? "Somebody"} vs.`, bubble: "The agents kept notes." },
];

const INTAKE: Three<Intake> = [
  { bubble: "We need to talk.", foot: "Still only on your machine." },
  { bubble: "Is this your bag?", foot: "None of this has left your computer." },
  { bubble: "You did all this?", foot: "So far, nobody else can see it." },
];

const COMEBACKS: Record<string, Three<string>> = {
  actually: ["It was never actually.", "Nothing good ever came next.", "There was a second opinion. Also yours."],
  bro: ["It is not your bro.", "Bro has no idea who you are.", "Technically it is a matrix."],
  "fix it": ["It did not fix it.", "Fixed. Then fixed again. Then fixed.", "Fix what? It never asked."],
  "still broken": ["It was still broken.", "It had already celebrated.", "It said that was the last bug."],
  "no not like that": ["It was exactly like that.", "So it did that again, faster.", "There were two ways. It found a third."],
  "one more thing": ["It was never one.", "There is always another thing.", "It has heard this before."],
  "don't touch": ["It touched it.", "Now it is its favourite file.", "It heard the second word."],
  "why did you": ["It does not know why.", "It apologised and did it again.", "It blamed the tests."],
  "you literally": ["It literally did.", "It has never understood that word.", "Figuratively, at best."],
  "i already told you": ["It already forgot.", "That was three context windows ago.", "You did. It nodded."],
  "keep it simple": ["It added a factory.", "It wrote an interface for that.", "Simple is now nine files."],
  "just do it": ["It asked three questions.", "First, it made a plan.", "It wrote you a summary instead."],
  "are you sure": ["It was sure. It was wrong.", "It was not. It changed its answer.", "It said yes. It always says yes."],
  continue: ["It continued.", "Nobody remembers what with.", "It thought it was finished."],
  lgtm: ["You did not read it.", "You looked at the file names.", "Looked. Good. Those were two lies."],
  revert: ["Git remembers.", "Back to the version you also hated.", "It was all better an hour ago."],
  "read the file": ["It skimmed the file.", "It guessed what was in there.", "It read the title."],
  "make it clean": ["It made it purple.", "It moved the mess into utils.", "It added comments."],
  "never mind": ["It minded.", "You fixed it yourself, didn't you.", "That was its best work all day."],
  wait: ["It did not wait.", "Four files later, it noticed.", "Too late. It had momentum."],
  ultrathink: ["It thought a normal amount.", "Same answer. Bigger bill.", "You could hear the meter running."],
  "ship it": ["It shipped it. To main.", "The tests were still running.", "It worked on its machine."],
  "try again": ["It tried the same thing.", "New confidence, old answer.", "It has lost count too."],
  wtf: ["Fair.", "It took that as feedback.", "As bug reports go, complete."],
  "plz / pls": ["Manners cost tokens.", "Vowels were extra.", "Too tired for the whole word."],
  stop: ["It did not stop.", "It wanted to finish its thought.", "One more edit, and then it did."],
  "make sure": ["It did not make sure.", "It said it had. It had not.", "It ran zero tests."],
  "it worked!": ["Once.", "Nobody move.", "You sounded surprised."],
};

const plural = (n: number, one: string, many = `${one}s`) => `${formatNumber(n)} ${n === 1 ? one : many}`;

/** Rounds to 1, 2 or 5 times a power of ten, so "one ball is 50M tokens" reads as a fact. */
export function niceUnit(total: number, target: number): number {
  if (total <= target) return 1;
  const raw = total / target;
  const power = 10 ** Math.floor(Math.log10(raw));
  for (const step of [1, 2, 5, 10]) if (step * power >= raw) return step * power;
  return 10 * power;
}

/** The number on the way up, never wider than where it ends: 426M rather than 426.5M on the way to 820M. */
export function climb(damage: Damage, share: number): string {
  if (share >= 1) return damage.value;
  const text = damage.at(damage.total * Math.max(0, share));
  if (text.length <= damage.value.length) return text;
  const whole = text.replace(/\.\d/, "");
  // 999K is still wider than 48M.
  return whole.length <= damage.value.length ? whole : whole.replace(/^\d+K$/, "<1M").replace(/^\d+M$/, "<1B");
}

/** What the bill would have bought. Prices are part of the sentence, so anyone can check the sum. */
export function shopping(usd: number): string {
  if (usd >= 24_000) return `That is ${formatNumber(usd / 12_000)} used Corollas at $12,000 each.`;
  if (usd >= 28) return `That is ${formatNumber(usd / 14)} pizzas at $14 each.`;
  return `That is ${formatNumber(usd / 0.25)} bananas at 25 cents each.`;
}

function damageWords(p: RecapPayloadV1, unit: string, pick: Pick): { label: string; line: string; note: string } {
  const { totals, year } = p;
  const { prompts, activeDays, estimatedUsd: usd } = totals;
  if (pick === 1) {
    const label = `${unit}, up in smoke.`;
    if (prompts === 0) return { label, line: "Burn after reading.", note: "The logs are locked. We only got to count the ashes." };
    if (usd >= 5) return { label, line: `At list price, that fire cost ${formatUsd(usd)}.`, note: shopping(usd) };
    if (prompts >= 50) return { label, line: `${formatNumber(prompts)} prompts of kindling, ${plural(activeDays, "day")} of fire.`, note: "It did get warm in here." };
    return { label, line: `One match, ${plural(prompts, "prompt")}, ${plural(activeDays, "day")}.`, note: "A glass of water would do it." };
  }
  if (pick === 2) {
    const label = `${unit} down.`;
    if (prompts === 0) return { label, line: "Nobody left a note down here.", note: "Sealed logs. All we can do is measure the hole." };
    if (usd >= 5) {
      const days = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1 ? 366 : 365;
      return { label, line: `You dug through ${formatUsd(usd)} of API.`, note: `That is ${formatUsd(usd / days)} a day, holidays included.` };
    }
    if (prompts >= 50) return { label, line: `The digging took ${formatNumber(prompts)} prompts and ${plural(activeDays, "day")}.`, note: "Nobody told you to stop. Nobody told you to start." };
    return { label, line: `A dent. ${plural(prompts, "prompt")}, ${plural(activeDays, "day")}.`, note: "You can still climb out." };
  }
  const label = `${unit}.`;
  const line = `${formatNumber(prompts)} prompts in ${formatNumber(activeDays)} days.`;
  if (prompts === 0) return { label, line: "Every one of them sealed.", note: "They saw it all and they will not say." };
  if (usd >= 5) return { label, line: `${formatUsd(usd)} at API prices.`, note: `That's ${getCostAnalogy(usd)}.` };
  return { label, line, note: prompts >= 50 ? "They remember every one." : "Barely a habit. Honestly, respect." };
}

function buildDamage(p: RecapPayloadV1, pick: Pick): Damage {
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

  const { label, line, note } = damageWords(p, pick > 0 && total === 1 ? unitName.slice(0, -1) : unitName, pick);
  return {
    value: format(total),
    unit: unitName,
    exact: total,
    label,
    balls,
    total: landed,
    each: size === 1 ? "One ball each." : `One ball is ${format(size)}.`,
    at: (n) => format((Math.min(n, landed) / landed) * total),
    line,
    note,
  };
}

function buildAffair(p: RecapPayloadV1, pick: Pick): Affair | null {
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

  const what = p.totals.prompts > 0 ? "prompts" : "sessions";
  const base = { lovers, chat: gossip(lovers, what, hops >= 3) };
  const kept = Math.min(99, share);

  if (!second) {
    const [line, note] = (
      [
        [`100% loyal to ${top.name}.`, "All year. Nobody does that."],
        [`Every photo has ${top.name} in it.`, "We looked for somebody else. There is nobody else."],
        [`Just you and ${top.name} in here.`, "One agent, every session. It has started saying “we”."],
      ] as const
    )[pick];
    return { ...base, hops: 0, line, note };
  }
  if (hops >= 3) {
    const [line, note] = (
      [
        [`You went behind ${top.name}'s back ${formatNumber(hops)} times.`, "Same repo. Same bug. Different agent."],
        [`Seen with someone else ${formatNumber(hops)} times.`, `In the repo you share with ${top.name}. You did not even change rooms.`],
        ["They made a group chat about you.", `You swapped agents mid-repo ${formatNumber(hops)} times. They compared notes.`],
      ] as const
    )[pick];
    return { ...base, hops, line, note };
  }
  if (moved) {
    const [from, to, month] = [harnessShortName(moved.from), harnessShortName(moved.to), monthName(moved.switchMonth)];
    const [line, note] = (
      [
        [`You left ${from} for ${to}.`, `It was ${month}. They talk about it.`],
        [`Spotted in ${month}, leaving with ${to}.`, `${from} has been cropped out.`],
        [`${from} found out in the group chat.`, `You moved to ${to} in ${month} and told no one.`],
      ] as const
    )[pick];
    const settled = Math.max(0, lovers.findIndex((l) => l.name === to));
    return { ...base, hops: 1, settled, line, note };
  }
  const [line, note] = (
    [
      [`${top.name} was your main. ${second.name} was on the side.`, `${top.name} got ${kept}%. The rest got scraps.`],
      [`${top.name} for the cameras. ${second.name} for after.`, `${kept}% of your ${what} went to ${top.name}. The rest left by the back door.`],
      [`${top.name} did not know about ${second.name}.`, `It does now. ${kept}% is not all of you.`],
    ] as const
  )[pick];
  return { ...base, hops: 1, line, note };
}

/** A share the way it gets said out loud. Nobody who has company gets all of it. */
export function shareOf(lovers: Lover[], i: number): string {
  const { pct } = lovers[i]!;
  return pct < 1 ? "<1%" : `${Math.min(lovers.length > 1 ? 99 : 100, Math.round(pct))}%`;
}

function gossip(lovers: Lover[], what: string, caught: boolean): Message[] {
  if (lovers.length === 1) {
    return [
      { from: 0, text: `All of the ${what}. All me.` },
      { from: 0, text: "So where is this going?" },
    ];
  }
  const asides = [(s: string) => `I got ${s}. We said casual.`, (s: string) => `${s} here. Hi.`, (s: string) => `${s}. I was told there would be work.`, (s: string) => `${s}. I think I was a typo.`];
  return [
    { from: 0, text: `I had ${shareOf(lovers, 0)} of the ${what}.` },
    ...asides.slice(0, lovers.length - 1).map((say, i) => ({ from: i + 1, text: say(shareOf(lovers, i + 1)) })),
    { from: 0, text: caught ? "In my own repo." : "I need a minute." },
  ];
}

const CUE: Three<string> = ["", "Side A.", "Read the top line."];

function buildVoice(p: RecapPayloadV1, pick: Pick): Voice | null {
  const said = p.behavior.topCatchphrases.filter((c) => c.count >= 3).slice(0, 4);
  const top = said[0];
  const cue = CUE[pick];
  if (top && said.length >= 2) {
    const phrase = top.phrase.split(" / ")[0]!;
    const count = formatNumber(top.count);
    return {
      cue,
      rows: said.map((c) => ({ text: c.phrase.split(" / ")[0]!, count: c.count })),
      line: [`You said “${phrase}” ${count} times.`, `“${phrase}” got ${count} plays.`, `It says “${phrase}”. All ${count} of them do.`][pick]!,
      note: (COMEBACKS[top.phrase] ?? ["They counted.", "The needle is stuck.", "Your eyes are fine."])[pick],
    };
  }
  const { userWords, assistantWords } = p.totals;
  if (userWords < 200 || assistantWords < userWords) return null;
  const back = Math.round(assistantWords / userWords);
  const words = formatNumber(userWords);
  return {
    cue,
    rows: [
      { text: "you", count: userWords },
      { text: "them", count: assistantWords },
    ],
    line: (back >= 2
      ? [`For every word you typed, they typed ${back} back.`, `One word from you, ${back} from the backing band.`, `They wrote ${back} words for each of yours.`]
      : ["They matched you word for word.", "An even duet. Nobody took the solo.", "Side by side, you two look the same."])[pick]!,
    note: [`${words} words, all in confidence.`, `You sang ${words} words. Nobody asked for an encore.`, `You typed ${words}. It reads smaller than it felt.`][pick]!,
  };
}

const MAX_DOTS = 90_000;

const SHELL: Three<{ line: string; note: string }> = [
  { line: "shell commands, unsupervised.", note: "Your ~/.ssh survived on vibes." },
  { line: "shell commands got a yes.", note: "You read the first one." },
  { line: "shell commands, and you were holding the leash.", note: "This is not what walking it means." },
];

const CALLS: Three<{ line: string; note: string }> = [
  { line: "tool calls on your behalf.", note: "You watched maybe four." },
  { line: "tool calls, all waved through.", note: "There was a No button. It is still very clean." },
  { line: "tool calls without looking back.", note: "You were on the other end of that." },
];

function buildTrust(p: RecapPayloadV1, pick: Pick): Trust | null {
  const bash = getBashCount(p);
  const calls = p.tools.totalToolCalls;
  if (bash >= 50) {
    return {
      count: bash,
      dots: Math.min(MAX_DOTS, bash),
      ...SHELL[pick],
    };
  }
  if (calls >= 50) {
    return {
      count: calls,
      dots: Math.min(MAX_DOTS, calls),
      ...CALLS[pick],
    };
  }
  return null;
}

function buildMeal({ totals, behavior, rhythm, tools }: RecapPayloadV1, pick: Pick): string[] {
  const n = formatNumber;
  const dishes: Array<[number, Three<string>]> = [
    [totals.sessions, [`${n(totals.sessions)} sessions`, plural(totals.sessions, "chat session"), plural(totals.sessions, "sit-down")]],
    [totals.prompts, [`${n(totals.prompts)} prompts`, `${n(totals.prompts)} typed prompts`, plural(totals.prompts, "request")]],
    [behavior.politeCount, [`${n(behavior.politeCount)} pleases`, plural(behavior.politeCount, "nice word"), plural(behavior.politeCount, "courtesy", "courtesies")]],
    [tools.totalToolCalls, [`${n(tools.totalToolCalls)} tool calls`, plural(tools.totalToolCalls, "used tool"), plural(tools.totalToolCalls, "errand")]],
    [behavior.curseCount, [`${n(behavior.curseCount)} curses`, plural(behavior.curseCount, "swear word"), plural(behavior.curseCount, "outburst")]],
    [rhythm.longestStreakDays, [`${n(rhythm.longestStreakDays)} days straight`, `${n(rhythm.longestStreakDays)}-day streak`, `${plural(rhythm.longestStreakDays, "day")} in a row`]],
    [totals.totalTokens, [`${formatTokens(totals.totalTokens)} tokens`, `${formatTokens(totals.totalTokens)} loose tokens`, `${formatTokens(totals.totalTokens)} spent tokens`]],
  ];
  return dishes.filter(([count]) => count > 0).map(([, words]) => words[pick]);
}

export function buildShow(payload: RecapPayloadV1, mix: Mix = mixFor(payload)): ShowData {
  const archetype = getArchetype(payload.archetypeId);
  return {
    year: payload.year,
    mix,
    payload,
    character: castFor(payload.archetypeId),
    title: archetype.title,
    roast: roastFor(payload.archetypeId, mix.finale),
    stats: buildAdaptiveStatTiles(payload).map((s) => ({ label: sentence(s.label), value: s.value.replace("×", "x") })),
    hello: HELLO[mix.title],
    intake: INTAKE[mix.intake],
    meal: buildMeal(payload, mix.intake),
    damage: buildDamage(payload, mix.damage),
    affair: buildAffair(payload, mix.affair),
    voice: buildVoice(payload, mix.voice),
    trust: buildTrust(payload, mix.trust),
    clock: buildClock(payload, mix.hours),
    manners: buildManners(payload, mix.manners),
    receipt: buildReceipt(payload, mix.bill),
    report: buildReport(payload, mix.report),
  };
}
