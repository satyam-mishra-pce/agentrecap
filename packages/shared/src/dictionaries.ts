export const CURSE_WORDS = [
  "fuck",
  "fucking",
  "fucked",
  "fucker",
  "wtf",
  "stfu",
  "lmfao",
  "shit",
  "shitty",
  "bullshit",
  "bs",
  "damn",
  "dammit",
  "goddamn",
  "bitch",
  "ass",
  "asshole",
  "dumbass",
  "jackass",
  "hell",
  "crap",
  "pissed",
  "piss off",
  "sucks",
  "garbage",
  "trash",
  "stupid",
  "idiot",
  "moron",
  "useless",
] as const;

const CURSE_STEM_MAP: Record<string, string> = {
  fucking: "fuck",
  fucked: "fuck",
  fucker: "fuck",
  shitty: "shit",
  bullshit: "shit",
  dammit: "damn",
  goddamn: "damn",
  asshole: "ass",
  dumbass: "ass",
  jackass: "ass",
  "piss off": "pissed",
};

export function normalizeCurseStem(word: string): string {
  const lower = word.toLowerCase();
  return CURSE_STEM_MAP[lower] ?? lower;
}

export const CURSE_REGEX = new RegExp(
  `\\b(${CURSE_WORDS.map((w) => w.replace(/\s+/g, "\\s+")).join("|")})\\b`,
  "gi",
);

export const POLITE_PHRASES = [
  "please",
  "pls",
  "plz",
  "thank you",
  "thanks",
  "thx",
  "ty",
  "tysm",
  "appreciate",
  "appreciated",
  "could you kindly",
  "would you mind",
  "great job",
  "awesome job",
  "well done",
  "nice work",
  "love you",
  "you're the best",
] as const;

export const POLITE_REGEX = new RegExp(
  `\\b(${POLITE_PHRASES.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")).join("|")})\\b`,
  "gi",
);

export const APOLOGY_PHRASES = [
  "sorry",
  "my bad",
  "oops",
  "apologies",
  "apologize",
  "forgive me",
  "mb",
  "whoops",
  "my fault",
] as const;

export const APOLOGY_REGEX = new RegExp(
  `\\b(${APOLOGY_PHRASES.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")).join("|")})\\b`,
  "gi",
);

export const CATCHPHRASES: Array<{ phrase: string; patterns: RegExp[] }> = [
  { phrase: "actually", patterns: [/\bactually\b/i] },
  { phrase: "bro", patterns: [/\bbro\b/i, /\bbruh\b/i] },
  { phrase: "fix it", patterns: [/\bfix (it|this|that)\b/i] },
  {
    phrase: "still broken",
    patterns: [/\bstill (broken|failing|doesn'?t work|not working|getting)\b/i],
  },
  {
    phrase: "no not like that",
    patterns: [/\bno[, ]+(not like that|that'?s not|don'?t)\b/i],
  },
  { phrase: "one more thing", patterns: [/\bone more thing\b/i, /\bwhile you'?re at it\b/i] },
  { phrase: "don't touch", patterns: [/\bdon'?t touch\b/i, /\bdo not touch\b/i] },
  { phrase: "why did you", patterns: [/\bwhy did you\b/i, /\bwhy would you\b/i] },
  { phrase: "you literally", patterns: [/\byou literally\b/i, /\bi literally\b/i] },
  { phrase: "i already told you", patterns: [/\bi already (told|said|mentioned)\b/i] },
  {
    phrase: "keep it simple",
    patterns: [/\bkeep it simple\b/i, /\btoo complex\b/i, /\boverengineered\b/i],
  },
  { phrase: "just do it", patterns: [/\bjust (do it|make it work|ship it|fix)\b/i] },
  { phrase: "are you sure", patterns: [/\bare you sure\b/i, /\bdouble check\b/i] },
  { phrase: "continue", patterns: [/^\s*(continue|go on|keep going|proceed)\s*[.!]?\s*$/i] },
  { phrase: "lgtm", patterns: [/\blgtm\b/i, /\blooks good\b/i] },
  { phrase: "revert", patterns: [/\brevert\b/i, /\bundo that\b/i, /\broll ?back\b/i] },
  { phrase: "read the file", patterns: [/\bread the (file|code|docs|error)\b/i, /\bactually read\b/i] },
  { phrase: "make it clean", patterns: [/\bmake it (clean|pretty|nice|cleaner)\b/i] },
  { phrase: "never mind", patterns: [/\b(never ?mind|nvm|forget it)\b/i] },
  { phrase: "wait", patterns: [/^\s*wait\b/i, /\bhold on\b/i] },
  { phrase: "ultrathink", patterns: [/\bultrathink\b/i, /\bthink hard(er)?\b/i] },
  { phrase: "ship it", patterns: [/\bship it\b/i, /\bpush it\b/i, /\bcommit (it|this|and push)\b/i] },
  { phrase: "try again", patterns: [/\btry again\b/i, /\bretry\b/i] },
  { phrase: "wtf", patterns: [/\bwtf\b/i, /\bwhat the (fuck|hell)\b/i] },
  { phrase: "plz / pls", patterns: [/\bpl[sz]\b/i] },
  {
    phrase: "stop",
    patterns: [/^\s*stop\b/i, /\bstop (doing|editing|changing|apologizing)\b/i],
  },
  { phrase: "make sure", patterns: [/\bmake sure\b/i] },
  {
    phrase: "it worked!",
    patterns: [/\b(it works|it worked|that worked|nice!|sick!|let'?s go)\b/i],
  },
];

export const SCOPE_CREEP_REGEX =
  /\b(actually|one more thing|while you'?re at it|oh also|also can you|before we finish|wait also)\b/gi;

export const RETRY_TRIGGER_REGEX =
  /\b(no[,.! ]|wrong|still (broken|failing|error|not working)|revert|didn'?t work|doesn'?t work|same error|try again|undo|not what i asked|why did you|broken again)\b/i;

// Hard-blocked hate slurs, violence threats, secrets, and PII (mild profanity is intentionally allowed)
const BLOCKED_HATE_PATTERNS: RegExp[] = [
  /\bn[i1!]gg(?:er|a|as|ers)\b/i,
  /\bf[a@4]gg?[o0]ts?\b/i,
  /\bk[i1!]kes?\b/i,
  /\bch[i1!]nks?\b/i,
  /\bsp[i1!]cs?\b/i,
  /\bwetbacks?\b/i,
  /\btrann(?:y|ies)\b/i,
  /\bretard(?:ed|s)?\b/i,
  /\bkill\s+yourself\b/i,
  /\bkys\b/i,
  /\bi\s+will\s+(kill|murder|shoot|bomb)\s+(you|them|him|her)\b/i,
];

const SECRET_OR_PII_PATTERNS: RegExp[] = [
  /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bBearer\s+[A-Za-z0-9._-]{16,}\b/i,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  /https?:\/\/\S+/i,
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/,
  /\b(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/,
];

/**
 * Strips fenced code blocks, long inline code, URLs, emails, and file paths
 * before running local tone/curse/catchphrase matching.
 */
export function stripCodeAndPaths(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]{21,}`/g, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, " ")
    .replace(/(?:\/Users\/|\/home\/|\/var\/|\/etc\/|\/opt\/|[A-Za-z]:\\Users\\)[^\s"'`]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Aggressively scrubs a candidate user quote before showing it in the CLI picker.
 */
export function scrubQuoteText(raw: string): string {
  let text = raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]{21,}`/g, "[code]")
    .replace(/\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}\b/g, "[redacted]")
    .replace(/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, "[redacted]")
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, "[redacted]")
    .replace(/\bBearer\s+[A-Za-z0-9._-]{16,}\b/gi, "[redacted]")
    .replace(/\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, "[redacted]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[redacted]")
    .replace(/\b[A-Fa-f0-9]{32,}\b/g, "[redacted]")
    .replace(/\b[A-Za-z0-9+/=_-]{36,}\b/g, "[redacted]")
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[email]")
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[ip]")
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/(?:\/Users\/|\/home\/|\/var\/|\/tmp\/|[A-Za-z]:\\Users\\)[^\s"'`,)]+/g, "[path]")
    .replace(/\s+/g, " ")
    .trim();

  if (text.length > 180) {
    text = `${text.slice(0, 177).trimEnd()}...`;
  }
  return text;
}

/**
 * Checks whether a quote or display name contains disallowed slurs, threats,
 * URLs, emails, phone numbers, or secret tokens.
 */
export function containsBlockedContent(
  text: string,
  options: { checkSecretsAndPii?: boolean } = { checkSecretsAndPii: true },
): boolean {
  for (const rx of BLOCKED_HATE_PATTERNS) {
    if (rx.test(text)) return true;
  }
  if (options.checkSecretsAndPii !== false) {
    for (const rx of SECRET_OR_PII_PATTERNS) {
      if (rx.test(text)) return true;
    }
  }
  return false;
}
