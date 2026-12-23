import fsp from "node:fs/promises";
import path from "node:path";
import { normalizeModelName, type NormalizedEvent } from "@agentrecap/shared";
import { openReadOnlySqlite } from "../sqlite.js";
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
  statSafe,
  streamJsonl,
  stripInjectedWrappers,
} from "../utils.js";
import type { DetectedSource, HarnessAdapter, ScanContext } from "./types.js";

// ---------------------------------------------------------------------------
// 1. Pi Durable (@earendil-works/pi-durable)
// ---------------------------------------------------------------------------
export const piDurableAdapter: HarnessAdapter = {
  id: "pi_durable",
  displayName: "Pi Durable",

  async detect(ctx: ScanContext): Promise<DetectedSource[]> {
    const candidates = new Set<string>();
    for (const p of ctx.piDurableDbs) candidates.add(expandHome(p));
    if (process.env.PI_DURABLE_DB) candidates.add(expandHome(process.env.PI_DURABLE_DB));

    const autoDirs = [
      path.join(ctx.homeDir, ".pi-durable"),
      path.join(ctx.homeDir, ".local", "share", "pi-durable"),
      path.join(ctx.homeDir, ".pi"),
    ];
    for (const dir of autoDirs) {
      if (!(await pathExists(dir))) continue;
      const dbs = await collectFiles(
        dir,
        (_f, n) => n.endsWith(".sqlite") || n.endsWith(".sqlite3") || n.endsWith(".db"),
        2,
      );
      for (const d of dbs) candidates.add(d);
    }

    const verified: DetectedSource[] = [];
    for (const dbPath of candidates) {
      if (!(await pathExists(dbPath))) continue;
      const db = await openReadOnlySqlite(dbPath, ctx.onWarn);
      if (!db) continue;
      try {
        const hasMeta = await db.hasTable("%durable_metadata");
        const hasEntries = await db.hasTable("%entries");
        if (hasMeta && hasEntries) {
          verified.push({ path: dbPath, kind: "sqlite" });
        }
      } finally {
        db.close();
      }
    }
    return verified;
  },

  async *parse(sources: DetectedSource[], ctx: ScanContext): AsyncGenerator<NormalizedEvent> {
    for (const src of sources) {
      const db = await openReadOnlySqlite(src.path, ctx.onWarn);
      if (!db) continue;
      try {
        const tables = await db.query<{ name: string }>(
          "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%entries' LIMIT 1",
        );
        const entriesTable = tables[0]?.name;
        if (!entriesTable || !/^[A-Za-z0-9_]+$/.test(entriesTable)) continue;

        const rows = await db.query<{ conversation_id: string; record: string }>(
          `SELECT conversation_id, record FROM "${entriesTable}" ORDER BY conversation_id, id ASC`,
        );

        for (const row of rows) {
          if (typeof row.record !== "string") continue;
          let rec: Record<string, unknown>;
          try {
            rec = JSON.parse(row.record) as Record<string, unknown>;
          } catch {
            continue;
          }
          const kind = typeof rec.kind === "string" ? rec.kind : "";
          const modelArr = Array.isArray(rec.model) ? rec.model : [];
          const msg = (modelArr[0] ?? rec.message ?? {}) as Record<string, unknown>;
          const ts = parseTimestampMs(msg.timestamp ?? rec.timestamp ?? rec.createdAt);
          if (!ts || !isTimestampInYear(ts, ctx.year, ctx.tzOffsetMin)) continue;

          if (kind === "pi.user" || msg.role === "user") {
            const raw = extractUserTextFromContent(msg.content);
            if (!raw) continue;
            const cleaned = stripInjectedWrappers(raw);
            if (!cleaned || cleaned.startsWith("[cron]") || cleaned.startsWith("[routine]")) continue;
            yield {
              harness: "pi_durable",
              sessionId: String(row.conversation_id),
              timestampMs: ts,
              role: "user",
              userText: cleaned,
            };
          } else if (kind === "pi.assistant" || msg.role === "assistant") {
            const usage = (msg.usage ?? {}) as Record<string, unknown>;
            const costObj = (usage.cost ?? {}) as Record<string, unknown>;
            const costUsd =
              typeof costObj.totalFromProvider === "number"
                ? costObj.totalFromProvider
                : typeof costObj.total === "number"
                  ? costObj.total
                  : undefined;

            yield {
              harness: "pi_durable",
              sessionId: String(row.conversation_id),
              timestampMs: ts,
              role: "assistant",
              model: normalizeModelName(typeof msg.model === "string" ? msg.model : null) ?? undefined,
              provider: typeof msg.provider === "string" ? msg.provider : undefined,
              assistantCharCount: extractAssistantCharCount(msg.content),
              tokens:
                Number(usage.input ?? 0) + Number(usage.output ?? 0) > 0
                  ? {
                      input: Math.max(0, Number(usage.input ?? 0)),
                      output: Math.max(0, Number(usage.output ?? 0)),
                      cacheRead: Math.max(0, Number(usage.cacheRead ?? 0)),
                      cacheWrite: Math.max(0, Number(usage.cacheWrite ?? 0)),
                      reasoning: Math.max(0, Number(usage.reasoning ?? 0)),
                    }
                  : undefined,
              costUsd,
            };
          } else if (kind === "pi.tool-result" && msg.isError === true) {
            yield {
              harness: "pi_durable",
              sessionId: String(row.conversation_id),
              timestampMs: ts,
              role: "system_event",
              toolErrors: 1,
            };
          }
        }
      } finally {
        db.close();
      }
    }
  },
};

// ---------------------------------------------------------------------------
// 2. Gemini CLI
// ---------------------------------------------------------------------------
export const geminiCliAdapter: HarnessAdapter = {
  id: "gemini_cli",
  displayName: "Gemini CLI",

  async detect(ctx: ScanContext): Promise<DetectedSource[]> {
    const sources: DetectedSource[] = [];
    const dirs = [
      path.join(ctx.homeDir, ".gemini", "tmp"),
      path.join(ctx.homeDir, ".config", "gemini-cli", "sessions"),
    ];
    for (const d of dirs) {
      if (!(await pathExists(d))) continue;
      const files = await collectFiles(
        d,
        (full, name) =>
          (name.endsWith(".json") || name.endsWith(".jsonl")) &&
          (full.includes(`${path.sep}chats${path.sep}`) || full.includes(`${path.sep}sessions${path.sep}`)),
        4,
      );
      for (const f of files) {
        sources.push({ path: f, kind: f.endsWith(".jsonl") ? "jsonl" : "json" });
      }
    }
    return sources;
  },

  async *parse(sources: DetectedSource[], ctx: ScanContext): AsyncGenerator<NormalizedEvent> {
    for (const src of sources) {
      try {
        const raw = await fsp.readFile(src.path, "utf8");
        const data = JSON.parse(raw) as Record<string, unknown>;
        const sessionId = typeof data.sessionId === "string" ? data.sessionId : path.basename(src.path);
        const messages = Array.isArray(data.messages) ? data.messages : [];
        for (const m of messages) {
          if (!m || typeof m !== "object") continue;
          const msg = m as Record<string, unknown>;
          const ts = parseTimestampMs(msg.timestamp ?? data.startTime);
          if (!ts || !isTimestampInYear(ts, ctx.year, ctx.tzOffsetMin)) continue;
          const role = msg.type === "user" || msg.role === "user" ? "user" : "assistant";
          if (role === "user") {
            const text = extractUserTextFromContent(msg.content);
            if (!text) continue;
            const cleaned = stripInjectedWrappers(text);
            if (!cleaned) continue;
            yield { harness: "gemini_cli", sessionId, timestampMs: ts, role: "user", userText: cleaned };
          } else {
            const tokens = (msg.tokens ?? {}) as Record<string, unknown>;
            const input = Math.max(0, Number(tokens.input ?? tokens.promptTokenCount ?? 0));
            const output = Math.max(0, Number(tokens.output ?? tokens.candidatesTokenCount ?? 0));
            const cacheRead = Math.max(0, Number(tokens.cached ?? tokens.cachedContentTokenCount ?? 0));
            const reasoning = Math.max(0, Number(tokens.thoughts ?? tokens.thoughtsTokenCount ?? 0));
            yield {
              harness: "gemini_cli",
              sessionId,
              timestampMs: ts,
              role: "assistant",
              model: normalizeModelName(typeof msg.model === "string" ? msg.model : null) ?? undefined,
              provider: "google",
              assistantCharCount: extractAssistantCharCount(msg.content),
              tokens:
                input + output + cacheRead > 0
                  ? { input, output, cacheRead, reasoning }
                  : undefined,
            };
          }
        }
      } catch {
        // ignore
      }
    }
  },
};

// ---------------------------------------------------------------------------
// 3. Hermes Agent
// ---------------------------------------------------------------------------
export const hermesAdapter: HarnessAdapter = {
  id: "hermes",
  displayName: "Hermes Agent",

  async detect(ctx: ScanContext): Promise<DetectedSource[]> {
    const hermesHome = process.env.HERMES_HOME
      ? expandHome(process.env.HERMES_HOME)
      : path.join(ctx.homeDir, ".hermes");
    const dbPath = path.join(hermesHome, "state.db");
    if (await pathExists(dbPath)) {
      return [{ path: dbPath, kind: "sqlite" }];
    }
    return [];
  },

  async *parse(sources: DetectedSource[], ctx: ScanContext): AsyncGenerator<NormalizedEvent> {
    for (const src of sources) {
      const db = await openReadOnlySqlite(src.path, ctx.onWarn);
      if (!db) continue;
      try {
        if (!(await db.hasTable("messages"))) continue;
        const rows = await db.query<Record<string, unknown>>(
          "SELECT session_id, role, content, timestamp, model FROM messages",
        );
        for (const r of rows) {
          const ts = parseTimestampMs(r.timestamp);
          if (!ts || !isTimestampInYear(ts, ctx.year, ctx.tzOffsetMin)) continue;
          const sid = String(r.session_id ?? "hermes");
          const content = typeof r.content === "string" ? r.content : "";
          if (r.role === "user") {
            const cleaned = stripInjectedWrappers(content);
            if (!cleaned) continue;
            yield { harness: "hermes", sessionId: sid, timestampMs: ts, role: "user", userText: cleaned };
          } else if (r.role === "assistant") {
            const estOut = Math.ceil(content.length / 4);
            yield {
              harness: "hermes",
              sessionId: sid,
              timestampMs: ts,
              role: "assistant",
              model: normalizeModelName(typeof r.model === "string" ? r.model : null) ?? undefined,
              assistantCharCount: content.length,
              tokens: estOut > 0 ? { input: estOut * 2, output: estOut, estimated: true } : undefined,
            };
          }
        }
      } catch {
        // ignore schema differences
      } finally {
        db.close();
      }
    }
  },
};

// ---------------------------------------------------------------------------
// 4 & 5. Cline & Roo Code (shared VS Code globalStorage tasks schema)
// ---------------------------------------------------------------------------
function makeClineLikeAdapter(
  id: "cline" | "roo_code",
  displayName: string,
  extId: string,
): HarnessAdapter {
  return {
    id,
    displayName,

    async detect(ctx: ScanContext): Promise<DetectedSource[]> {
      const roots = [
        path.join(ctx.homeDir, "Library", "Application Support", "Code", "User", "globalStorage", extId, "tasks"),
        path.join(ctx.homeDir, ".config", "Code", "User", "globalStorage", extId, "tasks"),
      ];
      if (process.env.APPDATA) {
        roots.push(path.join(process.env.APPDATA, "Code", "User", "globalStorage", extId, "tasks"));
      }
      if (id === "cline") {
        roots.push(path.join(ctx.homeDir, ".cline", "data", "tasks"));
      }

      const sources: DetectedSource[] = [];
      for (const root of roots) {
        if (!(await pathExists(root))) continue;
        let taskDirs: string[];
        try {
          taskDirs = await fsp.readdir(root);
        } catch {
          continue;
        }
        for (const taskId of taskDirs) {
          const uiFile = path.join(root, taskId, "ui_messages.json");
          if (await pathExists(uiFile)) {
            sources.push({ path: uiFile, kind: "json", extra: { taskId } });
          }
        }
      }
      return sources;
    },

    async *parse(sources: DetectedSource[], ctx: ScanContext): AsyncGenerator<NormalizedEvent> {
      for (const src of sources) {
        const sessionId = typeof src.extra?.taskId === "string" ? src.extra.taskId : path.basename(path.dirname(src.path));
        try {
          const raw = await fsp.readFile(src.path, "utf8");
          const msgs = JSON.parse(raw) as Array<Record<string, unknown>>;
          if (!Array.isArray(msgs)) continue;

          for (const m of msgs) {
            const ts = parseTimestampMs(m.ts ?? m.timestamp);
            if (!ts || !isTimestampInYear(ts, ctx.year, ctx.tzOffsetMin)) continue;

            if (m.say === "user_feedback" || m.say === "task") {
              const text = typeof m.text === "string" ? stripInjectedWrappers(m.text) : "";
              if (!text) continue;
              yield { harness: id, sessionId, timestampMs: ts, role: "user", userText: text };
            } else if (m.say === "api_req_started" && typeof m.text === "string") {
              try {
                const info = JSON.parse(m.text) as Record<string, unknown>;
                const input = Math.max(0, Number(info.tokensIn ?? 0));
                const output = Math.max(0, Number(info.tokensOut ?? 0));
                const cacheRead = Math.max(0, Number(info.cacheReads ?? 0));
                const cacheWrite = Math.max(0, Number(info.cacheWrites ?? 0));
                const costUsd = typeof info.cost === "number" ? info.cost : undefined;
                yield {
                  harness: id,
                  sessionId,
                  timestampMs: ts,
                  role: "assistant",
                  tokens: { input, output, cacheRead, cacheWrite },
                  costUsd,
                };
              } catch {
                // ignore
              }
            }
          }
        } catch {
          // ignore
        }
      }
    },
  };
}

export const clineAdapter = makeClineLikeAdapter("cline", "Cline", "saoudrizwan.claude-dev");
export const rooCodeAdapter = makeClineLikeAdapter("roo_code", "Roo Code", "rooveterinaryinc.roo-cline");

// ---------------------------------------------------------------------------
// 6. Goose
// ---------------------------------------------------------------------------
export const gooseAdapter: HarnessAdapter = {
  id: "goose",
  displayName: "Goose",

  async detect(ctx: ScanContext): Promise<DetectedSource[]> {
    const sources: DetectedSource[] = [];
    const dbPaths = [
      path.join(ctx.homeDir, ".local", "share", "goose", "sessions", "sessions.db"),
    ];
    if (process.env.APPDATA) {
      dbPaths.push(path.join(process.env.APPDATA, "Block", "goose", "data", "sessions", "sessions.db"));
    }
    for (const p of dbPaths) {
      if (await pathExists(p)) sources.push({ path: p, kind: "sqlite" });
    }
    const legacyDir = path.join(ctx.homeDir, ".local", "share", "goose", "sessions");
    if (sources.length === 0 && (await pathExists(legacyDir))) {
      const files = await collectFiles(legacyDir, (_f, n) => n.endsWith(".jsonl"), 2);
      for (const f of files) sources.push({ path: f, kind: "jsonl" });
    }
    return sources;
  },

  async *parse(sources: DetectedSource[], ctx: ScanContext): AsyncGenerator<NormalizedEvent> {
    for (const src of sources) {
      if (src.kind === "sqlite") {
        const db = await openReadOnlySqlite(src.path, ctx.onWarn);
        if (!db) continue;
        try {
          if (!(await db.hasTable("messages"))) continue;
          const rows = await db.query<Record<string, unknown>>(
            "SELECT session_id, role, content_json, created_timestamp FROM messages",
          );
          for (const r of rows) {
            const ts = parseTimestampMs(r.created_timestamp);
            if (!ts || !isTimestampInYear(ts, ctx.year, ctx.tzOffsetMin)) continue;
            const sid = String(r.session_id ?? "goose");
            let parsedContent: unknown = r.content_json;
            if (typeof parsedContent === "string") {
              try {
                parsedContent = JSON.parse(parsedContent);
              } catch {
                // keep as string
              }
            }
            if (r.role === "user") {
              const txt = extractUserTextFromContent(parsedContent);
              if (!txt) continue;
              yield { harness: "goose", sessionId: sid, timestampMs: ts, role: "user", userText: stripInjectedWrappers(txt) };
            } else if (r.role === "assistant") {
              const chars = extractAssistantCharCount(parsedContent);
              const estOut = Math.ceil(chars / 4);
              yield {
                harness: "goose",
                sessionId: sid,
                timestampMs: ts,
                role: "assistant",
                assistantCharCount: chars,
                tokens: estOut > 0 ? { input: estOut * 2, output: estOut, estimated: true } : undefined,
              };
            }
          }
        } catch {
          // ignore
        } finally {
          db.close();
        }
      } else {
        const sid = path.basename(src.path, ".jsonl");
        for await (const line of streamJsonl<Record<string, unknown>>(src.path)) {
          const ts = parseTimestampMs(line.created ?? line.timestamp);
          if (!ts || !isTimestampInYear(ts, ctx.year, ctx.tzOffsetMin)) continue;
          if (line.role === "user") {
            const txt = extractUserTextFromContent(line.content);
            if (txt) yield { harness: "goose", sessionId: sid, timestampMs: ts, role: "user", userText: stripInjectedWrappers(txt) };
          }
        }
      }
    }
  },
};

// ---------------------------------------------------------------------------
// 7. Amp
// ---------------------------------------------------------------------------
export const ampAdapter: HarnessAdapter = {
  id: "amp",
  displayName: "Amp",

  async detect(ctx: ScanContext): Promise<DetectedSource[]> {
    const dir = path.join(ctx.homeDir, ".local", "share", "amp", "threads");
    if (!(await pathExists(dir))) return [];
    const files = await collectFiles(dir, (_f, n) => n.startsWith("T-") && n.endsWith(".json"), 2);
    return files.map((f) => ({ path: f, kind: "json" }));
  },

  async *parse(sources: DetectedSource[], ctx: ScanContext): AsyncGenerator<NormalizedEvent> {
    for (const src of sources) {
      try {
        const raw = await fsp.readFile(src.path, "utf8");
        const thread = JSON.parse(raw) as Record<string, unknown>;
        const sessionId = typeof thread.id === "string" ? thread.id : path.basename(src.path, ".json");
        const baseTs = parseTimestampMs(thread.created);
        const messages = Array.isArray(thread.messages) ? thread.messages : [];
        for (const m of messages) {
          if (!m || typeof m !== "object") continue;
          const msg = m as Record<string, unknown>;
          const ts = parseTimestampMs(msg.timestamp ?? msg.createdAt) ?? baseTs;
          if (!ts || !isTimestampInYear(ts, ctx.year, ctx.tzOffsetMin)) continue;
          if (msg.role === "user") {
            const txt = extractUserTextFromContent(msg.content);
            if (txt) {
              yield { harness: "amp", sessionId, timestampMs: ts, role: "user", userText: stripInjectedWrappers(txt) };
            }
          } else if (msg.role === "assistant") {
            const chars = extractAssistantCharCount(msg.content);
            const estOut = Math.ceil(chars / 4);
            yield {
              harness: "amp",
              sessionId,
              timestampMs: ts,
              role: "assistant",
              model: normalizeModelName(typeof msg.model === "string" ? msg.model : null) ?? undefined,
              assistantCharCount: chars,
              tokens: estOut > 0 ? { input: estOut * 2, output: estOut, estimated: true } : undefined,
            };
          }
        }
      } catch {
        // ignore
      }
    }
  },
};

// ---------------------------------------------------------------------------
// 8. GitHub Copilot CLI
// ---------------------------------------------------------------------------
export const copilotAdapter: HarnessAdapter = {
  id: "copilot",
  displayName: "GitHub Copilot CLI",

  async detect(ctx: ScanContext): Promise<DetectedSource[]> {
    const dir = path.join(ctx.homeDir, ".copilot", "session-state");
    if (!(await pathExists(dir))) return [];
    const files = await collectFiles(dir, (_f, n) => n === "events.jsonl", 3);
    return files.map((f) => ({ path: f, kind: "jsonl" }));
  },

  async *parse(sources: DetectedSource[], ctx: ScanContext): AsyncGenerator<NormalizedEvent> {
    for (const src of sources) {
      const sessionId = path.basename(path.dirname(src.path));
      for await (const line of streamJsonl<Record<string, unknown>>(src.path)) {
        const ts = parseTimestampMs(line.timestamp ?? line.createdAt);
        if (!ts || !isTimestampInYear(ts, ctx.year, ctx.tzOffsetMin)) continue;
        const type = typeof line.type === "string" ? line.type : "";
        const data = (line.data ?? line) as Record<string, unknown>;
        if (type === "user.message") {
          const txt = extractUserTextFromContent(data.content ?? data.text);
          if (txt) yield { harness: "copilot", sessionId, timestampMs: ts, role: "user", userText: stripInjectedWrappers(txt) };
        } else if (type === "assistant.message") {
          const chars = extractAssistantCharCount(data.content ?? data.text);
          const estOut = Math.ceil(chars / 4);
          yield {
            harness: "copilot",
            sessionId,
            timestampMs: ts,
            role: "assistant",
            model: normalizeModelName(typeof data.model === "string" ? data.model : null) ?? undefined,
            assistantCharCount: chars,
            tokens: estOut > 0 ? { input: estOut * 2, output: estOut, estimated: true } : undefined,
          };
        } else if (type === "tool.execution_start" && typeof data.toolName === "string") {
          yield {
            harness: "copilot",
            sessionId,
            timestampMs: ts,
            role: "system_event",
            toolCalls: [normalizeToolName(data.toolName)],
          };
        }
      }
    }
  },
};

// ---------------------------------------------------------------------------
// 9. Aider (.aider.chat.history.md)
// ---------------------------------------------------------------------------
export const aiderAdapter: HarnessAdapter = {
  id: "aider",
  displayName: "Aider",

  async detect(ctx: ScanContext): Promise<DetectedSource[]> {
    const searchRoots = [
      ctx.cwd,
      path.join(ctx.homeDir, "Desktop", "Projects"),
      path.join(ctx.homeDir, "Projects"),
      path.join(ctx.homeDir, "code"),
    ];
    const found = new Set<string>();
    for (const root of searchRoots) {
      if (!(await pathExists(root))) continue;
      const files = await collectFiles(root, (_f, n) => n === ".aider.chat.history.md", 2);
      for (const f of files) found.add(f);
    }
    return [...found].map((f) => ({ path: f, kind: "markdown" }));
  },

  async *parse(sources: DetectedSource[], ctx: ScanContext): AsyncGenerator<NormalizedEvent> {
    for (const src of sources) {
      try {
        const raw = await fsp.readFile(src.path, "utf8");
        const repoDir = path.dirname(src.path);
        const lines = raw.split(/\r?\n/);
        let sessionTs = 0;
        let sessionIdx = 0;
        let currentUserLines: string[] = [];
        let assistantChars = 0;

        const flushAssistant = (): NormalizedEvent | null => {
          if (assistantChars <= 0 || !sessionTs) return null;
          const chars = assistantChars;
          assistantChars = 0;
          const estOut = Math.ceil(chars / 4);
          return {
            harness: "aider",
            sessionId: `aider_${hashProjectPath(repoDir) ?? "repo"}_${sessionIdx}`,
            timestampMs: sessionTs,
            role: "assistant",
            assistantCharCount: chars,
            tokens: { input: estOut * 2, output: estOut, estimated: true },
            projectHash: hashProjectPath(repoDir),
            rawCwd: repoDir,
          };
        };

        for (const line of lines) {
          const startMatch = line.match(/^#\s+aider chat started at\s+(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2})/i);
          if (startMatch) {
            const ev = flushAssistant();
            if (ev && isTimestampInYear(ev.timestampMs, ctx.year, ctx.tzOffsetMin)) yield ev;
            sessionIdx++;
            sessionTs = parseTimestampMs(startMatch[1].replace(" ", "T")) ?? 0;
            continue;
          }

          if (!sessionTs || !isTimestampInYear(sessionTs, ctx.year, ctx.tzOffsetMin)) continue;

          if (line.startsWith("#### ")) {
            const ev = flushAssistant();
            if (ev) yield ev;
            currentUserLines.push(line.slice(5));
          } else {
            if (currentUserLines.length > 0) {
              const text = stripInjectedWrappers(currentUserLines.join("\n"));
              currentUserLines = [];
              if (text) {
                yield {
                  harness: "aider",
                  sessionId: `aider_${hashProjectPath(repoDir) ?? "repo"}_${sessionIdx}`,
                  timestampMs: sessionTs,
                  role: "user",
                  userText: text,
                  projectHash: hashProjectPath(repoDir),
                  rawCwd: repoDir,
                };
              }
            }
            assistantChars += line.length;
          }
        }
        const ev = flushAssistant();
        if (ev && isTimestampInYear(ev.timestampMs, ctx.year, ctx.tzOffsetMin)) yield ev;
      } catch {
        // ignore
      }
    }
  },
};

// ---------------------------------------------------------------------------
// 10. Windsurf Cascade (Tier 3 Metadata-Only — NEVER decrypts .pb files)
// ---------------------------------------------------------------------------
export const windsurfAdapter: HarnessAdapter = {
  id: "windsurf",
  displayName: "Windsurf",
  metadataOnly: true,

  async detect(ctx: ScanContext): Promise<DetectedSource[]> {
    const dir = path.join(ctx.homeDir, ".codeium", "windsurf", "cascade");
    if (!(await pathExists(dir))) return [];
    const files = await collectFiles(dir, (_f, n) => n.endsWith(".pb"), 2);
    return files.map((f) => ({ path: f, kind: "metadata_dir" }));
  },

  async *parse(sources: DetectedSource[], ctx: ScanContext): AsyncGenerator<NormalizedEvent> {
    for (const src of sources) {
      const st = await statSafe(src.path);
      if (!st) continue;
      const ts = st.mtimeMs;
      if (!isTimestampInYear(ts, ctx.year, ctx.tzOffsetMin)) continue;
      yield {
        harness: "windsurf",
        sessionId: path.basename(src.path, ".pb"),
        timestampMs: ts,
        role: "system_event",
      };
    }
  },
};

// ---------------------------------------------------------------------------
// Orchestrators Presence Detector (Herdr / T3 Code)
// ---------------------------------------------------------------------------
export async function detectOrchestrators(homeDir: string): Promise<string[]> {
  const detected: string[] = [];

  const herdrPaths = [
    path.join(homeDir, ".config", "herdr"),
    path.join(homeDir, "Library", "Application Support", "Herdr"),
  ];
  for (const p of herdrPaths) {
    if (await pathExists(p)) {
      detected.push("herdr");
      break;
    }
  }

  const t3Paths = [path.join(homeDir, ".t3")];
  if (process.env.T3CODE_HOME) t3Paths.push(expandHome(process.env.T3CODE_HOME));
  for (const p of t3Paths) {
    if (await pathExists(p)) {
      detected.push("t3_code");
      break;
    }
  }

  return detected;
}
