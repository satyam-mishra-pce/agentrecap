import path from "node:path";
import { normalizeModelName, type NormalizedEvent } from "@agentrecap/shared";
import {
  collectFiles,
  extractAssistantCharCount,
  extractUserTextFromContent,
  hashProjectPath,
  isTimestampInYear,
  normalizeToolName,
  parseTimestampMs,
  pathExists,
  streamJsonl,
  stripInjectedWrappers,
} from "../utils.js";
import type { DetectedSource, HarnessAdapter, ScanContext } from "./types.js";

interface CodexLine {
  type?: string;
  timestamp?: string | number;
  payload?: Record<string, unknown>;
}

export const codexAdapter: HarnessAdapter = {
  id: "codex",
  displayName: "OpenAI Codex",

  async detect(ctx: ScanContext): Promise<DetectedSource[]> {
    const sessionsDir = path.join(ctx.homeDir, ".codex", "sessions");
    if (!(await pathExists(sessionsDir))) return [];
    const files = await collectFiles(
      sessionsDir,
      (_full, name) => name.endsWith(".jsonl") && name.startsWith("rollout-"),
      5,
    );
    return files.map((f) => ({ path: f, kind: "jsonl" }));
  },

  async *parse(sources: DetectedSource[], ctx: ScanContext): AsyncGenerator<NormalizedEvent> {
    for (const src of sources) {
      let sessionId = path.basename(src.path, ".jsonl");
      let cwd: string | undefined;
      let activeModel: string | undefined;
      let activeEffort: string | undefined;
      let isSidechain = false;
      let lastTs = 0;

      // Dedup token_usage_record by response_id; fallback to final token_count ONLY if 0 usage records
      const usageByResponseId = new Map<
        string,
        {
          ts: number;
          model?: string;
          input: number;
          output: number;
          cacheRead: number;
          cacheWrite: number;
          reasoning: number;
        }
      >();
      let fallbackTokenCount: {
        ts: number;
        model?: string;
        input: number;
        output: number;
        cacheRead: number;
        reasoning: number;
      } | null = null;

      let anonRespIdx = 0;

      for await (const line of streamJsonl<CodexLine>(src.path)) {
        const p = line.payload ?? {};
        const ts = parseTimestampMs(line.timestamp ?? p.timestamp) ?? lastTs;
        if (ts) lastTs = ts;

        if (line.type === "session_meta") {
          if (typeof p.id === "string") sessionId = p.id;
          else if (typeof p.session_id === "string") sessionId = p.session_id;
          if (typeof p.cwd === "string") cwd = p.cwd;
          if (typeof p.parent_thread_id === "string" && p.parent_thread_id.length > 0) {
            isSidechain = true;
          }
          continue;
        }

        if (line.type === "turn_context") {
          const m = normalizeModelName(typeof p.model === "string" ? p.model : null);
          if (m) activeModel = m;
          if (typeof p.effort === "string") activeEffort = p.effort;
          if (typeof p.cwd === "string") cwd = p.cwd;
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
        } else if (line.type === "token_usage_record") {
          const usage = (p.usage ?? {}) as Record<string, unknown>;
          const responseId =
            typeof p.response_id === "string" ? p.response_id : `resp_${anonRespIdx++}`;
          const m = normalizeModelName(typeof p.model === "string" ? p.model : null) ?? activeModel;
          const cached = Math.max(0, Number(usage.cached_input_tokens ?? 0));
          const rawInput = Math.max(0, Number(usage.input_tokens ?? 0));
          // OpenAI reports input_tokens inclusive of cached_input_tokens
          const uncachedInput = Math.max(0, rawInput - cached);
          const output = Math.max(0, Number(usage.output_tokens ?? 0));
          const reasoning = Math.max(0, Number(usage.reasoning_output_tokens ?? 0));
          const cacheWrite = Math.max(0, Number(usage.cache_write_input_tokens ?? 0));

          usageByResponseId.set(responseId, {
            ts,
            model: m,
            input: uncachedInput,
            output,
            cacheRead: cached,
            cacheWrite,
            reasoning,
          });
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
          } else if (evType === "token_count") {
            const info = (p.info ?? {}) as Record<string, unknown>;
            const tot = (info.total_token_usage ?? {}) as Record<string, unknown>;
            const rawInput = Math.max(0, Number(tot.input_tokens ?? 0));
            const cached = Math.max(0, Number(tot.cached_input_tokens ?? 0));
            const output = Math.max(0, Number(tot.output_tokens ?? 0));
            const reasoning = Math.max(0, Number(tot.reasoning_output_tokens ?? 0));
            if (rawInput + output > 0) {
              fallbackTokenCount = {
                ts,
                model: activeModel,
                input: Math.max(0, rawInput - cached),
                output,
                cacheRead: cached,
                reasoning,
              };
            }
          }
        }
      }

      if (usageByResponseId.size > 0) {
        for (const [respId, u] of usageByResponseId.entries()) {
          yield {
            harness: "codex",
            sessionId,
            timestampMs: u.ts,
            role: "assistant",
            isSidechain,
            model: u.model,
            provider: "openai",
            dedupKey: respId,
            tokens: {
              input: u.input,
              output: u.output,
              cacheRead: u.cacheRead,
              cacheWrite: u.cacheWrite,
              reasoning: u.reasoning,
            },
            projectHash: hashProjectPath(cwd),
            rawCwd: cwd,
          };
        }
      } else if (fallbackTokenCount && isTimestampInYear(fallbackTokenCount.ts, ctx.year, ctx.tzOffsetMin)) {
        yield {
          harness: "codex",
          sessionId,
          timestampMs: fallbackTokenCount.ts,
          role: "assistant",
          isSidechain,
          model: fallbackTokenCount.model,
          provider: "openai",
          dedupKey: `fallback_${sessionId}`,
          tokens: {
            input: fallbackTokenCount.input,
            output: fallbackTokenCount.output,
            cacheRead: fallbackTokenCount.cacheRead,
            reasoning: fallbackTokenCount.reasoning,
          },
          projectHash: hashProjectPath(cwd),
          rawCwd: cwd,
        };
      }
    }
  },
};
