import fsp from "node:fs/promises";
import path from "node:path";
import { normalizeModelName, type NormalizedEvent } from "@agentrecap/shared";
import { openReadOnlySqlite } from "../sqlite.js";
import {
  collectFiles,
  expandHome,
  hashProjectPath,
  isTimestampInYear,
  normalizeToolName,
  parseTimestampMs,
  pathExists,
  stripInjectedWrappers,
} from "../utils.js";
import type { DetectedSource, HarnessAdapter, ScanContext } from "./types.js";

export const opencodeAdapter: HarnessAdapter = {
  id: "opencode",
  displayName: "OpenCode",

  async detect(ctx: ScanContext): Promise<DetectedSource[]> {
    const sources: DetectedSource[] = [];
    const dbCandidates: string[] = [];

    if (process.env.OPENCODE_DB) dbCandidates.push(expandHome(process.env.OPENCODE_DB));
    if (process.env.OPENCODE_DATA) {
      dbCandidates.push(path.join(expandHome(process.env.OPENCODE_DATA), "opencode.db"));
    }
    dbCandidates.push(path.join(ctx.homeDir, ".local", "share", "opencode", "opencode.db"));
    if (process.env.LOCALAPPDATA) {
      dbCandidates.push(path.join(process.env.LOCALAPPDATA, "opencode", "opencode.db"));
    }

    const seen = new Set<string>();
    for (const p of dbCandidates) {
      if (seen.has(p)) continue;
      seen.add(p);
      if (await pathExists(p)) {
        sources.push({ path: p, kind: "sqlite" });
      }
    }

    // Legacy JSON storage fallback if no SQLite DB found
    if (sources.length === 0) {
      const legacyMsgDir = path.join(ctx.homeDir, ".local", "share", "opencode", "storage", "message");
      if (await pathExists(legacyMsgDir)) {
        const files = await collectFiles(legacyMsgDir, (_f, n) => n.endsWith(".json"), 4);
        for (const f of files) {
          sources.push({ path: f, kind: "json" });
        }
      }
    }

    return sources;
  },

  async *parse(sources: DetectedSource[], ctx: ScanContext): AsyncGenerator<NormalizedEvent> {
    for (const src of sources) {
      if (src.kind === "sqlite") {
        const db = await openReadOnlySqlite(src.path, ctx.onWarn);
        if (!db) continue;

        try {
          if (!(await db.hasTable("message"))) continue;

          const sessionDirs = new Map<string, string>();
          if (await db.hasTable("session")) {
            const sessions = await db.query<{ id: string; directory?: string }>(
              "SELECT id, directory FROM session",
            );
            for (const s of sessions) {
              if (s.id && s.directory) sessionDirs.set(s.id, s.directory);
            }
          }

          // Map parts by message_id for user text and tool names
          const textByMsg = new Map<string, string[]>();
          const toolsByMsg = new Map<string, string[]>();
          if (await db.hasTable("part")) {
            const parts = await db.query<{ message_id: string; data: string }>(
              "SELECT message_id, data FROM part",
            );
            for (const part of parts) {
              if (!part.message_id || typeof part.data !== "string") continue;
              try {
                const parsed = JSON.parse(part.data) as Record<string, unknown>;
                if (parsed.type === "text" && typeof parsed.text === "string" && parsed.text.trim()) {
                  const arr = textByMsg.get(part.message_id) ?? [];
                  arr.push(parsed.text);
                  textByMsg.set(part.message_id, arr);
                } else if (parsed.type === "tool" && typeof parsed.tool === "string") {
                  const arr = toolsByMsg.get(part.message_id) ?? [];
                  arr.push(normalizeToolName(parsed.tool));
                  toolsByMsg.set(part.message_id, arr);
                }
              } catch {
                // ignore
              }
            }
          }

          const messages = await db.query<{ id: string; session_id: string; data: string }>(
            "SELECT id, session_id, data FROM message",
          );

          for (const msg of messages) {
            if (typeof msg.data !== "string") continue;
            let data: Record<string, unknown>;
            try {
              data = JSON.parse(msg.data) as Record<string, unknown>;
            } catch {
              continue;
            }

            const timeObj = (data.time ?? {}) as Record<string, unknown>;
            const ts = parseTimestampMs(timeObj.created ?? data.created ?? data.timestamp);
            if (!ts || !isTimestampInYear(ts, ctx.year, ctx.tzOffsetMin)) continue;

            const cwd = sessionDirs.get(msg.session_id);
            const role = data.role;

            if (role === "user") {
              const rawText = (textByMsg.get(msg.id) ?? []).join("\n").trim();
              const cleaned = stripInjectedWrappers(rawText);
              if (!cleaned) continue;
              yield {
                harness: "opencode",
                sessionId: msg.session_id,
                timestampMs: ts,
                role: "user",
                userText: cleaned,
                projectHash: hashProjectPath(cwd),
                rawCwd: cwd,
              };
            } else if (role === "assistant") {
              const tokens = (data.tokens ?? {}) as Record<string, unknown>;
              const cache = (tokens.cache ?? {}) as Record<string, unknown>;
              const input = Math.max(0, Number(tokens.input ?? 0));
              const output = Math.max(0, Number(tokens.output ?? 0));
              const reasoning = Math.max(0, Number(tokens.reasoning ?? 0));
              const cacheRead = Math.max(0, Number(cache.read ?? 0));
              const cacheWrite = Math.max(0, Number(cache.write ?? 0));
              const costUsd = typeof data.cost === "number" ? data.cost : undefined;
              const textJoined = (textByMsg.get(msg.id) ?? []).join("\n");
              const tools = toolsByMsg.get(msg.id);

              yield {
                harness: "opencode",
                sessionId: msg.session_id,
                timestampMs: ts,
                role: "assistant",
                model: normalizeModelName(typeof data.modelID === "string" ? data.modelID : null) ?? undefined,
                provider: typeof data.providerID === "string" ? data.providerID : undefined,
                dedupKey: msg.id,
                assistantCharCount: textJoined.length,
                tokens:
                  input + output + cacheRead + cacheWrite + reasoning > 0
                    ? { input, output, cacheRead, cacheWrite, reasoning }
                    : undefined,
                costUsd,
                toolCalls: tools && tools.length > 0 ? tools : undefined,
                projectHash: hashProjectPath(cwd),
                rawCwd: cwd,
              };
            }
          }
        } finally {
          db.close();
        }
      } else if (src.kind === "json") {
        try {
          const raw = await fsp.readFile(src.path, "utf8");
          const data = JSON.parse(raw) as Record<string, unknown>;
          const timeObj = (data.time ?? {}) as Record<string, unknown>;
          const ts = parseTimestampMs(timeObj.created ?? data.timestamp);
          if (!ts || !isTimestampInYear(ts, ctx.year, ctx.tzOffsetMin)) continue;
          const sessionId =
            typeof data.sessionID === "string"
              ? data.sessionID
              : path.basename(path.dirname(src.path));
          if (data.role === "assistant") {
            const tokens = (data.tokens ?? {}) as Record<string, unknown>;
            const cache = (tokens.cache ?? {}) as Record<string, unknown>;
            yield {
              harness: "opencode",
              sessionId,
              timestampMs: ts,
              role: "assistant",
              model: normalizeModelName(typeof data.modelID === "string" ? data.modelID : null) ?? undefined,
              tokens: {
                input: Math.max(0, Number(tokens.input ?? 0)),
                output: Math.max(0, Number(tokens.output ?? 0)),
                cacheRead: Math.max(0, Number(cache.read ?? 0)),
                cacheWrite: Math.max(0, Number(cache.write ?? 0)),
                reasoning: Math.max(0, Number(tokens.reasoning ?? 0)),
              },
              costUsd: typeof data.cost === "number" ? data.cost : undefined,
            };
          }
        } catch {
          // ignore
        }
      }
    }
  },
};
