# AgentRecap — Data Contract & Content/Style Handoff Spec

This file defines the **strict boundary** between:
- **Core Platform (CLI + API + DB + Sharing + Public Gallery)** — specified in `PLAN.md` and `HARNESS_RESEARCH.md`.
- **Content Architecture (9-Card Story Arc, Backup Cards, Humor, Dictionaries, Archetypes, Badges, Performance Review, Copy Slots)** — finalized in `CONTENT_SPEC.md`.
- **Visual Style (Design System, Palette, Typography, Motion, Card & OG Layouts)** — owned by the separate Visual Style agent (`STYLE_SPEC.md`).

---

## 1. Internal Normalized Event Stream (Local-Only, Never Uploaded)

Every harness adapter yields a stream of `NormalizedEvent` records in memory. Raw prompt text exists **only during the local scan pass** and is discarded before any network call.

```ts
export type HarnessId =
  | "claude_code"
  | "codex"
  | "antigravity"
  | "pi"
  | "pi_durable"
  | "cursor"
  | "opencode"
  | "gemini_cli"
  | "hermes"
  | "cline"
  | "roo_code"
  | "goose"
  | "amp"
  | "copilot"
  | "aider"
  | "windsurf";

export interface NormalizedEvent {
  harness: HarnessId;
  sessionId: string;           // scoped to harness
  timestampMs: number;         // unix epoch ms
  role: "user" | "assistant" | "system_event";
  isSidechain?: boolean;       // subagent turn (counted separately from human prompts)

  // Local-only text (NEVER serialized into payload; used only for metrics & opt-in quote selection)
  userText?: string;
  assistantCharCount?: number;

  // Attribution & usage
  model?: string;              // normalized model id, e.g. "claude-opus-4-6", "gpt-5-codex"
  provider?: string;           // e.g. "anthropic", "openai", "google"
  thinkingLevel?: string;      // e.g. "low" | "medium" | "high" | "max"
  dedupKey?: string;           // message.id / response_id for token deduplication
  tokens?: {
    input: number;
    output: number;
    cacheRead?: number;
    cacheWrite?: number;
    reasoning?: number;
    estimated?: boolean;
  };
  costUsd?: number;            // exact if harness logged it
  durationMs?: number;         // assistant turn duration if logged

  // Actions & interruptions
  toolCalls?: string[];        // e.g. ["Bash", "Edit", "Read", "Grep"]
  toolErrors?: number;
  abortedByUser?: boolean;     // e.g. Codex turn_aborted / Esc cancel

  // Privacy-safe project identity
  projectHash?: string;        // sha256(normalizedCwd).slice(0, 12)
}
```

---

## 2. Uploaded Summary Payload (`RecapPayloadV1`)

This is the **exact JSON schema (~2–4 KB)** sent to `POST /api/recaps` (and viewable by the user via pressing `v` in the CLI). Zero raw transcripts, zero code, zero file paths, zero repo names.

```ts
export interface RecapPayloadV1 {
  schemaVersion: 1;
  year: number;                      // 2026
  generatedAt: string;               // ISO timestamp
  timezoneOffsetMin: number;         // user local offset so hourly heatmap reflects their real clock

  // 1. Headline Totals
  totals: {
    sessions: number;
    prompts: number;                 // real human prompts (excludes tool_result & sidechains)
    subagentTurns: number;           // autonomous subagent turns spawned
    userWords: number;               // total words typed by user
    assistantWords: number;          // total words returned by AI (from assistantCharCount / 5 or outputTokens * 0.75)
    avgPromptWords: number;
    longestPromptWords: number;
    activeDays: number;              // 0..366
    activeMonths: number;            // 0..12 (months with >= 1 prompt)
    distinctProjects: number;        // count of unique local projectHashes
    totalTokens: number;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    reasoningTokens: number;
    estimatedUsd: number;
    tokensEstimatedPct: number;      // 0..100 (% of tokens estimated vs exact)
  };

  // 2. Harness & Orchestrator Breakdown (sorted descending by prompts)
  harnesses: Array<{
    id: HarnessId;
    sessions: number;
    prompts: number;
    tokens: number;
    estimatedUsd: number;
    firstSeenMonth: number;          // 0..11
    lastSeenMonth: number;           // 0..11
    metadataOnly?: boolean;          // true for Windsurf .pb fallback
  }>;
  orchestratorsDetected: string[];   // e.g. ["herdr", "t3_code"] — presence only

  // 3. Top Models (top 8 by turns/tokens)
  topModels: Array<{
    model: string;
    turns: number;
    tokens: number;
    estimatedUsd: number;
  }>;

  // 4. Rhythm, Streaks & Timing (all in user's local timezone)
  rhythm: {
    hourlyPrompts: number[];         // length 24 (index 0 = midnight..1am)
    weekdayPrompts: number[];        // length 7  (0 = Sun .. 6 = Sat)
    monthlyPrompts: number[];        // length 12 (0 = Jan .. 11 = Dec)
    monthlyTokens: number[];         // length 12
    peakHour: number;                // 0..23
    peakWeekday: number;             // 0..6
    peakMonth: number;               // 0..11
    peakDayDate?: string;            // "YYYY-MM-DD" (busiest single day)
    peakDayPrompts: number;
    peakDayTokens: number;           // total tokens burned on peakDayDate
    peakDayHarnesses: number;        // distinct harnesses active on peakDayDate
    longestStreakDays: number;
    longestBreakDays: number;        // max consecutive 0-prompt days between first and last active day ("Touch Grass Gap")
    longestSessionMin: number;
    longestSessionPrompts: number;
    nightOwlPct: number;             // % prompts between 00:00 and 04:59
    weekendPct: number;              // % prompts on Sat/Sun
    sundayEveningPct: number;        // % prompts on Sun 18:00..23:59
  };

  // 5. Humor, Tone, Friction & "Wasted Tokens" Signals
  behavior: {
    curseCount: number;              // total matched profanity/curse hits
    cursedPrompts: number;           // number of distinct prompts containing a curse
    politeCount: number;             // "please", "thanks", "thank you", "appreciate", "pls"
    apologyCount: number;            // "sorry", "my bad", "oops"
    allCapsPrompts: number;          // prompts >= 12 chars with >= 70% uppercase letters
    lowercasePromptsPct: number;     // 0..100 (% of prompts >= 10 alpha chars with zero uppercase letters)
    shortPromptsCount: number;       // prompts with 1..3 words ("fix", "continue", "no")
    manifestoPromptsCount: number;   // prompts with >= 200 words
    scopeCreepCount: number;         // "actually", "one more thing", "while you're at it", etc.
    exclamationCount: number;
    questionPrompts: number;
    retryLoopCount: number;          // rapid (<2m) correction loops ("no", "still broken", "revert", "wrong")
    wastedTokensEstimate: number;    // tokens consumed inside detected retry/argument loops
    abortedTurns: number;            // explicit interrupts/aborts where logged
    sameRepoSwitches: number;        // harness A -> harness B on same projectHash within 30 min ("Asked Dad")
    multiHarnessDays: number;        // distinct calendar days with >= 2 harnesses active ("Two-Timing Days")
    fastestCrashoutSec?: number;     // shortest seconds from session start to first curse (omitted if 0 curses)
    earlyPolitePct: number;          // 0..100 (% of prompts #1..3 in sessions containing a polite phrase)
    lateCursePct: number;            // 0..100 (% of prompts #12+ in sessions containing a curse)
    worstSpiral?: {                  // single highest-token consecutive retry loop (>= 3 retries)
      month: number;                 // 0..11
      hour: number;                  // 0..23
      prompts: number;
      wastedTokens: number;
      estimatedUsd: number;
      harness: HarnessId;
    };
    topCurseWords: Array<{ word: string; count: number }>;        // top 5 normalized dictionary stems
    topCatchphrases: Array<{ phrase: string; count: number }>;    // top 5 matched from curated phrase list
    harnessesMigrated?: {            // e.g., H1 top harness != H2 top harness ("cheated on X with Y")
      from: HarnessId;
      to: HarnessId;
      switchMonth: number;           // 0..11
    };
  };

  // 6. Tool Calls & Optional Git Impact
  tools: {
    totalToolCalls: number;
    maxToolCallsInOneTurn: number;   // max tool calls between two consecutive human prompts
    avgToolCallsPerPrompt: number;   // rounded to 1 decimal
    toolErrorCount: number;          // total failed tool executions where logged
    topTools: Array<{ name: string; count: number }>; // normalized buckets: bash, edit, read, search, web, mcp, etc.
  };
  git?: {                            // omitted if --no-git or no repos found
    reposScanned: number;
    commits: number;
    lateNightCommits: number;
    fixOrRevertCommits: number;
    coAuthoredAiCommits: number;
  };

  // 7. User-Approved Scrubbed Quote (strictly opt-in; omitted if user picks "None")
  highlightQuote?: {
    text: string;                    // scrubbed, max 180 chars
    harness: HarnessId;
    hour: number;                    // 0..23 (for "at 2 AM" comedic context)
    month: number;                   // 0..11
    category: "crashout" | "pleading" | "unhinged" | "polite";
  };

  // 8. Classification (computed from shared deterministic rules in CONTENT_SPEC.md)
  archetypeId: string;               // e.g. "three_am_goblin", "poly_agentic_cheater", ...
  agiVerdictId: "silicon_citizen" | "spared" | "probation" | "manual_labor" | "first_against_wall";
  badgeIds: string[];                // top 1–5 earned badges (ordered by priority), e.g. ["asked_dad", "allergic_to_clear"]
}
```

### Server-Enriched Response (`GET /api/recaps/[slug]`)
When the web app loads `/r/[slug]`, the API merges `RecapPayloadV1` with live global context:
```ts
export interface PromoLink {
  platform: "x" | "producthunt" | "website" | "github" | "linkedin";
  url: string; // validated https:// URL, max 200 chars
}

export interface HydratedRecapResponse {
  slug: string;
  visibility: "unlisted" | "public";
  createdAt: string;
  display: {
    displayName: string | null;      // mandatory when visibility === "public" (max 40 chars)
    githubVerified: boolean;         // TRUE only via GitHub OAuth (renders green verified check)
    githubUsername: string | null;   // only populated when githubVerified === true
    githubAvatarUrl: string | null;  // only populated when githubVerified === true
    promoLinks: PromoLink[];         // optional (max 5), available to both verified & guest users
  };
  payload: RecapPayloadV1;
  percentiles: {                     // computed from global_stats buckets (shown once total_recaps >= 50)
    tokensTopPct?: number;           // e.g. 8 => "Top 8% of token burners"
    cursesTopPct?: number;           // e.g. 12 => "Cursed more than 88% of devs"
    promptsTopPct?: number;
    sampleSize: number;
  };
}
```

---

## 3. Public API Contract (Between CLI, Web UI & Showcase)

| Endpoint | Method | Purpose | Auth / Guard |
| :--- | :--- | :--- | :--- |
| `/run` | `GET` | Serves auditable POSIX shell shim (`text/plain`) | Public, edge-cached |
| `/api/recaps` | `POST` | Validates `RecapPayloadV1` + consistency checks, stores recap, increments `global_stats`, returns `{ slug, url, manageToken }` | IP rate limit (5/hr) + Zod + content filter |
| `/api/recaps` | `GET` | Public Showcase feed (`?sort=featured\|recent\|tokens\|curses\|polite\|harnesses\|streak&harness=...&archetype=...&hasQuote=1&cursor=...`) | Returns ONLY `visibility='public' AND moderation_status='approved'` |
| `/api/recaps/[slug]` | `GET` | Returns `HydratedRecapResponse` (increments `view_count` async) | Returns 404 if hidden/deleted |
| `/api/recaps/[slug]` | `PATCH` | Toggles `visibility` (`unlisted` ↔ `public`) and updates `displayName` (mandatory for public) and optional `promoLinks` (`https://` only, max 5) | Requires `Authorization: Bearer <manageToken>` matching `manage_token_hash` |
| `/api/auth/github/start` & `callback` | `GET` | Optional 1-click GitHub OAuth to set `github_verified = true`, `github_username`, and `github_avatar_url` on a recap (grants green check badge) | Signed OAuth state bound to `slug` + `manageToken` |
| `/api/recaps/[slug]` | `DELETE` | Hard-deletes recap row + revalidates `/r/[slug]` and `/api/og/[slug]` | Requires `Authorization: Bearer <manageToken>` |
| `/api/recaps/[slug]/report` | `POST` | Flags an abusive public card (auto-hides at 3 distinct reports) | IP rate limit + dedup |
| `/api/og/[slug]` | `GET` | Dynamic PNG (`?format=landscape` 1200×630 default, `?format=story` 1080×1350, `?download=1` sets `Content-Disposition: attachment`) | Edge-cached (`s-maxage=86400`) |
| `/api/stats/global` | `GET` | Global Pulse numbers for landing page & leaderboard benchmarks | Edge-cached (`s-maxage=60`) |
| `/api/waitlist` | `POST` | Saves email for Wakey (Jan 2027) subtle footer CTA | IP rate limit (5/hr) + email validation |
| `/api/admin/moderate` | `POST` | Hide/approve/feature a slug from phone on launch day | Requires `ADMIN_SECRET` bearer token |

---

## 4. Handoff Status: Content (Finalized) vs. Visual Style (Next)

### 4.1 Content Architecture — Finalized in `CONTENT_SPEC.md`
All narrative decisions, slide count (**9 cards** + 4-card Ghost Mode fallback), card-by-card copy, backup cards, local dictionaries, scale analogies, AGI survival formula, 11+ archetypes, 17 badges, Annual Performance Review generator, X share templates, and Leaderboard Yearbook Superlatives are locked in **[CONTENT_SPEC.md](./CONTENT_SPEC.md)**.

**Additional Zod Consistency Invariants (enforce in `packages/shared`):**
- `totals.activeMonths` in `0..12`; `rhythm.longestBreakDays` in `0..365`
- `behavior.shortPromptsCount + behavior.manifestoPromptsCount <= totals.prompts`
- `behavior.multiHarnessDays <= totals.activeDays`
- `behavior.sameRepoSwitches <= totals.prompts`
- `behavior.lowercasePromptsPct`, `earlyPolitePct`, `lateCursePct`, `rhythm.sundayEveningPct` all in `0..100`
- `behavior.worstSpiral.wastedTokens <= totals.totalTokens` (when present)

### 4.2 Explicit Responsibilities for the Separate Visual Style Agent
When you spin up the Visual Style agent, point it at `PLAN.md`, `DATA_CONTRACT.md`, and `CONTENT_SPEC.md` and ask it to produce **`STYLE_SPEC.md`** covering:

1. **Brand Direction & Visual System:**
   - Exact color palette, typography pairing, motion/transition feel, dark-mode surface language, and strict anti-"AI slop" craft standards.
2. **Card Visual Design & Motion Choreography:**
   - Layout and visual hierarchy for Cards 1–9 (and Ghost Mode) using the exact content slots and character budgets in `CONTENT_SPEC.md`.
3. **Shareable Card Layouts:**
   - Wireframe/spec for the `1200×630` Twitter/X OG PNG card, the `1080×1350` Story PNG card, the compact **Terminal ANSI card**, the **Landing Page** hero + Global Pulse strip, and the **Public Gallery grid card**.
