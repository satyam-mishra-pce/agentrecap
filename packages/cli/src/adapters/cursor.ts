import path from "node:path";
import { normalizeModelName, type NormalizedEvent } from "@agentrecap/shared";
import { openReadOnlySqlite } from "../sqlite.js";
import {
  isTimestampInYear,
  normalizeToolName,
  parseTimestampMs,
  pathExists,
  stripInjectedWrappers,
} from "../utils.js";
import type { DetectedSource, HarnessAdapter, ScanContext } from "./types.js";

function getCursorGlobalDbPaths(homeDir: string): string[] {
  const candidates = [
    path.join(homeDir, "Library", "Application Support", "Cursor", "User", "globalStorage", "state.vscdb"),
    path.join(homeDir, ".config", "Cursor", "User", "globalStorage", "state.vscdb"),
  ];
  if (process.env.APPDATA) {
    candidates.push(
      path.join(process.env.APPDATA, "Cursor", "User", "globalStorage", "state.vscdb"),
    );
  }
  return candidates;
}

function decodeBlobOrString(val: unknown): string | null {
  if (typeof val === "string") return val;
  if (val instanceof Uint8Array || Buffer.isBuffer(val)) {
    return Buffer.from(val).toString("utf8");
  }
  return null;
}

export const cursorAdapter: HarnessAdapter = {
  id: "cursor",
  displayName: "Cursor",

  async detect(ctx: ScanContext): Promise<DetectedSource[]> {
    const sources: DetectedSource[] = [];
    for (const p of getCursorGlobalDbPaths(ctx.homeDir)) {
      if (await pathExists(p)) {
        sources.push({ path: p, kind: "sqlite" });
      }
    }
    return sources;
  },

  async *parse(sources: DetectedSource[], ctx: ScanContext): AsyncGenerator<NormalizedEvent> {
    for (const src of sources) {
      const db = await openReadOnlySqlite(src.path, ctx.onWarn);
      if (!db) continue;

      try {
        let emittedAny = false;

        if (await db.hasTable("cursorDiskKV")) {
          // Strict indexed B-tree range scan (avoids scanning multi-GB agentKv:blob:* rows!)
          const rows = await db.query<{ key: string; value: unknown }>(
            "SELECT key, value FROM cursorDiskKV WHERE key >= 'bubbleId:' AND key < 'bubbleId;'",
          );

          for (const row of rows) {
            const raw = decodeBlobOrString(row.value);
            if (!raw) continue;
            let data: Record<string, unknown>;
            try {
              data = JSON.parse(raw) as Record<string, unknown>;
            } catch {
              continue;
            }

            const keyParts = String(row.key).split(":");
            const composerId = keyParts[1] || "cursor-session";
            const ts = parseTimestampMs(data.createdAt ?? data.timestamp ?? data.timingInfo);
            if (!ts || !isTimestampInYear(ts, ctx.year, ctx.tzOffsetMin)) continue;

            const bubbleType = Number(data.type);
            const rawText =
              typeof data.text === "string"
                ? data.text
                : typeof data.rawText === "string"
                  ? data.rawText
                  : "";

            if (bubbleType === 1) {
              const cleaned = stripInjectedWrappers(rawText);
              if (!cleaned) continue;
              emittedAny = true;
              yield {
                harness: "cursor",
                sessionId: composerId,
                timestampMs: ts,
                role: "user",
                userText: cleaned,
              };
            } else if (bubbleType === 2) {
              emittedAny = true;
              const modelInfo = (data.modelInfo ?? {}) as Record<string, unknown>;
              const model = normalizeModelName(
                typeof modelInfo.modelName === "string"
                  ? modelInfo.modelName
                  : typeof data.model === "string"
                    ? data.model
                    : null,
              ) ?? undefined;

              const tokenCount = (data.tokenCount ?? {}) as Record<string, unknown>;
              const exactIn = Number(tokenCount.inputTokens ?? 0);
              const exactOut = Number(tokenCount.outputTokens ?? 0);
              const hasExact = exactIn + exactOut > 0;
              const estOut = Math.ceil(rawText.length / 4);

              const tools: string[] = [];
              const toolFormer = data.toolFormerData as Record<string, unknown> | undefined;
              if (toolFormer && typeof toolFormer.name === "string") {
                tools.push(normalizeToolName(toolFormer.name));
              }

              yield {
                harness: "cursor",
                sessionId: composerId,
                timestampMs: ts,
                role: "assistant",
                model,
                assistantCharCount: rawText.length,
                tokens: hasExact
                  ? { input: Math.max(0, exactIn), output: Math.max(0, exactOut) }
                  : estOut > 0
                    ? { input: estOut * 2, output: estOut, estimated: true }
                    : undefined,
                toolCalls: tools.length > 0 ? tools : undefined,
              };
            }
          }
        }

        // Legacy fallback: ItemTable aiService.prompts
        if (!emittedAny && (await db.hasTable("ItemTable"))) {
          const rows = await db.query<{ value: unknown }>(
            "SELECT value FROM ItemTable WHERE key = 'aiService.prompts' LIMIT 1",
          );
          const raw = rows[0] ? decodeBlobOrString(rows[0].value) : null;
          if (raw) {
            try {
              const items = JSON.parse(raw) as Array<{ text?: string; timestamp?: number }>;
              if (Array.isArray(items)) {
                const defaultTs = Date.UTC(ctx.year, 5, 15, 12, 0, 0);
                for (let i = 0; i < items.length; i++) {
                  const item = items[i];
                  if (!item || typeof item.text !== "string") continue;
                  const ts = parseTimestampMs(item.timestamp) ?? defaultTs;
                  if (!isTimestampInYear(ts, ctx.year, ctx.tzOffsetMin)) continue;
                  const cleaned = stripInjectedWrappers(item.text);
                  if (!cleaned) continue;
                  yield {
                    harness: "cursor",
                    sessionId: "cursor-legacy",
                    timestampMs: ts,
                    role: "user",
                    userText: cleaned,
                  };
                }
              }
            } catch {
              // ignore malformed legacy JSON
            }
          }
        }
      } finally {
        db.close();
      }
    }
  },
};
