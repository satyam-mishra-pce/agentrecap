export interface ModelPricing {
  inputPerMTok: number;
  outputPerMTok: number;
  cacheReadPerMTok: number;
  cacheWritePerMTok: number;
  reasoningPerMTok?: number;
}

const PRICING_RULES: Array<{ match: RegExp; pricing: ModelPricing }> = [
  // Anthropic Claude 4 / 4.5 / 4.6
  {
    match: /claude.*opus/i,
    pricing: { inputPerMTok: 15, outputPerMTok: 75, cacheReadPerMTok: 1.5, cacheWritePerMTok: 18.75 },
  },
  {
    match: /claude.*sonnet/i,
    pricing: { inputPerMTok: 3, outputPerMTok: 15, cacheReadPerMTok: 0.3, cacheWritePerMTok: 3.75 },
  },
  {
    match: /claude.*haiku/i,
    pricing: { inputPerMTok: 0.8, outputPerMTok: 4, cacheReadPerMTok: 0.08, cacheWritePerMTok: 1 },
  },
  // OpenAI Codex / GPT-5 / GPT-4 / o-series
  {
    match: /(gpt-5|gpt-6|codex)/i,
    pricing: {
      inputPerMTok: 2.5,
      outputPerMTok: 10,
      cacheReadPerMTok: 0.25,
      cacheWritePerMTok: 2.5,
      reasoningPerMTok: 10,
    },
  },
  {
    match: /\bo[134]-?mini\b/i,
    pricing: {
      inputPerMTok: 1.1,
      outputPerMTok: 4.4,
      cacheReadPerMTok: 0.275,
      cacheWritePerMTok: 1.1,
      reasoningPerMTok: 4.4,
    },
  },
  {
    match: /\bo[134]\b/i,
    pricing: {
      inputPerMTok: 10,
      outputPerMTok: 40,
      cacheReadPerMTok: 2.5,
      cacheWritePerMTok: 10,
      reasoningPerMTok: 40,
    },
  },
  {
    match: /gpt-4o-mini/i,
    pricing: { inputPerMTok: 0.15, outputPerMTok: 0.6, cacheReadPerMTok: 0.075, cacheWritePerMTok: 0.15 },
  },
  {
    match: /gpt-4/i,
    pricing: { inputPerMTok: 2.5, outputPerMTok: 10, cacheReadPerMTok: 1.25, cacheWritePerMTok: 2.5 },
  },
  // Google Gemini 2.5 / 3 / Antigravity
  {
    match: /gemini.*(flash|lite)/i,
    pricing: { inputPerMTok: 0.3, outputPerMTok: 2.5, cacheReadPerMTok: 0.075, cacheWritePerMTok: 0.3 },
  },
  {
    match: /gemini/i,
    pricing: { inputPerMTok: 1.25, outputPerMTok: 10, cacheReadPerMTok: 0.31, cacheWritePerMTok: 1.25 },
  },
  // DeepSeek / Qwen / Grok / Open weights
  {
    match: /deepseek/i,
    pricing: { inputPerMTok: 0.55, outputPerMTok: 2.19, cacheReadPerMTok: 0.14, cacheWritePerMTok: 0.55 },
  },
  {
    match: /qwen/i,
    pricing: { inputPerMTok: 0.4, outputPerMTok: 1.2, cacheReadPerMTok: 0.1, cacheWritePerMTok: 0.4 },
  },
  {
    match: /grok/i,
    pricing: { inputPerMTok: 3, outputPerMTok: 15, cacheReadPerMTok: 0.75, cacheWritePerMTok: 3 },
  },
];

const DEFAULT_PRICING: ModelPricing = {
  inputPerMTok: 2.5,
  outputPerMTok: 10,
  cacheReadPerMTok: 0.25,
  cacheWritePerMTok: 3,
};

/**
 * Strips provider prefixes and trailing snapshot dates.
 * Returns null for synthetic / internal placeholder model strings (e.g. "<synthetic>").
 */
export function normalizeModelName(raw?: string | null): string | null {
  if (!raw) return null;
  let name = raw.trim();
  if (!name || name.startsWith("<")) return null;

  // Strip provider prefixes like "anthropic/", "openai-codex/", "openrouter/anthropic/"
  const slashParts = name.split("/");
  name = slashParts[slashParts.length - 1] ?? name;

  // Strip ":thinking" or "@20250514" suffixes
  name = name.replace(/@\d{6,8}$/, "").replace(/:[a-z0-9_-]+$/i, "");

  // Strip trailing YYYYMMDD or YYYY-MM-DD snapshot dates (e.g. claude-sonnet-4-5-20250929)
  name = name.replace(/-(?:20\d{6}|20\d{2}-\d{2}-\d{2})$/, "");

  name = name.trim();
  if (!name || name.startsWith("<")) return null;
  return name.slice(0, 100);
}

export function getModelPricing(model?: string | null): ModelPricing {
  if (!model) return DEFAULT_PRICING;
  for (const rule of PRICING_RULES) {
    if (rule.match.test(model)) return rule.pricing;
  }
  return DEFAULT_PRICING;
}

export function estimateCostUsd(
  model: string | null | undefined,
  tokens: {
    input?: number;
    output?: number;
    cacheRead?: number;
    cacheWrite?: number;
    reasoning?: number;
  },
): number {
  const p = getModelPricing(model);
  const input = Math.max(0, tokens.input ?? 0);
  const output = Math.max(0, tokens.output ?? 0);
  const cacheRead = Math.max(0, tokens.cacheRead ?? 0);
  const cacheWrite = Math.max(0, tokens.cacheWrite ?? 0);
  const reasoning = Math.max(0, tokens.reasoning ?? 0);

  const usd =
    (input * p.inputPerMTok +
      output * p.outputPerMTok +
      cacheRead * p.cacheReadPerMTok +
      cacheWrite * p.cacheWritePerMTok +
      reasoning * (p.reasoningPerMTok ?? p.outputPerMTok)) /
    1_000_000;

  return Number.isFinite(usd) ? usd : 0;
}
