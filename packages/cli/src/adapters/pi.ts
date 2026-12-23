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
  stripInjectedWrappers,
} from "../utils.js";
import type { DetectedSource, HarnessAdapter, ScanContext } from "./types.js";

interface PiLine {
  type?: string;
  id?: string;
  cwd?: string;
  timestamp?: string | number;
  modelId?: string;
  provider?: string;
  thinkingLevel?: string;
  message?: {
    role?: string;
    content?: unknown;
    model?: string;
    provider?: string;
    thinkingLevel?: string;
    durationMs?: number;
    stopReason?: string;
    isError?: boolean;
    usage?: {
      input?: number;
      output?: number;
      cacheRead?: number;
      cacheWrite?: number;
      cacheWrite1h?: number;
      reasoning?: number;
      cost?: {
        total?: number;
        totalFromProvider?: number;
      };
    };
  };
}

export const piAdapter: HarnessAdapter = {
  id: "pi",
  displayName: "Pi Coding Agent",

  async detect(ctx: ScanContext): Promise<DetectedSource[]> {
    const agentDir = process.env.PI_CODING_AGENT_DIR
      ? expandHome(process.env.PI_CODING_AGENT_DIR)
      : path.join(ctx.homeDir, ".pi", "agent");
    const sessionRoot = process.env.PI_CODING_AGENT_SESSION_DIR
      ? expandHome(process.env.PI_CODING_AGENT_SESSION_DIR)
      : path.join(agentDir, "sessions");

    if (!(await pathExists(sessionRoot))) return [];
    const files = await collectFiles(
      sessionRoot,
      (_full, name) => name.endsWith(".jsonl"),
      4,
    );
    return files.map((f) => ({ path: f, kind: "jsonl" }));
  },

  async *parse(sources: DetectedSource[], ctx: ScanContext): AsyncGenerator<NormalizedEvent> {
    for (const src of sources) {
      let sessionId = path.basename(src.path, ".jsonl");
      let cwd: string | undefined;
      let activeModel: string | undefined;
      let activeProvider: string | undefined;
      let activeThinking: string | undefined;

      for await (const line of streamJsonl<PiLine>(src.path)) {
        if (line.type === "session") {
          if (typeof line.id === "string") sessionId = line.id;
          if (typeof line.cwd === "string") cwd = line.cwd;
          continue;
        }
        if (line.type === "model_change") {
          const m = normalizeModelName(line.modelId);
          if (m) activeModel = m;
          if (typeof line.provider === "string") activeProvider = line.provider;
          continue;
        }
        if (line.type === "thinking_level_change") {
          if (typeof line.thinkingLevel === "string") activeThinking = line.thinkingLevel;
          continue;
        }

        const ts = parseTimestampMs(line.timestamp);
        if (!ts || !isTimestampInYear(ts, ctx.year, ctx.tzOffsetMin)) continue;

        if (line.type === "message" && line.message) {
          const msg = line.message;
          if (msg.role === "user") {
            const raw = extractUserTextFromContent(msg.content);
            if (!raw) continue;
            const cleaned = stripInjectedWrappers(raw);
            if (!cleaned) continue;
            yield {
              harness: "pi",
              sessionId,
              timestampMs: ts,
              role: "user",
              userText: cleaned,
              projectHash: hashProjectPath(cwd),
              rawCwd: cwd,
            };
          } else if (msg.role === "assistant") {
            const model = normalizeModelName(msg.model) ?? activeModel;
            const provider = msg.provider ?? activeProvider;
            const usage = msg.usage;
            const tools: string[] = [];
            if (Array.isArray(msg.content)) {
              for (const block of msg.content) {
                if (block && typeof block === "object") {
                  const b = block as Record<string, unknown>;
                  if (
                    (b.type === "toolCall" || b.type === "tool_use") &&
                    typeof b.name === "string"
                  ) {
                    tools.push(normalizeToolName(b.name));
                  }
                }
              }
            }

            const costUsd =
              typeof usage?.cost?.totalFromProvider === "number"
                ? usage.cost.totalFromProvider
                : typeof usage?.cost?.total === "number"
                  ? usage.cost.total
                  : undefined;

            yield {
              harness: "pi",
              sessionId,
              timestampMs: ts,
              role: "assistant",
              model,
              provider,
              thinkingLevel: msg.thinkingLevel ?? activeThinking,
              assistantCharCount: extractAssistantCharCount(msg.content),
              durationMs: typeof msg.durationMs === "number" ? msg.durationMs : undefined,
              abortedByUser: msg.stopReason === "aborted" || msg.stopReason === "cancelled",
              tokens: usage
                ? {
                    input: Math.max(0, Number(usage.input ?? 0)),
                    output: Math.max(0, Number(usage.output ?? 0)),
                    cacheRead: Math.max(0, Number(usage.cacheRead ?? 0)),
                    cacheWrite: Math.max(
                      0,
                      Number(usage.cacheWrite ?? 0) + Number(usage.cacheWrite1h ?? 0),
                    ),
                    reasoning: Math.max(0, Number(usage.reasoning ?? 0)),
                  }
                : undefined,
              costUsd: typeof costUsd === "number" && Number.isFinite(costUsd) ? costUsd : undefined,
              toolCalls: tools.length > 0 ? tools : undefined,
              projectHash: hashProjectPath(cwd),
              rawCwd: cwd,
            };
          } else if (msg.role === "toolResult" && msg.isError) {
            yield {
              harness: "pi",
              sessionId,
              timestampMs: ts,
              role: "system_event",
              toolErrors: 1,
              projectHash: hashProjectPath(cwd),
              rawCwd: cwd,
            };
          }
        }
      }
    }
  },
};
