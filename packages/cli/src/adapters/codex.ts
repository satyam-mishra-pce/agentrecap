import path from "node:path";
import { normalizeModelName, type NormalizedEvent } from "@agentrecap/shared";
import {
  collectFiles,
  expandHome,
  extractAssistantCharCount,
  extractUserTextFromContent,
  hashProjectPath,
  isTimestampInYear,
  normalizeToolName,
  parseTimestampMs,
  pathExists,
  streamJsonl,
  streamJsonlZst,
  stripInjectedWrappers,
} from "../utils.js";
import type { DetectedSource, HarnessAdapter, ScanContext } from "./types.js";

interface CodexLine {
  type?: string;
  timestamp?: string | number;
  payload?: Record<string, unknown>;
}

interface TokenTotals {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  reasoning: number;
}

const ZERO_TOTALS: TokenTotals = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 };

/** Codex counts cached tokens inside input and reasoning inside output. Split them so each token counts once. */
function readUsage(raw: unknown): TokenTotals {
  const usage = (raw ?? {}) as Record<string, unknown>;
  const num = (key: string) => Math.max(0, Number(usage[key] ?? 0) || 0);
  const cacheRead = num("cached_input_tokens");
  const reasoning = num("reasoning_output_tokens");
  return {
    input: Math.max(0, num("input_tokens") - cacheRead),
    output: Math.max(0, num("output_tokens") - reasoning),
    cacheRead,
    cacheWrite: num("cache_write_input_tokens"),
    reasoning,
  };
}

function sumTotals(t: TokenTotals): number {
  return t.input + t.output + t.cacheRead + t.cacheWrite + t.reasoning;
}

function subtractTotals(a: TokenTotals, b: TokenTotals): TokenTotals {
  return {
    input: Math.max(0, a.input - b.input),
    output: Math.max(0, a.output - b.output),
    cacheRead: Math.max(0, a.cacheRead - b.cacheRead),
    cacheWrite: Math.max(0, a.cacheWrite - b.cacheWrite),
    reasoning: Math.max(0, a.reasoning - b.reasoning),
  };
}

export const codexAdapter: HarnessAdapter = {
  id: "codex",
  displayName: "OpenAI Codex",

  async detect(ctx: ScanContext): Promise<DetectedSource[]> {
    const roots = new Set<string>();
    if (process.env.CODEX_HOME) roots.add(path.resolve(expandHome(process.env.CODEX_HOME)));
    roots.add(path.join(ctx.homeDir, ".codex"));

    // One entry per rollout: it can exist both plain and compressed, or be both active and archived.
    // The plain copy wins, since Codex writes to that one.
    const byName = new Map<string, string>();
    for (const root of roots) {
      for (const dir of ["sessions", "archived_sessions"]) {
        const files = await collectFiles(
          path.join(root, dir),
          (_full, name) => /^rollout-.*\.jsonl(\.zst)?$/.test(name),
          5,
        );
        for (const file of files) {
          const name = path.basename(file).replace(/\.zst$/, "");
          const known = byName.get(name);
          if (!known || (known.endsWith(".zst") && !file.endsWith(".zst"))) byName.set(name, file);
        }
      }
    }
    return [...byName.values()].map((f) => ({ path: f, kind: "jsonl" }));
  },

  async *parse(sources: DetectedSource[], ctx: ScanContext): AsyncGenerator<NormalizedEvent> {
    const seenResponses = new Set<string>();
    let unreadable = 0;
    for (const src of sources) {
      try {
        yield* parseRollout(src.path, ctx, seenResponses);
      } catch {
        unreadable++;
      }
    }
    if (unreadable > 0) {
      ctx.onWarn(
        `OpenAI Codex: ${unreadable} of ${sources.length} session files could not be fully read, so usage may be low.`,
      );
    }
  },
};

async function* parseRollout(
  filePath: string,
  ctx: ScanContext,
  seenResponses: Set<string>,
): AsyncGenerator<NormalizedEvent> {
  let sessionId = path.basename(filePath).replace(/\.jsonl(\.zst)?$/, "");
  let cwd: string | undefined;
  let activeModel: string | undefined;
  let activeEffort: string | undefined;
  let isSidechain = false;
  let lastTs = 0;

  let sawMeta = false;
  let startTs = 0;
  let inheritsHistory = false;

  // Newer Codex versions log usage per response. Older ones only log a running total, so until
  // the first per-response record we count how much that total grew.
  let sawUsageRecord = false;
  let running = ZERO_TOTALS;

  const usageEvent = (ts: number, model: string | undefined, tokens: TokenTotals): NormalizedEvent => ({
    harness: "codex",
    sessionId,
    timestampMs: ts,
    role: "assistant",
    isSidechain,
    model,
    provider: "openai",
    tokens,
    projectHash: hashProjectPath(cwd),
    rawCwd: cwd,
  });

  const lines = filePath.endsWith(".zst")
    ? streamJsonlZst<CodexLine>(filePath)
    : streamJsonl<CodexLine>(filePath);

  for await (const line of lines) {
    const p = line.payload ?? {};
    const ts = parseTimestampMs(line.timestamp ?? p.timestamp) ?? lastTs;
    if (ts) lastTs = ts;

    if (line.type === "session_meta") {
      // A fork can carry its parent's metadata after its own
      if (sawMeta) continue;
      sawMeta = true;
      startTs = ts;
      if (typeof p.id === "string") sessionId = p.id;
      else if (typeof p.session_id === "string") sessionId = p.session_id;
      if (typeof p.cwd === "string") cwd = p.cwd;
      if (typeof p.parent_thread_id === "string" && p.parent_thread_id.length > 0) {
        isSidechain = true;
      }
      inheritsHistory = isSidechain || Boolean(p.forked_from_id);
      continue;
    }

    if (line.type === "turn_context") {
      const m = normalizeModelName(typeof p.model === "string" ? p.model : null);
      if (m) activeModel = m;
      if (typeof p.effort === "string") activeEffort = p.effort;
      if (typeof p.cwd === "string") cwd = p.cwd;
      continue;
    }

    // Usage is tracked before the year filter, so a session that spans New Year only counts this year's part
    if (line.type === "token_usage_record") {
      sawUsageRecord = true;
      if (typeof p.response_id === "string") {
        if (seenResponses.has(p.response_id)) continue;
        seenResponses.add(p.response_id);
      }
      if (!ts || !isTimestampInYear(ts, ctx.year, ctx.tzOffsetMin)) continue;
      const model = normalizeModelName(typeof p.model === "string" ? p.model : null) ?? activeModel;
      yield usageEvent(ts, model, readUsage(p.usage));
      continue;
    }

    if (line.type === "event_msg" && p.type === "token_count") {
      const info = (p.info ?? {}) as Record<string, unknown>;
      if (sawUsageRecord || !info.total_token_usage) continue;
      const total = readUsage(info.total_token_usage);
      const isFirst = sumTotals(running) === 0;
      const reset = sumTotals(total) < sumTotals(running);
      // Forks and subagents start from their parent's total, which the parent already counted
      const added = reset || (isFirst && inheritsHistory) ? readUsage(info.last_token_usage ?? info.total_token_usage) : subtractTotals(total, running);
      running = total;
      // Written as the file is created: copied from the parent, not a reply
      if (inheritsHistory && ts - startTs < 1000) continue;
      if (sumTotals(added) === 0) continue;
      if (!ts || !isTimestampInYear(ts, ctx.year, ctx.tzOffsetMin)) continue;
      yield usageEvent(ts, activeModel, added);
      continue;
    }

    if (!ts || !isTimestampInYear(ts, ctx.year, ctx.tzOffsetMin)) continue;

    if (line.type === "response_item") {
      const itemType = p.type;
      if (itemType === "message") {
        const role = p.role;
        if (role === "user") {
          const rawText = extractUserTextFromContent(p.content);
          if (!rawText) continue;
          // Skip system/developer context injections
          if (
            rawText.startsWith("<environment_context>") &&
            rawText.endsWith("</environment_context>")
          ) {
            continue;
          }
          const cleaned = stripInjectedWrappers(rawText);
          if (!cleaned) continue;
          if (cleaned.startsWith("# AGENTS.md") || cleaned.startsWith("<permissions instructions>")) {
            continue;
          }
          yield {
            harness: "codex",
            sessionId,
            timestampMs: ts,
            role: "user",
            isSidechain,
            userText: cleaned,
            projectHash: hashProjectPath(cwd),
            rawCwd: cwd,
          };
        } else if (role === "assistant") {
          const chars = extractAssistantCharCount(p.content);
          yield {
            harness: "codex",
            sessionId,
            timestampMs: ts,
            role: "assistant",
            isSidechain,
            model: activeModel,
            provider: "openai",
            thinkingLevel: activeEffort,
            assistantCharCount: chars,
            projectHash: hashProjectPath(cwd),
            rawCwd: cwd,
          };
        }
      } else if (itemType === "function_call" || itemType === "custom_tool_call") {
        const toolName = typeof p.name === "string" ? normalizeToolName(p.name) : "other";
        yield {
          harness: "codex",
          sessionId,
          timestampMs: ts,
          role: "system_event",
          isSidechain,
          toolCalls: [toolName],
          projectHash: hashProjectPath(cwd),
          rawCwd: cwd,
        };
      }
    } else if (line.type === "event_msg") {
      const evType = p.type;
      if (evType === "turn_aborted") {
        yield {
          harness: "codex",
          sessionId,
          timestampMs: ts,
          role: "system_event",
          isSidechain,
          abortedByUser: true,
          durationMs: typeof p.duration_ms === "number" ? p.duration_ms : undefined,
          projectHash: hashProjectPath(cwd),
          rawCwd: cwd,
        };
      }
    }
  }
}
