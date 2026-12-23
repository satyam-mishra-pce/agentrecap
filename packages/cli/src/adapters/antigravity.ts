import fsp from "node:fs/promises";
import path from "node:path";
import { normalizeModelName, type NormalizedEvent } from "@agentrecap/shared";
import {
  isTimestampInYear,
  normalizeToolName,
  parseTimestampMs,
  pathExists,
  streamJsonl,
  stripInjectedWrappers,
} from "../utils.js";
import type { DetectedSource, HarnessAdapter, ScanContext } from "./types.js";

interface AntigravityLine {
  type?: string;
  content?: unknown;
  text?: string;
  created_at?: string | number;
  timestamp?: string | number;
  source?: string;
  model?: string;
  input_tokens?: number;
  output_tokens?: number;
  cache_read_tokens?: number;
  reasoning_tokens?: number;
  step_index?: number;
  tool_calls?: Array<{ name?: string; tool_name?: string }>;
}

export const antigravityAdapter: HarnessAdapter = {
  id: "antigravity",
  displayName: "Antigravity",

  async detect(ctx: ScanContext): Promise<DetectedSource[]> {
    const brainDir = path.join(ctx.homeDir, ".gemini", "antigravity", "brain");
    if (!(await pathExists(brainDir))) return [];

    let entries: string[];
    try {
      entries = await fsp.readdir(brainDir);
    } catch {
      return [];
    }

    const sources: DetectedSource[] = [];
    for (const convId of entries) {
      const logsDir = path.join(brainDir, convId, ".system_generated", "logs");
      const compact = path.join(logsDir, "transcript.jsonl");
      if (await pathExists(compact)) {
        sources.push({ path: compact, kind: "jsonl", extra: { sessionId: convId } });
        continue;
      }
      const full = path.join(logsDir, "transcript_full.jsonl");
      if (await pathExists(full)) {
        sources.push({ path: full, kind: "jsonl", extra: { sessionId: convId } });
      }
    }
    return sources;
  },

  async *parse(sources: DetectedSource[], ctx: ScanContext): AsyncGenerator<NormalizedEvent> {
    for (const src of sources) {
      const sessionId =
        typeof src.extra?.sessionId === "string"
          ? src.extra.sessionId
          : path.basename(path.dirname(path.dirname(path.dirname(src.path))));

      for await (const line of streamJsonl<AntigravityLine>(src.path)) {
        const ts = parseTimestampMs(line.created_at ?? line.timestamp);
        if (!ts || !isTimestampInYear(ts, ctx.year, ctx.tzOffsetMin)) continue;

        if (line.type === "USER_INPUT") {
          const source = typeof line.source === "string" ? line.source.toLowerCase() : "user";
          if (source && source !== "user" && source !== "human" && source !== "chat" && source !== "interactive") {
            // Skip automated cron/system wakeups
            if (source.includes("system") || source.includes("timer") || source.includes("agent")) {
              continue;
            }
          }
          const raw =
            typeof line.content === "string"
              ? line.content
              : typeof line.text === "string"
                ? line.text
                : "";
          const cleaned = stripInjectedWrappers(raw);
          if (!cleaned) continue;

          yield {
            harness: "antigravity",
            sessionId,
            timestampMs: ts,
            role: "user",
            userText: cleaned,
          };
        } else if (line.type === "PLANNER_RESPONSE") {
          const model = normalizeModelName(line.model) ?? undefined;
          const input = Math.max(0, Number(line.input_tokens ?? 0));
          const output = Math.max(0, Number(line.output_tokens ?? 0));
          const cacheRead = Math.max(0, Number(line.cache_read_tokens ?? 0));
          const reasoning = Math.max(0, Number(line.reasoning_tokens ?? 0));

          const tools: string[] = [];
          if (Array.isArray(line.tool_calls)) {
            for (const tc of line.tool_calls) {
              const name = tc?.name ?? tc?.tool_name;
              if (typeof name === "string" && name) {
                tools.push(normalizeToolName(name));
              }
            }
          }

          const assistantChars =
            typeof line.content === "string"
              ? line.content.length
              : typeof line.text === "string"
                ? line.text.length
                : Math.round(output * 4);

          yield {
            harness: "antigravity",
            sessionId,
            timestampMs: ts,
            role: "assistant",
            model,
            provider: "google",
            dedupKey:
              typeof line.step_index === "number" ? `${sessionId}:${line.step_index}` : undefined,
            assistantCharCount: assistantChars,
            tokens:
              input + output + cacheRead > 0
                ? { input, output, cacheRead, reasoning }
                : undefined,
            toolCalls: tools.length > 0 ? tools : undefined,
          };
        }
      }
    }
  },
};
