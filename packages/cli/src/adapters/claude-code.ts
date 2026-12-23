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

interface ClaudeLine {
  type?: string;
  timestamp?: string | number;
  sessionId?: string;
  cwd?: string;
  isSidechain?: boolean;
  requestId?: string;
  effort?: string;
  message?: {
    id?: string;
    model?: string;
    role?: string;
    content?: unknown;
    usage?: {
      input_tokens?: number;
      output_tokens?: number;
      cache_creation_input_tokens?: number;
      cache_read_input_tokens?: number;
    };
  };
}

export const claudeCodeAdapter: HarnessAdapter = {
  id: "claude_code",
  displayName: "Claude Code",

  async detect(ctx: ScanContext): Promise<DetectedSource[]> {
    const projectsDir = path.join(ctx.homeDir, ".claude", "projects");
    if (!(await pathExists(projectsDir))) return [];
    const files = await collectFiles(
      projectsDir,
      (_full, name) => name.endsWith(".jsonl"),
      4,
    );
    return files.map((f) => ({ path: f, kind: "jsonl" }));
  },

  async *parse(sources: DetectedSource[], ctx: ScanContext): AsyncGenerator<NormalizedEvent> {
    for (const src of sources) {
      const fallbackSessionId = path.basename(src.path, ".jsonl");
      const isSubagentFile = src.path.includes(`${path.sep}subagents${path.sep}`);

      // Track assistant messages by message.id to deduplicate repeated streaming usage rows
      const assistantByMsgId = new Map<
        string,
        {
          timestampMs: number;
          sessionId: string;
          isSidechain: boolean;
          model?: string;
          thinkingLevel?: string;
          input: number;
          output: number;
          cacheRead: number;
          cacheWrite: number;
          assistantChars: number;
          tools: Set<string>;
          toolList: string[];
          cwd?: string;
        }
      >();

      let anonIdx = 0;

      for await (const line of streamJsonl<ClaudeLine>(src.path)) {
        const ts = parseTimestampMs(line.timestamp);
        if (!ts || !isTimestampInYear(ts, ctx.year, ctx.tzOffsetMin)) continue;

        const sessionId = line.sessionId || fallbackSessionId;
        const isSidechain = Boolean(line.isSidechain || isSubagentFile);
        const cwd = typeof line.cwd === "string" ? line.cwd : undefined;

        if (line.type === "user" && line.message) {
          const content = line.message.content;
          // Count tool errors on tool_result blocks without counting them as human prompts
          if (Array.isArray(content)) {
            let toolErrors = 0;
            let hasRealText = false;
            for (const block of content) {
              if (!block || typeof block !== "object") continue;
              const b = block as Record<string, unknown>;
              if (b.type === "tool_result") {
                if (b.is_error === true) toolErrors++;
              } else if (b.type === "text" && typeof b.text === "string" && b.text.trim()) {
                hasRealText = true;
              }
            }
            if (!hasRealText) {
              if (toolErrors > 0) {
                yield {
                  harness: "claude_code",
                  sessionId,
                  timestampMs: ts,
                  role: "system_event",
                  isSidechain,
                  toolErrors,
                  projectHash: hashProjectPath(cwd),
                  rawCwd: cwd,
                };
              }
              continue;
            }
          }

          const rawText = extractUserTextFromContent(content);
          if (!rawText) continue;
          const cleanText = stripInjectedWrappers(rawText);
          if (!cleanText) continue;

          yield {
            harness: "claude_code",
            sessionId,
            timestampMs: ts,
            role: "user",
            isSidechain,
            userText: cleanText,
            projectHash: hashProjectPath(cwd),
            rawCwd: cwd,
          };
        } else if (line.type === "assistant" && line.message) {
          const msg = line.message;
          const model = normalizeModelName(msg.model) ?? undefined;
          const dedupId = msg.id || line.requestId || `anon_${anonIdx++}`;
          const usage = msg.usage;
          const input = Math.max(0, Number(usage?.input_tokens ?? 0));
          const output = Math.max(0, Number(usage?.output_tokens ?? 0));
          const cacheRead = Math.max(0, Number(usage?.cache_read_input_tokens ?? 0));
          const cacheWrite = Math.max(0, Number(usage?.cache_creation_input_tokens ?? 0));
          const chars = extractAssistantCharCount(msg.content);

          const toolsFound: string[] = [];
          if (Array.isArray(msg.content)) {
            for (const block of msg.content) {
              if (block && typeof block === "object") {
                const b = block as Record<string, unknown>;
                if (b.type === "tool_use" && typeof b.name === "string") {
                  toolsFound.push(normalizeToolName(b.name));
                }
              }
            }
          }

          const existing = assistantByMsgId.get(dedupId);
          if (!existing) {
            assistantByMsgId.set(dedupId, {
              timestampMs: ts,
              sessionId,
              isSidechain,
              model,
              thinkingLevel: typeof line.effort === "string" ? line.effort : undefined,
              input,
              output,
              cacheRead,
              cacheWrite,
              assistantChars: chars,
              tools: new Set(toolsFound),
              toolList: [...toolsFound],
              cwd,
            });
          } else {
            // Keep max token usage across repeated streaming snapshots of the same message.id
            existing.input = Math.max(existing.input, input);
            existing.output = Math.max(existing.output, output);
            existing.cacheRead = Math.max(existing.cacheRead, cacheRead);
            existing.cacheWrite = Math.max(existing.cacheWrite, cacheWrite);
            existing.assistantChars = Math.max(existing.assistantChars, chars);
            if (!existing.model && model) existing.model = model;
            for (const t of toolsFound) existing.toolList.push(t);
          }
        }
      }

      for (const [dedupKey, rec] of assistantByMsgId.entries()) {
        yield {
          harness: "claude_code",
          sessionId: rec.sessionId,
          timestampMs: rec.timestampMs,
          role: "assistant",
          isSidechain: rec.isSidechain,
          model: rec.model,
          provider: "anthropic",
          thinkingLevel: rec.thinkingLevel,
          dedupKey,
          assistantCharCount: rec.assistantChars,
          tokens: {
            input: rec.input,
            output: rec.output,
            cacheRead: rec.cacheRead,
            cacheWrite: rec.cacheWrite,
          },
          toolCalls: rec.toolList.length > 0 ? rec.toolList : undefined,
          projectHash: hashProjectPath(rec.cwd),
          rawCwd: rec.cwd,
        };
      }
    }
  },
};
