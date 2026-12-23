import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aggregateEvents } from "../packages/cli/src/analytics/aggregator";
import { codexAdapter } from "../packages/cli/src/adapters/codex";
import { runLocalScan } from "../packages/cli/src/scanner";
import { streamJsonlZst } from "../packages/cli/src/utils";

const DAY = ".codex/sessions/2026/03/01";
let home: string;

beforeEach(async () => {
  home = await fsp.mkdtemp(path.join(os.tmpdir(), "ar-codex-"));
  vi.stubEnv("CODEX_HOME", "");
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await fsp.rm(home, { recursive: true, force: true });
});

/** A valid zstd frame made of raw blocks, so the tests need no compressor. */
function zstd(text: string): Buffer {
  const data = Buffer.from(text);
  const parts = [Buffer.from([0x28, 0xb5, 0x2f, 0xfd, 0x00, 0x58])];
  for (let at = 0; at < data.length; at += 1000) {
    const block = data.subarray(at, at + 1000);
    const header = (block.length << 3) | (at + 1000 >= data.length ? 1 : 0);
    parts.push(Buffer.from([header & 255, (header >> 8) & 255, header >> 16]), block);
  }
  return Buffer.concat(parts);
}

const row = (timestamp: string, type: string, payload: object) => ({ timestamp, type, payload });
const meta = (id: string, extra = {}) => row("2026-03-01T00:00:00Z", "session_meta", { id, cwd: "/x", ...extra });
const started = (ts = "2026-03-01T00:00:01Z") => row(ts, "event_msg", { type: "task_started" });
const usage = (n: number) => ({ input_tokens: n, cached_input_tokens: 0, output_tokens: 0 });
const total = (ts: string, n: number) =>
  row(ts, "event_msg", { type: "token_count", info: { total_token_usage: usage(n) } });
const record = (ts: string, id: string, n: number) =>
  row(ts, "token_usage_record", { response_id: id, usage: usage(n) });
const prompt = (text: string) =>
  row("2026-03-01T00:30:00Z", "response_item", { type: "message", role: "user", content: [{ type: "input_text", text }] });
const jsonl = (rows: object[]) => rows.map((r) => JSON.stringify(r)).join("\n");

async function put(file: string, body: string | Buffer) {
  const full = path.join(home, file);
  await fsp.mkdir(path.dirname(full), { recursive: true });
  await fsp.writeFile(full, body);
}

async function scan() {
  const res = await runLocalScan({ year: 2026, tzOffsetMin: 0, homeDir: home, cwd: home, adapters: [codexAdapter] });
  const { payload } = aggregateEvents({
    events: res.events,
    year: 2026,
    tzOffsetMin: 0,
    orchestratorsDetected: [],
  });
  return { totals: payload.totals, monthly: payload.rhythm.monthlyTokens, warnings: res.warnings };
}

describe("Codex history", () => {
  it("reads compressed and archived sessions", async () => {
    const at = "2026-03-01T01:00:00Z";
    await put(`${DAY}/rollout-a.jsonl.zst`, zstd(jsonl([meta("a"), prompt("héllo ".repeat(900)), total(at, 100)])));
    await put(".codex/archived_sessions/rollout-b.jsonl", jsonl([meta("b"), total(at, 20)]));
    await put(".codex/archived_sessions/rollout-c.jsonl.zst", zstd(jsonl([meta("c"), total(at, 3)])));
    const { totals, warnings } = await scan();
    expect(totals).toMatchObject({ sessions: 3, prompts: 1, totalTokens: 123 });
    expect(warnings).toEqual([]);
  });

  it("reads every frame of a compressed file, and rejects a truncated one", async () => {
    const rows = [meta("a"), prompt("héllo ".repeat(900))];
    const body = Buffer.concat([zstd(`${jsonl(rows)}\n`), zstd(jsonl([started()]))]);
    const read = async (file: string) => {
      const got: unknown[] = [];
      for await (const r of streamJsonlZst(path.join(home, file))) got.push(r);
      return got;
    };
    await put("x.zst", body);
    expect(await read("x.zst")).toEqual([...rows, started()]);
    await put("cut.zst", body.subarray(0, -5));
    await expect(read("cut.zst")).rejects.toThrow();
  });

  it("counts a session once when both copies exist, preferring the plain one", async () => {
    const old = [meta("a"), total("2026-03-01T01:00:00Z", 100)];
    await put(`${DAY}/rollout-a.jsonl.zst`, zstd(jsonl(old)));
    await put(`${DAY}/rollout-a.jsonl`, jsonl([...old, total("2026-03-01T02:00:00Z", 150)]));
    expect((await scan()).totals).toMatchObject({ sessions: 1, totalTokens: 150 });
  });

  it("reads CODEX_HOME as well as the default folder", async () => {
    vi.stubEnv("CODEX_HOME", path.join(home, "custom"));
    await put("custom/sessions/rollout-a.jsonl", jsonl([meta("a"), total("2026-03-01T01:00:00Z", 10)]));
    await put(`${DAY}/rollout-b.jsonl`, jsonl([meta("b"), total("2026-03-01T01:00:00Z", 5)]));
    expect((await scan()).totals.totalTokens).toBe(15);
  });

  it("keeps usage from before an upgrade and dates it correctly", async () => {
    await put(
      `${DAY}/rollout-a.jsonl`,
      jsonl([
        meta("a"),
        total("2025-12-30T00:00:00Z", 1000),
        total("2026-03-01T01:00:00Z", 1100),
        record("2026-10-01T01:00:00Z", "r1", 7),
        total("2026-10-01T01:00:01Z", 1107),
      ]),
    );
    const { totals, monthly } = await scan();
    expect(totals.totalTokens).toBe(107);
    expect([monthly[2], monthly[9]]).toEqual([100, 7]);
  });

  it("does not count a parent's total again in its subagents and forks", async () => {
    const inherited = total("2026-03-01T00:00:00Z", 1000);
    await put(
      `${DAY}/rollout-a.jsonl`,
      jsonl([meta("a", { parent_thread_id: "p" }), inherited, started(), record("2026-03-01T01:00:00Z", "r1", 5)]),
    );
    await put(
      `${DAY}/rollout-b.jsonl`,
      jsonl([meta("b", { forked_from_id: "p" }), inherited, started(), total("2026-03-01T01:00:00Z", 1030)]),
    );
    // Older versions: no task_started, and no copied total before the first reply
    await put(
      `${DAY}/rollout-c.jsonl`,
      jsonl([
        meta("c", { parent_thread_id: "p" }),
        row("2026-03-01T01:00:00Z", "event_msg", {
          type: "token_count",
          info: { total_token_usage: usage(1200), last_token_usage: usage(200) },
        }),
        total("2026-03-01T01:01:00Z", 1500),
      ]),
    );
    expect((await scan()).totals.totalTokens).toBe(535);
  });

  it("warns about a damaged file and still reads the rest", async () => {
    await put(`${DAY}/rollout-a.jsonl.zst`, "not zstd at all");
    await put(`${DAY}/rollout-b.jsonl`, jsonl([meta("b"), total("2026-03-01T01:00:00Z", 5)]));
    const { totals, warnings } = await scan();
    expect(totals.totalTokens).toBe(5);
    expect(warnings).toEqual([expect.stringContaining("1 of 2 session files")]);
  });
});
