import { createHash } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { StringDecoder } from "node:string_decoder";
import { Decompress } from "fzstd";

export function expandHome(p: string): string {
  if (p === "~") return os.homedir();
  if (p.startsWith("~/") || p.startsWith("~\\")) {
    return path.join(os.homedir(), p.slice(2));
  }
  return p;
}

export async function statSafe(p: string): Promise<fs.Stats | null> {
  try {
    return await fsp.stat(p);
  } catch {
    return null;
  }
}

export async function pathExists(p: string): Promise<boolean> {
  return (await statSafe(p)) !== null;
}

export function hashProjectPath(cwd?: string | null): string | undefined {
  if (!cwd) return undefined;
  const normalized = cwd.trim().replace(/[\\/]+$/, "").toLowerCase();
  if (!normalized) return undefined;
  return createHash("sha256").update(normalized).digest("hex").slice(0, 12);
}

export function parseTimestampMs(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) {
    if (val > 1e12) return Math.round(val);
    if (val > 1e9) return Math.round(val * 1000);
    return null;
  }
  if (typeof val === "string" && val.trim().length > 0) {
    const trimmed = val.trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      return parseTimestampMs(Number(trimmed));
    }
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function isTimestampInYear(
  timestampMs: number,
  year: number,
  tzOffsetMin: number,
): boolean {
  const shifted = new Date(timestampMs - tzOffsetMin * 60_000);
  return shifted.getUTCFullYear() === year;
}

export function getLocalDateParts(timestampMs: number, tzOffsetMin: number): {
  year: number;
  month: number;
  day: number;
  hour: number;
  weekday: number;
  dateKey: string;
} {
  const d = new Date(timestampMs - tzOffsetMin * 60_000);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();
  const day = d.getUTCDate();
  const hour = d.getUTCHours();
  const weekday = d.getUTCDay();
  const mm = String(month + 1).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return { year, month, day, hour, weekday, dateKey: `${year}-${mm}-${dd}` };
}

export async function* streamJsonl<T = Record<string, unknown>>(
  filePath: string,
): AsyncGenerator<T> {
  const stream = fs.createReadStream(filePath, { encoding: "utf8", flags: "r" });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of rl) {
      const trimmed = line.trim();
      if (!trimmed || trimmed[0] !== "{") continue;
      try {
        yield JSON.parse(trimmed) as T;
      } catch {
        // Ignore truncated or malformed lines
      }
    }
  } finally {
    rl.close();
    stream.destroy();
  }
}

/**
 * Decompressed chunks of a .zst file. Node's own zstd stream is not used: it silently stops after the
 * first frame and accepts truncated files, and it does not exist before Node 22.15.
 */
async function* readZstd(filePath: string): AsyncGenerator<Uint8Array> {
  let ready: Uint8Array[] = [];
  const decoder = new Decompress((chunk) => {
    if (chunk.length > 0) ready.push(chunk.slice());
  });
  for await (const chunk of fs.createReadStream(filePath)) {
    decoder.push(chunk as Uint8Array);
    yield* ready;
    ready = [];
  }
  decoder.push(new Uint8Array(0), true);
  yield* ready;
}

/** Like streamJsonl, for zstd-compressed files. Throws if the file cannot be decompressed. */
export async function* streamJsonlZst<T = Record<string, unknown>>(
  filePath: string,
): AsyncGenerator<T> {
  const decoder = new StringDecoder("utf8");
  const parse = (line: string): T | null => {
    const trimmed = line.trim();
    if (!trimmed || trimmed[0] !== "{") return null;
    try {
      return JSON.parse(trimmed) as T;
    } catch {
      return null;
    }
  };
  // Hold a long line as pieces, so a multi-megabyte line is not rescanned on every chunk
  let pending: string[] = [];
  for await (const chunk of readZstd(filePath)) {
    const lines = decoder.write(Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)).split("\n");
    for (let i = 0; i < lines.length - 1; i++) {
      pending.push(lines[i]);
      const row = parse(pending.join(""));
      pending = [];
      if (row) yield row;
    }
    pending.push(lines[lines.length - 1]);
  }
  pending.push(decoder.end());
  const last = parse(pending.join(""));
  if (last) yield last;
}

export async function collectFiles(
  rootDir: string,
  predicate: (fullPath: string, entryName: string) => boolean,
  maxDepth = 5,
): Promise<string[]> {
  const results: string[] = [];
  async function walk(dir: string, depth: number) {
    if (depth > maxDepth) return;
    let entries: fs.Dirent[];
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name === ".git") continue;
        await walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        if (predicate(fullPath, entry.name)) {
          results.push(fullPath);
        }
      }
    }
  }
  await walk(rootDir, 0);
  return results;
}

export function extractUserTextFromContent(content: unknown): string | null {
  if (typeof content === "string") {
    const trimmed = content.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (Array.isArray(content)) {
    const parts: string[] = [];
    for (const block of content) {
      if (!block || typeof block !== "object") continue;
      const b = block as Record<string, unknown>;
      const type = typeof b.type === "string" ? b.type : "";
      if (type === "tool_result" || type === "thinking" || type === "reasoning") continue;
      if (
        (type === "text" || type === "input_text" || type === "output_text" || type === "") &&
        typeof b.text === "string"
      ) {
        const t = b.text.trim();
        if (t) parts.push(t);
      }
    }
    const joined = parts.join("\n").trim();
    return joined.length > 0 ? joined : null;
  }
  return null;
}

export function extractAssistantCharCount(content: unknown): number {
  if (typeof content === "string") return content.length;
  if (Array.isArray(content)) {
    let total = 0;
    for (const block of content) {
      if (!block || typeof block !== "object") continue;
      const b = block as Record<string, unknown>;
      if (typeof b.text === "string") total += b.text.length;
    }
    return total;
  }
  return 0;
}

export function normalizeToolName(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (!lower) return "other";
  if (
    lower.includes("bash") ||
    lower.includes("shell") ||
    lower.includes("exec") ||
    lower.includes("command") ||
    lower.includes("terminal")
  ) {
    return "bash";
  }
  if (
    lower.includes("edit") ||
    lower.includes("write") ||
    lower.includes("patch") ||
    lower.includes("replace") ||
    lower.includes("create_file") ||
    lower.includes("str_replace")
  ) {
    return "edit";
  }
  if (
    lower.includes("read") ||
    lower.includes("view") ||
    lower.includes("cat") ||
    lower.includes("open_file") ||
    lower.includes("list_dir")
  ) {
    return "read";
  }
  if (
    lower.includes("grep") ||
    lower.includes("glob") ||
    lower.includes("find") ||
    lower.includes("search") ||
    lower.includes("ripgrep")
  ) {
    return "search";
  }
  if (
    lower.includes("web") ||
    lower.includes("fetch") ||
    lower.includes("browser") ||
    lower.includes("http") ||
    lower.includes("url")
  ) {
    return "web";
  }
  if (lower.includes("mcp") || lower.startsWith("mcp__")) {
    return "mcp";
  }
  if (lower.includes("task") || lower.includes("subagent") || lower.includes("agent")) {
    return "agent";
  }
  if (lower.includes("git")) {
    return "git";
  }
  return "other";
}

export function stripInjectedWrappers(text: string): string {
  return text
    .replace(/<environment_context>[\s\S]*?<\/environment_context>/gi, " ")
    .replace(/<INSTRUCTIONS>[\s\S]*?<\/INSTRUCTIONS>/gi, " ")
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/gi, " ")
    .replace(/<\/?USER_REQUEST>/gi, " ")
    .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, " ")
    .replace(/<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}
