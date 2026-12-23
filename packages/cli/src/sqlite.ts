import { execFile } from "node:child_process";
import fsp from "node:fs/promises";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const MAX_WASM_DB_BYTES = 256 * 1024 * 1024; // 256 MB guard for sql.js fallback

export interface ReadOnlySqliteDb {
  tier: "node:sqlite" | "sqlite3-cli" | "sql.js";
  query<T = Record<string, unknown>>(sql: string): Promise<T[]>;
  hasTable(nameOrLike: string): Promise<boolean>;
  close(): void;
}

interface NodeSqliteSync {
  prepare(sql: string): { all(): unknown[] };
  close(): void;
}

async function tryNodeSqlite(dbPath: string): Promise<ReadOnlySqliteDb | null> {
  try {
    // Dynamic import so Node 18–21 never crashes at module load time
    const mod = (await import("node:sqlite")) as {
      DatabaseSync?: new (path: string, options?: { readOnly?: boolean }) => NodeSqliteSync;
    };
    if (!mod.DatabaseSync) return null;
    const db = new mod.DatabaseSync(dbPath, { readOnly: true });
    return {
      tier: "node:sqlite",
      async query<T = Record<string, unknown>>(sql: string): Promise<T[]> {
        const stmt = db.prepare(sql);
        return stmt.all() as T[];
      },
      async hasTable(nameOrLike: string): Promise<boolean> {
        const safe = nameOrLike.replace(/'/g, "''");
        const rows = db
          .prepare(
            `SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '${safe}' LIMIT 1`,
          )
          .all();
        return rows.length > 0;
      },
      close() {
        try {
          db.close();
        } catch {
          // ignore
        }
      },
    };
  } catch {
    return null;
  }
}

async function trySqlite3Cli(dbPath: string): Promise<ReadOnlySqliteDb | null> {
  try {
    await execFileAsync("sqlite3", ["--version"], { timeout: 2000 });
  } catch {
    return null;
  }

  const query = async <T = Record<string, unknown>>(sql: string): Promise<T[]> => {
    const { stdout } = await execFileAsync(
      "sqlite3",
      ["-readonly", "-json", dbPath, sql],
      {
        timeout: 15_000,
        maxBuffer: 64 * 1024 * 1024,
      },
    );
    const trimmed = stdout.trim();
    if (!trimmed) return [];
    return JSON.parse(trimmed) as T[];
  };

  return {
    tier: "sqlite3-cli",
    query,
    async hasTable(nameOrLike: string): Promise<boolean> {
      const safe = nameOrLike.replace(/'/g, "''");
      const rows = await query<{ name: string }>(
        `SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '${safe}' LIMIT 1`,
      );
      return rows.length > 0;
    },
    close() {
      // no persistent handle
    },
  };
}

async function trySqlJs(
  dbPath: string,
  onWarn?: (msg: string) => void,
): Promise<ReadOnlySqliteDb | null> {
  try {
    const st = await fsp.stat(dbPath);
    if (st.size > MAX_WASM_DB_BYTES) {
      onWarn?.(
        `Skipped large SQLite DB (${Math.round(st.size / (1024 * 1024))} MB) under WASM fallback. Upgrade to Node 22.5+ or install sqlite3 for multi-GB DB support.`,
      );
      return null;
    }
    const modName = "sql.js";
    const mod = (await import(modName)) as {
      default: () => Promise<{
        Database: new (data: Uint8Array) => {
          exec(sql: string): Array<{ columns: string[]; values: unknown[][] }>;
          close(): void;
        };
      }>;
    };
    const SQL = await mod.default();
    const buf = await fsp.readFile(dbPath);
    const db = new SQL.Database(new Uint8Array(buf));
    const query = async <T = Record<string, unknown>>(sql: string): Promise<T[]> => {
      const res = db.exec(sql);
      if (!res.length) return [];
      const { columns, values } = res[0];
      return values.map((row) => {
        const obj: Record<string, unknown> = {};
        columns.forEach((col, i) => {
          obj[col] = row[i];
        });
        return obj as T;
      });
    };
    return {
      tier: "sql.js",
      query,
      async hasTable(nameOrLike: string): Promise<boolean> {
        const safe = nameOrLike.replace(/'/g, "''");
        const rows = await query<{ name: string }>(
          `SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '${safe}' LIMIT 1`,
        );
        return rows.length > 0;
      },
      close() {
        try {
          db.close();
        } catch {
          // ignore
        }
      },
    };
  } catch {
    return null;
  }
}

/**
 * 3-tier zero-native-addon read-only SQLite opener:
 * 1. Node 22.5+ built-in node:sqlite (DatabaseSync readOnly)
 * 2. System sqlite3 CLI (-readonly -json)
 * 3. sql.js WASM (strictly guarded <= 256 MB)
 */
export async function openReadOnlySqlite(
  dbPath: string,
  onWarn?: (msg: string) => void,
): Promise<ReadOnlySqliteDb | null> {
  const t1 = await tryNodeSqlite(dbPath);
  if (t1) return t1;
  const t2 = await trySqlite3Cli(dbPath);
  if (t2) return t2;
  return await trySqlJs(dbPath, onWarn);
}
