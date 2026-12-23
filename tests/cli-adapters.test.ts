import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { recapPayloadV1Schema } from "@agentrecap/shared";
import { aggregateEvents } from "../packages/cli/src/analytics/aggregator";
import { runLocalScan } from "../packages/cli/src/scanner";

const tmpDirs: string[] = [];

async function makeTempHome(): Promise<string> {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "ar-test-"));
  tmpDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tmpDirs.length > 0) {
    const dir = tmpDirs.pop()!;
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

describe("CLI adapters + deduplication + analytics pipeline", () => {
  it("deduplicates Claude Code message.id usage, ignores tool_result user lines, detects Codex aborts + Pi exact cost + Asked Dad switches", async () => {
    const home = await makeTempHome();

    // 1. Claude Code fixture with duplicate message.id rows & a tool_result user line
    const claudeDir = path.join(home, ".claude", "projects", "demo-proj");
    await fsp.mkdir(claudeDir, { recursive: true });
    const claudeLines = [
      JSON.stringify({
        type: "user",
        timestamp: "2026-06-10T02:00:00.000Z",
        sessionId: "c-sess-1",
        cwd: "/tmp/repo-alpha",
        message: { role: "user", content: "bro please fix the auth middleware right now" },
      }),
      // Duplicate assistant streaming snapshots with same message.id!
      JSON.stringify({
        type: "assistant",
        timestamp: "2026-06-10T02:00:05.000Z",
        sessionId: "c-sess-1",
        cwd: "/tmp/repo-alpha",
        message: {
          id: "msg_dup_1",
          model: "claude-opus-4-6",
          role: "assistant",
          content: [{ type: "tool_use", name: "Bash" }],
          usage: { input_tokens: 1000, output_tokens: 120, cache_read_input_tokens: 5000 },
        },
      }),
      JSON.stringify({
        type: "assistant",
        timestamp: "2026-06-10T02:00:08.000Z",
        sessionId: "c-sess-1",
        cwd: "/tmp/repo-alpha",
        message: {
          id: "msg_dup_1",
          model: "claude-opus-4-6",
          role: "assistant",
          content: [{ type: "text", text: "Done editing." }],
          usage: { input_tokens: 1000, output_tokens: 300, cache_read_input_tokens: 5000 },
        },
      }),
      // Tool result tagged as type: "user" -> MUST NOT count as human prompt!
      JSON.stringify({
        type: "user",
        timestamp: "2026-06-10T02:00:10.000Z",
        sessionId: "c-sess-1",
        cwd: "/tmp/repo-alpha",
        message: {
          role: "user",
          content: [{ type: "tool_result", tool_use_id: "t1", content: "ok" }],
        },
      }),
    ];
    await fsp.writeFile(path.join(claudeDir, "c-sess-1.jsonl"), claudeLines.join("\n"), "utf8");

    // 2. Codex fixture on SAME repo 5 minutes later ("Asked Dad" sameRepoSwitch!) + response_id dedup + turn_aborted
    const codexDir = path.join(home, ".codex", "sessions", "2026", "06", "10");
    await fsp.mkdir(codexDir, { recursive: true });
    const codexLines = [
      JSON.stringify({
        type: "session_meta",
        timestamp: "2026-06-10T02:05:00.000Z",
        payload: { session_id: "x-sess-1", cwd: "/tmp/repo-alpha" },
      }),
      JSON.stringify({
        type: "turn_context",
        timestamp: "2026-06-10T02:05:01.000Z",
        payload: { model: "gpt-5-codex" },
      }),
      JSON.stringify({
        type: "response_item",
        timestamp: "2026-06-10T02:05:02.000Z",
        payload: {
          type: "message",
          role: "user",
          content: [{ type: "input_text", text: "wtf claude broke auth, please fix it bro" }],
        },
      }),
      JSON.stringify({
        type: "token_usage_record",
        timestamp: "2026-06-10T02:05:10.000Z",
        payload: {
          model: "gpt-5-codex",
          response_id: "resp_1",
          usage: { input_tokens: 2000, cached_input_tokens: 500, output_tokens: 400, reasoning_output_tokens: 200 },
        },
      }),
      // Duplicate token_count event that should be ignored because token_usage_record exists
      JSON.stringify({
        type: "event_msg",
        timestamp: "2026-06-10T02:05:11.000Z",
        payload: {
          type: "token_count",
          info: { total_token_usage: { input_tokens: 999999, output_tokens: 999999 } },
        },
      }),
      JSON.stringify({
        type: "event_msg",
        timestamp: "2026-06-10T02:05:12.000Z",
        payload: { type: "turn_aborted", reason: "user_cancelled" },
      }),
    ];
    await fsp.writeFile(path.join(codexDir, "rollout-1.jsonl"), codexLines.join("\n"), "utf8");

    // 3. Pi fixture with exact USD cost
    const piDir = path.join(home, ".pi", "agent", "sessions", "proj-a");
    await fsp.mkdir(piDir, { recursive: true });
    const piLines = [
      JSON.stringify({ type: "session", id: "pi-1", cwd: "/tmp/repo-beta", timestamp: "2026-07-01T14:00:00.000Z" }),
      JSON.stringify({
        type: "message",
        timestamp: "2026-07-01T14:00:05.000Z",
        message: { role: "user", content: "thank you so much, sorry for the messy prompt!" },
      }),
      JSON.stringify({
        type: "message",
        timestamp: "2026-07-01T14:00:10.000Z",
        message: {
          role: "assistant",
          model: "claude-sonnet-4-5",
          content: [{ type: "text", text: "All done!" }],
          usage: { input: 500, output: 200, cacheRead: 100, cost: { total: 0.42 } },
        },
      }),
    ];
    await fsp.writeFile(path.join(piDir, "2026-07-01_pi-1.jsonl"), piLines.join("\n"), "utf8");

    // 4. Antigravity fixture
    const agDir = path.join(home, ".gemini", "antigravity", "brain", "conv-1", ".system_generated", "logs");
    await fsp.mkdir(agDir, { recursive: true });
    const agLines = [
      JSON.stringify({
        type: "USER_INPUT",
        created_at: "2026-08-02T10:00:00.000Z",
        source: "user",
        content: "<USER_REQUEST>actually can you refactor this cleanly?</USER_REQUEST>",
      }),
      JSON.stringify({
        type: "PLANNER_RESPONSE",
        created_at: "2026-08-02T10:00:05.000Z",
        model: "gemini-2.5-pro",
        input_tokens: 1500,
        output_tokens: 500,
        cache_read_tokens: 300,
        step_index: 1,
        tool_calls: [{ name: "edit_file" }],
      }),
    ];
    await fsp.writeFile(path.join(agDir, "transcript.jsonl"), agLines.join("\n"), "utf8");

    const scan = await runLocalScan({
      year: 2026,
      tzOffsetMin: 0,
      homeDir: home,
      cwd: home,
    });

    const { payload, candidateQuotes } = aggregateEvents({
      events: scan.events,
      year: 2026,
      tzOffsetMin: 0,
      orchestratorsDetected: scan.orchestratorsDetected,
    });

    // Strict Zod check passes
    const parsed = recapPayloadV1Schema.safeParse(payload);
    expect(parsed.success).toBe(true);

    // Exactly 4 human prompts across 4 harnesses (Claude tool_result NOT counted!)
    expect(payload.totals.prompts).toBe(4);
    expect(payload.harnesses.length).toBe(4);

    // Claude deduped: 1000 + 300 + 5000 = 6300 (NOT 12420!)
    const claudeH = payload.harnesses.find((h) => h.id === "claude_code")!;
    expect(claudeH.tokens).toBe(6300);

    // Codex used token_usage_record (2000 in + 400 out; the 200 reasoning tokens are part of output) and ignored 999999 token_count fallback
    const codexH = payload.harnesses.find((h) => h.id === "codex")!;
    expect(codexH.tokens).toBe(2400);
    expect(payload.behavior.abortedTurns).toBe(1);

    // Same-repo switch detected between Claude Code & Codex on /tmp/repo-alpha within 5 min
    expect(payload.behavior.sameRepoSwitches).toBe(1);

    // Pi exact cost preserved
    const piH = payload.harnesses.find((h) => h.id === "pi")!;
    expect(piH.estimatedUsd).toBe(0.42);

    // Candidate quotes surfaced & scrubbed
    expect(candidateQuotes.length).toBeGreaterThanOrEqual(2);
  });
});
