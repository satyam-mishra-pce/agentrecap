# Harness Storage & Parsing Research (End-to-End)

Compiled 23 December 2026 from:
1. Full source audit of `~/Desktop/Projects/whats-up` (`AgentClassifier.swift`, `ModelResolver.swift`, `ProcessSampler.swift`, `ProcessModels.swift`, `WhatsUpCoreTests.swift`).
2. Direct, non-secret schema inspection of local session stores on macOS (`~/.claude`, `~/.codex`, `~/.pi`, `~/.gemini/antigravity`, `~/Desktop/Projects/pi-durable-bots`).
3. Verified ecosystem documentation for external harnesses (`Cursor`, `OpenCode`, `Hermes`, `Gemini CLI`, `Cline`, `Roo Code`, `Goose`, `Amp`, `GitHub Copilot CLI`, `Aider`, `Windsurf`, `T3 Code`, `Herdr`, `Zed`).

---

## 1. Complete Harness Matrix from `whats-up` + Ecosystem

`whats-up` classifies **19 tools** across 4 categories. For **AgentRecap**, tools split into **4 implementation tiers** based on where conversation history actually lives:

| Tier | Harness / Agent | Category | Local Storage Format | Token / Cost Data | Priority |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Tier 1** | **Claude Code** | Coding Agent | JSONL (`~/.claude/projects/*/*.jsonl`) | Exact input/output/cache-read/cache-write | **Launch Must-Have** |
| **Tier 1** | **OpenAI Codex** (CLI + App) | Coding Agent | JSONL (`~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`) + SQLite (`state_5.sqlite`) | Exact input/cached/output/reasoning tokens | **Launch Must-Have** |
| **Tier 1** | **Antigravity** | IDE Harness | JSONL (`~/.gemini/antigravity/brain/*/.system_generated/logs/transcript.jsonl`) | Exact input/output/cache-read tokens + tool calls | **Launch Must-Have** |
| **Tier 1** | **Pi Coding Agent** (`pi` / `pi-ai`) | Coding Agent | JSONL (`~/.pi/agent/sessions/*/*.jsonl`) | Exact tokens + **exact USD cost** + `durationMs` + `thinkingLevel` | **Launch Must-Have** |
| **Tier 1** | **Cursor** | IDE Harness | SQLite (`state.vscdb` → `cursorDiskKV` + `ItemTable`) | Partial / estimated from text length | **Launch Must-Have** |
| **Tier 1** | **OpenCode** | Coding Agent | SQLite (`~/.local/share/opencode/opencode.db`) + legacy JSON | Exact tokens & cost (in `session`/`message` tables) | **Launch Must-Have** |
| **Tier 2** | **Pi Durable** (`@earendil-works/pi-durable`) | Durable Agent Runtime | SQLite (`entries` + `conversations` + `durable_metadata`) | Exact tokens/usage in `pi.assistant` entries | **Launch / Flag + Auto-Scan** |
| **Tier 2** | **Gemini CLI** | Coding Agent | JSON/JSONL (`~/.gemini/tmp/*/chats/*`) | Exact tokens when recorded | **Launch Should-Have** |
| **Tier 2** | **Hermes Agent** | Coding Agent | SQLite (`~/.hermes/state.db`) | Session/message metadata + tokens | **Launch Should-Have** |
| **Tier 2** | **Cline** | IDE Agent | JSON (`.../Code/User/globalStorage/saoudrizwan.claude-dev/tasks/*`) | Exact tokens & cost in `ui_messages.json` / `taskHistory` | **Launch Should-Have** |
| **Tier 2** | **Roo Code** | IDE Agent | JSON (`.../Code/User/globalStorage/rooveterinaryinc.roo-cline/tasks/*`) | Exact tokens & cost (Cline-compatible format) | **Launch Should-Have** |
| **Tier 2** | **Goose** | Coding Agent | SQLite (`~/.local/share/goose/sessions/sessions.db`) + legacy `.jsonl` | Message/tool history | **Launch Nice-to-Have** |
| **Tier 2** | **Amp** | Coding Agent | JSON (`~/.local/share/amp/threads/T-*.json`) | Full thread JSON | **Launch Nice-to-Have** |
| **Tier 2** | **GitHub Copilot CLI** | Coding Agent | JSONL + SQLite (`~/.copilot/session-state/*/events.jsonl`) | Session transcripts & shell tool outputs | **Launch Nice-to-Have** |
| **Tier 2** | **Aider** | Coding Agent | Markdown (`.aider.chat.history.md` in project roots) | Prompt/reply counts (estimated tokens) | **Launch Nice-to-Have** |
| **Tier 3** | **Windsurf (Cascade)** | IDE Harness | Protobuf/encrypted (`.codeium/windsurf/cascade/*.pb`) | Session count + timestamps from file metadata only (do NOT attempt decryption) | **Presence + Session Count** |
| **Tier 3** | **Herdr** & **T3 Code** | Orchestrator Harnesses | Wrapper harnesses (host Claude Code / Codex / Pi) | Detect installed presence (`~/.config/herdr`, `~/.t3`, `T3CODE_HOME`) as "Orchestrator Badge" so sessions aren't double-counted | **Presence Badge** |
| **Tier 4** | **Ollama / LM Studio / llama.cpp / MLX** | Local Runtimes | Mostly stateless APIs (`~/.ollama` has model manifests; LM Studio has local chat JSON) | Optional "Local Models Installed" flavor stat (future v1.1) | **Post-Launch** |

> **Note on `pi-ai`:** `@earendil-works/pi-ai` is the stateless provider/LLM SDK layer underneath Pi Coding Agent and Pi Durable. Conversations run through `pi-ai` are already persisted by the **Pi** and **Pi Durable** adapters (and carry `provider` + `api` fields in Pi logs).

---

## 2. Detailed Per-Harness Schemas, Paths & Deduplication Gotchas

All adapters implement one uniform streaming contract:
```ts
export interface HarnessAdapter {
  id: HarnessId;
  displayName: string;
  accentHex: string; // carried directly from whats-up ProcessModels.swift!
  detect(ctx: ScanContext): Promise<DetectedSource[]>;
  parse(sources: DetectedSource[], year: number): AsyncGenerator<NormalizedEvent>;
}
```

### 2.1 Claude Code (`claude_code`) — Verified Empirically
- **Paths (all OSes):**
  - Primary sessions: `~/.claude/projects/<encoded-cwd>/<session-uuid>.jsonl`
  - Subagent transcripts: `~/.claude/projects/<encoded-cwd>/<session-uuid>/subagents/*.jsonl` (check `isSidechain: true`!)
  - Quick prompt index (fallback only, do not double-count with project JSONLs): `~/.claude/history.jsonl` (`display`, `project`, `sessionId`, `timestamp`)
  - Optional pre-aggregated stats: `~/.claude/stats-cache.json` (useful sanity cross-check, not primary since it lacks quotes/curses)
- **Verified JSONL Record Shapes:**
  - `type: "user"`:
    - Keys: `timestamp`, `sessionId`, `cwd`, `gitBranch`, `isSidechain`, `uuid`, `parentUuid`, `message: { role: "user", content }`
    - **CRITICAL GOTCHA #1 (Tool Results Are Tagged `type: "user"`):** When Claude receives a tool output, it logs a `type: "user"` line whose `message.content` is an array containing ONLY `{ type: "tool_result", ... }`. **Do NOT count these as human prompts!** Only count as a user prompt when `typeof content === "string"` OR `content.some(b => b.type === "text" && b.text.trim())` (and skip `isSidechain === true` subagent prompts from human prompt/curse counts while optionally counting subagent spawns as a fun stat!).
  - `type: "assistant"`:
    - Keys: `timestamp`, `sessionId`, `requestId`, `effort`, `cwd`, `gitBranch`, `message: { id, model, role, content, stop_reason, usage }`
    - `message.usage`: `input_tokens`, `output_tokens`, `cache_creation_input_tokens`, `cache_read_input_tokens`, `service_tier`, `speed`
    - `message.content`: array of blocks (`text`, `tool_use` with `.name`, `thinking`)
    - **CRITICAL GOTCHA #2 (Duplicate `message.id` Token Double-Counting):** Observed directly on Satyam's machine: a single JSONL had **12 assistant lines** representing only **8 unique `message.id`s** (separate streaming/content blocks share the same `message.id` and repeat `usage`). **Always deduplicate token usage by `message.id` (or `requestId`)**—keep the record with the maximum `output_tokens` (or last occurrence) per `message.id`!
    - **CRITICAL GOTCHA #3 (`<synthetic>` models):** Ignore `model` values starting with `<` (e.g., `<synthetic>`, matching `whats-up/ModelResolver.swift:468`).

### 2.2 OpenAI Codex — CLI & Desktop App (`codex`) — Verified Empirically
- **Paths (all OSes):**
  - Rollout transcripts: `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl` (and `~/.codex/sessions/rollout-*.jsonl` for older layouts)
  - Codex compresses older rollouts to `rollout-*.jsonl.zst` in place, and moves archived ones to `~/.codex/archived_sessions/`. Read all of them, once per rollout name. `CODEX_HOME` overrides `~/.codex`.
  - Thread metadata DB (optional enrichment): `~/.codex/state_5.sqlite` (`threads` table: `id`, `rollout_path`, `model`, `tokens_used`, `reasoning_effort`, `cwd`, `git_branch`, `created_at_ms`)
  - Prompt history (fallback only): `~/.codex/history.jsonl` (`session_id`, `text`, `ts`)
- **Verified JSONL Record Shapes:**
  - `type: "session_meta"` → `payload`: `session_id`, `cwd`, `git`, `cli_version`, `model_provider`, `originator`, `source`, `parent_thread_id`
  - `type: "turn_context"` → `payload`: `model`, `effort`, `cwd`, `turn_id` (track latest active model for subsequent items)
  - `type: "response_item"` → `payload`:
    - `payload.type === "message"` with `payload.role` (`"user"` | `"assistant"`) and `payload.content` (array of `{ type: "input_text" | "output_text", text }`). Note: skip system/developer instruction injections (check `metadata.client_authored` or strip `<environment_context>` / `<INSTRUCTIONS>` blocks before prompt/curse analysis!).
    - `payload.type === "custom_tool_call"` or `"function_call"` → `payload.name` (tool call stats!).
  - `type: "token_usage_record"` → `payload`: `model`, `response_id`, `usage: { input_tokens, cached_input_tokens, cache_write_input_tokens, output_tokens, reasoning_output_tokens, total_tokens }`
  - `type: "event_msg"` → `payload`:
    - `payload.type === "token_count"` → `payload.info.total_token_usage` (cumulative) + `last_token_usage`
    - `payload.type === "turn_aborted"` → `reason`, `duration_ms` (**fun signal:** user rage-aborted / interrupted the agent!)
    - `payload.type === "task_complete"` → `duration_ms`, `time_to_first_token_ms`
- **CRITICAL DEDUP GOTCHA:** Both `token_usage_record` AND `event_msg/token_count` appear in the same rollout file!
  - Prefer `token_usage_record` deduplicated by `payload.response_id`.
  - Older Codex versions only write `token_count`. Until a rollout's first `token_usage_record`, count the growth in `total_token_usage`; a session continued after an upgrade has both.
  - Forks and subagents open with their parent's running total (written as the file is created). Treat it as a baseline, not as usage.
  - `output_tokens` already includes `reasoning_output_tokens`, and `input_tokens` includes `cached_input_tokens`.

### 2.3 Antigravity (`antigravity`) — Verified Empirically
- **Paths (all OSes):**
  - Primary transcripts: `~/.gemini/antigravity/brain/<conversation-id>/.system_generated/logs/transcript.jsonl`
  - Fallback full transcripts (if needed): `transcript_full.jsonl` in the same folder (use `transcript.jsonl` first—it is compact and contains full user inputs and token metrics without bloated tool output payloads!).
  - Optional metadata DB: `~/.gemini/antigravity/conversation_summaries.db`
- **Verified JSONL Record Shapes:**
  - `type: "USER_INPUT"`:
    - Keys: `content`, `created_at` (ISO timestamp), `source`, `status`, `step_index`, optional `media`
    - Note: filter/strip internal `<USER_REQUEST>` wrapper tags if present, and ignore automated system wakeups (`source` != user if tagged, or empty content).
  - `type: "PLANNER_RESPONSE"`:
    - Keys: `model`, `input_tokens`, `output_tokens`, `cache_read_tokens`, `created_at`, `tool_calls` (array of tool invocations), `thinking`, `status`, `step_index`
    - Direct exact token accounting—one record per planner step!

### 2.4 Pi Coding Agent (`pi`) — Verified Empirically
- **Paths (all OSes):**
  - Respect env vars from `whats-up/ModelResolver.swift:269-270`:
    - `agentDir = process.env.PI_CODING_AGENT_DIR ?? "~/.pi/agent"`
    - `sessionRoot = process.env.PI_CODING_AGENT_SESSION_DIR ?? "${agentDir}/sessions"`
  - Session files: `${sessionRoot}/<--encoded-cwd-->/<timestamp>_<uuid>.jsonl`
- **Verified JSONL Record Shapes:**
  - `type: "session"` → `id`, `cwd`, `timestamp`, `version`
  - `type: "model_change"` → `modelId`, `provider`, `timestamp`
  - `type: "thinking_level_change"` → `thinkingLevel`, `timestamp`
  - `type: "message"` → `timestamp`, `message`:
    - `role === "user"`: `content` (string or `[{ type: "text", text }]`)
    - `role === "assistant"`: `model`, `provider`, `api`, `thinkingLevel`, `durationMs`, `stopReason`, `content` (extract `toolCall` blocks for tool counts), `usage`:
      - `input`, `output`, `cacheRead`, `cacheWrite`, `cacheWrite1h`, `reasoning`, `totalTokens`
      - **`usage.cost`: `{ input, output, cacheRead, cacheWrite, total, totalFromProvider }` (exact USD cost!)**
    - `role === "toolResult"`: skip from human prompts; optionally count `isError` for tool failure stats!

### 2.5 Pi Durable (`pi_durable`) — Verified Empirically from `pi-durable-bots`
- **How it's stored:**
  - Unlike Pi CLI, `@earendil-works/pi-durable` apps choose their own SQLite file path (e.g., `pi-durable-bots` stores bots/chats in a configurable SQLite DB).
  - **Discovery Strategy:**
    1. Explicit CLI flag: `--pi-durable-db <path>` (repeatable) and env var `PI_DURABLE_DB`.
    2. Smart auto-scan of common locations (`~/.pi-durable/*.sqlite`, `~/.local/share/pi-durable/*.sqlite`, `~/.config/pi-durable*/*.db`, plus any `.sqlite`/`.db` in cwd or `~/.pi/` that matches the signature check).
  - **Signature Verification (zero false positives):** Query `sqlite_master` for tables `durable_metadata`, `conversations`, and `entries` (supports optional prefix via `LIKE '%durable_metadata'`).
  - **Verified Schema (`migrations.js` + `chats.ts`):**
    - `SELECT conversation_id, record FROM entries ORDER BY conversation_id, id ASC`
    - Each `record` JSON has `kind` (`"pi.user"`, `"pi.assistant"`, `"pi.tool-result"`) and `model[0]` containing `{ role, content, timestamp, model, provider, usage, stopReason, toolName, isError }`.
    - Filter out automated routine messages (skip synthetic/cron prefixes where applicable) so only real user interactions count as human prompts.

### 2.6 Cursor (`cursor`) — Ecosystem Verified + Multi-GB Safety
- **Paths:**
  - macOS: `~/Library/Application Support/Cursor/User/globalStorage/state.vscdb` (+ `workspaceStorage/*/state.vscdb` for older builds)
  - Linux: `~/.config/Cursor/User/globalStorage/state.vscdb`
  - Windows: `%APPDATA%\Cursor\User\globalStorage\state.vscdb`
- **Schema:**
  - Table `cursorDiskKV (key TEXT UNIQUE, value BLOB)`:
    - `composerData:<composerId>` → session metadata (`createdAt`, `lastUpdatedAt`, `name`, `fullConversationHeadersOnly`)
    - `bubbleId:<composerId>:<bubbleId>` → message node (`type`: `1` = user, `2` = assistant; `text` / `rawText`; `createdAt`; `modelInfo` / `tokenCount` when present; `toolFormerData` for tool calls)
  - Table `ItemTable (key TEXT UNIQUE, value BLOB)`:
    - Legacy `aiService.prompts` (JSON array of `{ text, commandType }`) if `cursorDiskKV` has no rows.
- **CRITICAL PERFORMANCE GUARD:**
  - Cursor's `state.vscdb` routinely grows to **5–30 GB** due to `agentKv:blob:*` and `checkpointId:*`.
  - **NEVER `SELECT * FROM cursorDiskKV`!**
  - Always query strictly with indexed prefix range scans:
    ```sql
    SELECT key, value FROM cursorDiskKV
    WHERE key >= 'bubbleId:' AND key < 'bubbleId;'
    ```
    (Range scan `>= 'bubbleId:' AND < 'bubbleId;'` uses SQLite's PRIMARY/UNIQUE B-tree index in milliseconds instead of a full-table scan across 20 GB of `agentKv:blob:` rows!)
  - Must run on Tier-1 (`node:sqlite`) or Tier-2 (`sqlite3` CLI); skip under WASM `sql.js` if file >256 MB.

### 2.7 OpenCode (`opencode`) — Ecosystem Verified
- **Paths:**
  - Respect env vars: `OPENCODE_DB` or `OPENCODE_DATA`
  - macOS / Linux: `~/.local/share/opencode/opencode.db` (plus legacy `~/.local/share/opencode/storage/session/**/*.json` + `message/**/*.json`)
  - Windows: `%LOCALAPPDATA%\opencode\opencode.db`
- **Schema (SQLite):**
  - `session` (`id`, `parent_id`, `directory`, `time_created`, `time_updated`)
  - `message` (`id`, `session_id`, `data` JSON containing `role`, `modelID`, `providerID`, `tokens: { input, output, reasoning, cache: { read, write } }`, `cost`, `time`)
  - `part` (`id`, `message_id`, `data` JSON containing `type: 'text' | 'tool' | 'reasoning'`, `text`, `tool`)

### 2.8 Tier-2 Harnesses (Quick Reference for Adapters)

| Harness | Paths | Format & Key Fields |
| :--- | :--- | :--- |
| **Gemini CLI** | `~/.gemini/tmp/<hash>/chats/*.json`, `~/.config/gemini-cli/sessions/*` | JSON session files with `messages[]` (`type`/`role`, `content`, `timestamp`, `tokens`, `model`) |
| **Hermes Agent** | `${HERMES_HOME:-~/.hermes}/state.db` | SQLite (`sessions`, `messages` tables) |
| **Cline** | `~/Library/Application Support/Code/User/globalStorage/saoudrizwan.claude-dev/tasks/<id>/` (Linux `~/.config/Code/...`, Win `%APPDATA%\Code\...`) + `~/.cline/data/` | `api_conversation_history.json` (`role`, `content`) + `ui_messages.json` (timestamps, `api_req_started` JSON with exact `tokensIn`, `tokensOut`, `cacheReads`, `cacheWrites`, `cost`) |
| **Roo Code** | Same VS Code `globalStorage/rooveterinaryinc.roo-cline/tasks/<id>/` | Identical schema to Cline |
| **Goose** | `~/.local/share/goose/sessions/sessions.db` (Win `%APPDATA%\Block\goose\data\sessions\sessions.db`) + legacy `.jsonl` | SQLite `sessions` + `messages` tables |
| **Amp** | `~/.local/share/amp/threads/T-*.json` | One JSON per thread (`id`, `created`, `messages[]`) |
| **GitHub Copilot CLI** | `~/.copilot/session-state/<session-id>/events.jsonl` + `workspace.yaml` | JSONL events (`user.message`, `assistant.message`, `tool.execution_start`) |
| **Aider** | `.aider.chat.history.md` inside discovered project roots (from other adapters' `cwd`s + `~/Desktop/Projects`, `~/Projects`, `~/code` max depth 2) | Markdown split on `#### ` (user prompt) vs assistant blocks with `# aider chat started at YYYY-MM-DD HH:MM:SS` timestamps |
| **Windsurf (Cascade)** | `~/.codeium/windsurf/cascade/*.pb` | Protobuf/encrypted cache; count files + mtimes in target year ONLY (reported as `metadataOnly: true` so user sees Windsurf in their stack without broken/fake prompt stats) |
| **Herdr / T3 Code** | `~/.config/herdr`, `~/Library/Application Support/Herdr`, `~/.t3`, `T3CODE_HOME` | Multi-agent orchestrators; detected for "Orchestrator Stack" metadata without double-counting child Claude/Codex/Pi sessions |

---

## 3. Token Cost Normalization & Fallback Rules

- **Priority 1:** Use exact recorded USD cost when provided by the harness (Pi `usage.cost.total`, Cline/Roo `cost`, OpenCode `cost`).
- **Priority 2:** Compute from exact recorded tokens (`input`, `output`, `cacheRead`, `cacheWrite`, `reasoning`) using a static 2026 model pricing table in `packages/shared/src/pricing.ts` (matched by normalized model family: `claude-opus`, `claude-sonnet`, `claude-haiku`, `gpt-5`/`gpt-6`/`codex`, `gemini-2.5`/`gemini-3`, `deepseek`, `qwen`, etc., with sensible default fallback).
- **Priority 3 (Harnesses without token counts, e.g., Cursor older bubbles / Aider):** Estimate tokens via `Math.ceil(chars / 4)` and mark `tokensEstimated: true` on that harness entry so transparency is maintained.
- **Model Name Normalization:** Strip provider prefixes (`anthropic/`, `openai-codex/`, `openrouter/`) and date suffixes for clean display while preserving raw family mapping (reusing `ModelResolver.cleanModelName` rules from `whats-up`).

---

## 4. Optional Fast Git Signal Scanner (`packages/cli/src/git.ts`)

Instead of crawling the entire filesystem (slow + creepy):
1. Collect the unique `cwd` directories observed in parsed 2026 agent sessions (capped at top 40 unique git roots).
2. Read the user's `git config --global user.email` (never uploaded—used locally to filter `--author`).
3. Run fast `git log --since="2026-01-01" --until="2026-12-31T23:59:59" --format="%at|%s" --author=<email>` (with a 1.5s timeout per repo, max 8s total) to compute:
   - Total commits pushed in AI-assisted repos
   - Late-night commits (00:00–04:59)
   - `"fix"` / `"wip"` / `"revert"` / `"oops"` commit counts
   - Co-authored-by AI commits (`Co-Authored-By: Claude`, `Codex`, etc.)
4. Can be disabled via `--no-git`.
