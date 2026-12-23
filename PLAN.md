# AgentRecap — Master Technical, Distribution & Architecture Plan

Written 23 December 2026.  
Location: `~/Desktop/Projects/producthunt-apps/agentrecap/`

This document covers the **end-to-end architecture, execution model, script publishing, website hosting, sharing mechanics, public showcase/gallery, privacy & security model, and launch execution**.

Related docs in this folder:
- **[HARNESS_RESEARCH.md](./HARNESS_RESEARCH.md)** — Complete empirical research from `~/Desktop/Projects/whats-up`, local machine schemas, and ecosystem specs across 15+ AI harnesses and coding agents.
- **[DATA_CONTRACT.md](./DATA_CONTRACT.md)** — Versioned JSON payload (`RecapPayloadV1`), locally computed signals, and explicit handoff boundaries for Content & Visual Style.
- **[CONTENT_SPEC.md](./CONTENT_SPEC.md)** — Finalized 9-card story arc, backup cards, local dictionaries, scale analogies, AGI survival formula, archetypes, badges, Performance Review generator, and share/gallery copy slots.

---

## 1. Executive Summary & Core Decisions

| Question | Decision | Why |
| :--- | :--- | :--- |
| **Execution mechanism** | **Single-file TypeScript CLI (`npx agentrecap`)** + tiny POSIX web shim (`curl -fsSL https://<domain>/run \| sh`) + non-interactive **Agent Mode** (`--agent` / `!isTTY`) | Zero app install friction, cross-platform (macOS/Linux/Windows), handles multi-GB SQLite & JSONL logs cleanly without Bash fragility, and actually works when a user asks Claude Code / Codex / Antigravity to run it. |
| **Where the script is published** | **1. npm** (`agentrecap`, with GitHub Actions `--provenance`)<br>**2. Public GitHub Repo + Releases** (`satyam-mishra-pce/agentrecap`, MIT)<br>**3. Website `/run` endpoint** (auditable ~35-line POSIX shim) | `npx` is zero-friction for 90% of devs; public MIT source + npm provenance eliminates supply-chain suspicion when scanning local AI transcripts. |
| **Where the website lives** | **Next.js App Router on Vercel** + **Spaceship custom domain** + **Supabase Postgres** (RLS on, service-role-only API routes) | Matches your proven `producthunt-apps/until` stack—zero new infra accounts, pennies/free-tier at viral scale, built-in `next/og` edge-cached image generation, and real SQL filtering/sorting for the Public Gallery. |
| **How sharing works** | **Short unguessable link (`/r/<slug>`)** storing only the ~2–4 KB anonymized summary JSON (never raw logs), backed by dynamic `1200×630` + `1080×1350` OG PNG cards (`/api/og/[slug]`) + zero-login ephemeral owner management (`#manage=<token>` stripped on mount) | URL `#hash` encoding breaks X/Slack/Discord `og:image` unfurls. Storing tiny anonymized JSON server-side unlocks rich social cards, downloads, and instant delete/visibility toggles without requiring OAuth sign-in. |
| **Public Showcase on website** | **Opt-in Public Gallery (`/gallery`) + Leaderboards (`/leaderboard`) + Live Global Pulse** | Users opt in during CLI prompt *or* on their preview page. **Display name is mandatory**; **GitHub OAuth verification is optional** (grants a green verified check—the sole legit-identity signal). Both verified and guest users can optionally add **promo links** (X, Product Hunt, Personal Website, etc.) rendered as clickable icons at the bottom of their Recap. |
| **Privacy & Cost model** | **100% local parsing & analytics, zero server-side LLM calls** | Raw prompts, code, and paths never leave the user's machine. Zero LLM API bill even if 100,000 developers run it on launch day. |

---

## 2. Execution Model: Why a Zero-Native CLI + Web Shim Beats Everything Else

You noted an app doesn't make sense for a one-off seasonal utility—100% agreed. A desktop `.app` adds download/Gatekeeper/notarization friction and locks out Linux/Windows users.

### Comparing the Script Options

| Approach | Pros | Fatal Flaws | Verdict |
| :--- | :--- | :--- | :--- |
| **Raw Bash + Python script (`curl \| sh`)** | Zero npm needed | Fragile across macOS/Linux/Windows; ugly TUI; `curl \| bash` triggers instant security backlash when reading `~/.claude` / Cursor DBs | ❌ Not primary |
| **MCP server only** | Neat agent integration | High setup friction (editing MCP configs) just to run a once-a-year tool | ❌ Too much friction |
| **Node/TS single-file CLI (`npx agentrecap`)** | Already installed on ~95% of coding-agent machines; clean streaming JSONL + `node:sqlite`; rich TUI; cross-platform; inspectable on npm/GitHub | Slight cold-start (1–2s); rare devs without Node | ✅ **Primary** |
| **Tiny `/run` POSIX shim (`curl -fsSL ... \| sh`)** | Works for curl muscle-memory; lets users inspect `curl https://<domain>/run` | Should only bootstrap the exact same audited CLI bundle | ✅ **Secondary** |
| **"Ask your AI agent" prompt** | Viral gimmick; zero typing; fits the product theme | Fails if CLI hangs on interactive TTY prompts! | ✅ **Built-in mode** |

### The 3 Entry Points (All Running the Exact Same Audited Code)

1. **Primary (Terminal):**
   ```bash
   npx agentrecap
   # also works: bunx agentrecap / pnpx agentrecap
   ```
2. **Secondary (Web Shim):**
   ```bash
   curl -fsSL https://<domain>/run | sh
   ```
   - A tiny, readable ~35-line shell script served at `GET /run` (`Content-Type: text/plain; charset=utf-8`).
   - Checks for `bunx` → `npx` → standalone `node` + GitHub Release `agentrecap.mjs` verified against `SHA256SUMS.txt`.
3. **Tertiary ("Tell Your Coding Agent"):**
   On the landing page, a 1-click copy tab:
   > *"Run `npx agentrecap --agent` in my terminal and show me my 2026 AI Recap."*
   - **Critical Non-TTY Behavior:** When `--agent` is passed OR `!process.stdin.isTTY`, the CLI **never blocks waiting for stdin**. Instead it:
     1. Scans all harnesses locally in 2–6 seconds.
     2. Outputs a clean summary (Markdown/table or `--json`) straight to stdout so the user's AI agent can display or roast them in-chat!
     3. Writes an optional zero-upload local preview (`--local-html`) OR prints the exact explicit command the user can approve/run to publish:
        - `npx agentrecap --publish` (unlisted link)
        - `npx agentrecap --publish --public --handle @username` (public showcase)

### Critical CLI Engineering Constraints (Learned from `whats-up` + Real Logs)

1. **Zero Native Addons (`node-gyp` Ban):**
   Never depend on `better-sqlite3` (breaks constantly under `npx` across Node ABIs/CPUs). Use a **3-tier SQLite reader** (`packages/cli/src/sqlite.ts`):
   - **Tier 1 (Preferred):** Node 22.5+ built-in `node:sqlite` (`new DatabaseSync(path, { readOnly: true })`). Native C speed, zero build step, streams multi-GB DBs (like Cursor's 10–30 GB `state.vscdb`) in <50 MB RAM.
   - **Tier 2 (macOS/Linux fallback for Node 18–21):** Spawn system `sqlite3 -readonly -json` (preinstalled on every Mac and most Linux boxes) using safe parameterized/read-only queries.
   - **Tier 3 (Windows fallback for Node <22.5):** Pure WASM `sql.js` **strictly guarded by file size `< 256 MB`** (avoids OOM crash on bloated Cursor DBs; prints a clean non-fatal note suggesting Node 22+ if skipped).
2. **Streaming JSONL Parsing (`fs.createReadStream` + `readline`):**
   Power users easily accumulate 500 MB–2 GB of `.jsonl` files across Claude Code, Codex, Pi, and Antigravity. Never `fs.readFileSync` full session files.
3. **Single Bundled Artifact (`tsup`):**
   Bundle `packages/cli` into a single ESM file (`dist/cli.mjs`, target <150 KB gzipped) with minimal dependencies (`@clack/prompts`, `picocolors`, `zod` or hand-rolled lightweight validator) so `npx agentrecap` boots in <1.5 seconds.
4. **Adapter Isolation & Strict Read-Only Guarantee:**
   Every harness adapter runs inside `try/catch` with per-adapter timeouts and strictly read-only file/DB opens (`r` / `SQLITE_OPEN_READONLY`). One schema change or locked DB never crashes the whole run.

---

## 3. End-to-End User Flow

```text
User runs `npx agentrecap` (or asks their agent)
   │
   ▼
[1. Local Discovery & Streaming Scan — 100% Offline, 2–8s]
   Checks known macOS / Linux / Windows paths + env vars (from whats-up research)
   Displays live progress per detected harness:
     ✓ Claude Code    412 sessions · 6,842 prompts
     ✓ Codex           94 sessions · 1,810 prompts
     ✓ Antigravity     74 sessions · 1,405 prompts
     ✓ Pi              68 sessions · 1,120 prompts
     ✓ Cursor         189 sessions · 3,120 prompts
     · OpenCode / Hermes / Goose / Amp / Cline / Roo / Copilot / Gemini CLI / Aider
   (Optional fast git log scan on discovered workspace roots for commits/reverts)
   │
   ▼
[2. Local Analytics & PII Scrubbing — Still 100% Offline]
   Computes RecapPayloadV1 (~2–4 KB JSON):
   totals, harness splits, model splits, tokens, cost, hourly/monthly rhythm,
   streaks, tool calls, abort/retry loops, politeness vs. curse counts,
   top candidate redacted quotes (auto-scrubbed for secrets/paths/emails)
   │
   ▼
[3. Instant Terminal Summary]
   Prints a compact ASCII/Unicode Recap card right in the terminal.
   Works even with `--offline` or no internet!
   │
   ▼
[4. Opt-In Publish Flow (Interactive TTY)]
   a) Quote Picker (optional):
      "Include a scrubbed crashout quote on your card?"
      › None (stats only) [recommended default if user wants max privacy]
      › "bro i literally begged you not to touch auth.ts" (Claude Code · 2:14 AM)
      › [candidate 2] / [candidate 3]
   b) Visibility Choice:
      "How should we share your Recap?"
      › Unlisted link only (anyone with link can view) [default]
      › Public — list on agentrecap.dev/gallery & leaderboards
      › Local only — don't upload anything (saves ./agentrecap-2026.html)
      (Press `v` at any time to inspect the exact ~2 KB JSON payload before upload)
   c) If Public (or anytime later on the web Owner Bar):
      - **Display Name (mandatory):** e.g. `"Satyam"` (max 40 chars).
      - **Optional Verified GitHub:** *"Post as verified GitHub user? (Adds a green verified check — optional)"* → If yes, completes 1-click GitHub OAuth on the web page to attach verified `githubUsername` + avatar + green check. If no, posts as an unverified guest.
      - **Optional Promo Links (available for both Verified & Guest):** *"Want to promote your X, Product Hunt, or Personal Website at the bottom of your Recap? [y/N]"* → If yes, add up to 5 links (`x`, `producthunt`, `website`, `github`, `linkedin`), rendered as clickable icons at the bottom of their Recap!
   │
   ▼
[5. Upload Tiny Summary & Open Browser]
   POST https://<domain>/api/recaps → { slug, url, manageToken }
   Saves { slug, url, manageToken, visibility } to ~/.agentrecap/last-publish.json (0600)
   Opens https://<domain>/r/<slug>#manage=<manageToken> in default browser
   │
   ▼
[6. Browser Experience (/r/<slug>)]
   • On mount, client strips `#manage=<token>` via `history.replaceState` into `sessionStorage`
     (so copying the address bar NEVER leaks the manage token!).
   • User clicks/swipes through the interactive Recap story → final Bento Summary Card.
   • Owner Bar (visible only to creator in this browser session):
     - Toggle: "Feature on Public Gallery" (adds/removes from `/gallery` + edit `@handle`)
     - Button: "Delete my Recap" (hard deletes row + purges OG cache)
   • Share Actions:
     - "Share on X" (pre-filled tweet + `/r/<slug>` link with live 1200×630 OG card unfurl)
     - "Download PNG" (1200×630 landscape & 1080×1350 story formats)
     - "Copy Link"
   • Subtle footer CTA:
     - "Try it yourself: `npx agentrecap`"
     - "Coming Jan 2027 from the maker: Wake your sleeping MacBook with the lid shut → Wakey waitlist"
```

---

## 4. Where Everything Lives (Publishing & Infrastructure)

### 4.1 Repository Structure (Single Monorepo)

Create a single public MIT repository: `github.com/satyam-mishra-pce/agentrecap` (local workspace: `~/Desktop/Projects/producthunt-apps/agentrecap/`).

```text
agentrecap/
├── PLAN.md                      # This master plan
├── HARNESS_RESEARCH.md          # Complete harness path/schema/dedup guide
├── DATA_CONTRACT.md             # Versioned JSON contract + Content/Style handoff
├── pnpm-workspace.yaml
├── package.json
├── packages/
│   ├── shared/                  # Shared Zod schemas, RecapPayloadV1 types, harness metadata,
│   │                            # consistency validators, pricing table, slur/secret scrubbers
│   └── cli/                     # Publishable npm package (`agentrecap`)
│       ├── package.json         # bin: { "agentrecap": "./dist/cli.mjs" }
│       ├── tsup.config.ts       # Bundles single zero-native-addon ESM CLI
│       └── src/
│           ├── index.ts         # CLI flags, TTY vs --agent detection, Clack flow
│           ├── sqlite.ts        # 3-tier reader (node:sqlite → sqlite3 CLI → sql.js <256MB)
│           ├── scanner.ts       # Parallel adapter runner with timeouts & error isolation
│           ├── adapters/        # One file per harness (claude-code, codex, antigravity, pi,
│           │                    # pi-durable, cursor, opencode, hermes, gemini-cli, cline,
│           │                    # roo-code, goose, amp, copilot, aider, windsurf)
│           ├── git.ts           # Optional fast git commit/revert scan on discovered repos
│           ├── analytics/       # Aggregation, streaks, retry-loop waste, curse/politeness,
│           │                    # quote scorer, PII scrubber
│           ├── terminal-card.ts # Pretty local ANSI card + --local-html fallback
│           └── publish.ts       # POST /api/recaps, --delete, --make-public, local state file
├── apps/
│   └── web/                     # Next.js App Router app deployed to Vercel
│       ├── app/
│       │   ├── page.tsx         # Landing page (`npx` copy, agent prompt, live global pulse,
│       │   │                    # featured gallery preview, privacy proof)
│       │   ├── r/[slug]/page.tsx       # Interactive Recap story + share card + owner bar
│       │   ├── gallery/page.tsx        # Public Showcase (filter/sort/search/cards)
│       │   ├── leaderboard/page.tsx    # Hall of Fame rankings + global ecosystem benchmarks
│       │   ├── privacy/page.tsx        # Transparent privacy & payload specification
│       │   ├── run/route.ts            # GET /run → serves auditable POSIX shell shim
│       │   └── api/
│       │       ├── recaps/route.ts              # POST create recap, GET public gallery feed
│       │       ├── recaps/[slug]/route.ts       # GET single, PATCH visibility/handle, DELETE
│       │       ├── recaps/[slug]/report/route.ts# POST abuse report
│       │       ├── og/[slug]/route.tsx         # GET dynamic 1200×630 / 1080×1350 PNG (next/og)
│       │       ├── stats/global/route.ts       # GET global aggregate telemetry + percentiles
│       │       ├── waitlist/route.ts           # POST Wakey Jan 2027 waitlist email
│       │       └── admin/moderate/route.ts     # Secret-authenticated quick hide/feature endpoint
│       └── supabase/
│           └── migrations/
│               └── 0001_agentrecap.sql
└── .github/
    └── workflows/
        └── publish-cli.yml      # Runs tests + `npm publish --provenance` + GitHub Release + SHA256SUMS
```

### 4.2 Publishing the Script (Exact Release Pipeline)

1. **npm Package Name Check (Day 1 Task #1):**
   Check availability of `agentrecap` on npm (`npm view agentrecap`). Backups: `agentrecap`, `recap-ai`, `@satyam-mishra/agentrecap` (strongly prefer an unscoped name like `agentrecap` or `agentrecap` so the command is 18 characters: `npx agentrecap`).
2. **Trusted Provenance Publishing:**
   Publish via `.github/workflows/publish-cli.yml` on git tags `cli-v*` with `id-token: write` and `npm publish --provenance --access public`.
   - Generates a verified provenance attestation on npmjs.com linking the exact tarball to the public GitHub commit.
   - Simultaneously creates a GitHub Release uploading `agentrecap.mjs` and `SHA256SUMS.txt`.
3. **Web Shim (`GET /run`):**
   Hosted directly on your Vercel app (`apps/web/app/run/route.ts`), pinned to the latest release version & SHA-256 hash so `curl -fsSL https://<domain>/run | sh` is fast, verifiable, and version-locked.
4. **Optional Post-Launch Distribution (Day 2+):**
   - `SKILL.md` in repo root so Claude Code / Antigravity / Codex / Pi users can run it as a native skill.
   - Homebrew tap (`brew install satyam-mishra-pce/tap/agentrecap`) if macOS users ask.

### 4.3 Hosting the Website & Database (Vercel + Supabase)

Matches your exact production setup from `producthunt-apps/until`:

- **Domain:** Register on **Spaceship** and point apex A (`76.76.21.21`) + CNAME to Vercel. Check availability of `agentrecap.dev`, `agentrecap.com`, `agentrecap.ai`, `agentrecap.sh`.
- **Compute / Edge:** **Vercel** (Next.js App Router).
  - `/r/[slug]` uses Server Components for instant metadata (`generateMetadata` injects per-slug `og:title`, `og:description`, `og:image`, `twitter:card`) and `robots: { index: isPublic, follow: isPublic }`.
  - `/api/og/[slug]` runs on Node/Edge runtime with `next/og` (`ImageResponse`) and sets `Cache-Control: public, s-maxage=86400, stale-while-revalidate=604800` so a viral tweet hitting 100k impressions generates the PNG **once** at the CDN edge!
- **Database:** Dedicated **Supabase Postgres** project (e.g., `agentrecap`, `us-east-1` or `ap-south-1`).
  - **RLS enabled on all tables, zero public client policies**—all reads and writes go through server-side Next.js Route Handlers using `SUPABASE_SECRET_KEY` (identical security posture to `until`).
  - Estimated storage: 50,000 recaps × ~4 KB JSONB ≈ **200 MB** (fits comfortably inside Supabase's 500 MB free tier!).

---

## 5. Database Schema (Supabase Postgres)

Designed up-front to support unlisted sharing, instant owner updates/deletes, Public Gallery filtering/sorting, Leaderboards, global percentiles, moderation, rate limiting, and the Wakey waitlist:

```sql
-- 1. Core recaps table
CREATE TABLE recaps (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug              TEXT UNIQUE NOT NULL,          -- 10-char base62 nanoid (e.g. 'k9x4m2p8q1')
  schema_version    SMALLINT NOT NULL DEFAULT 1,
  year              SMALLINT NOT NULL DEFAULT 2026,

  -- Visibility & moderation
  visibility        TEXT NOT NULL DEFAULT 'unlisted'
                      CHECK (visibility IN ('unlisted', 'public')),
  moderation_status TEXT NOT NULL DEFAULT 'approved'
                      CHECK (moderation_status IN ('approved', 'pending', 'hidden', 'flagged')),
  is_featured       BOOLEAN NOT NULL DEFAULT FALSE,
  is_plausible      BOOLEAN NOT NULL DEFAULT TRUE, -- FALSE if extreme outlier (excluded from leaderboards)
  report_count      INT NOT NULL DEFAULT 0,

  -- Public showcase attribution & optional promo links
  display_name      TEXT,                          -- mandatory when visibility='public' (max 40 chars)
  github_verified   BOOLEAN NOT NULL DEFAULT FALSE,-- TRUE only via GitHub OAuth (sole verified-identity signal)
  github_username   TEXT,                          -- populated only when github_verified = TRUE
  github_avatar_url TEXT,                          -- populated only when github_verified = TRUE
  promo_links       JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{ platform: 'x'|'producthunt'|'website'|'github'|'linkedin', url: 'https://...' }] (max 5)

  -- Denormalized sortable/filterable columns (extracted from payload on insert)
  archetype_id      TEXT NOT NULL,
  primary_harness   TEXT NOT NULL,                 -- e.g. 'claude_code'
  harness_ids       TEXT[] NOT NULL,               -- GIN-indexed for gallery filtering
  harness_count     SMALLINT NOT NULL,
  total_prompts     INT NOT NULL,
  total_sessions    INT NOT NULL,
  total_tokens      BIGINT NOT NULL,
  estimated_usd     NUMERIC(10, 2) NOT NULL DEFAULT 0,
  curse_count       INT NOT NULL DEFAULT 0,
  polite_count      INT NOT NULL DEFAULT 0,
  longest_streak    SMALLINT NOT NULL DEFAULT 0,
  night_owl_pct     SMALLINT NOT NULL DEFAULT 0,   -- 0..100
  has_quote         BOOLEAN NOT NULL DEFAULT FALSE,

  -- Full anonymized RecapPayloadV1 JSON
  payload           JSONB NOT NULL,

  -- Owner self-service auth (SHA-256 hash of 32-byte manageToken; raw token never stored)
  manage_token_hash TEXT NOT NULL,

  -- Anti-abuse metadata (salted daily IP hash, never raw IP)
  ip_hash           TEXT NOT NULL,
  cli_version       TEXT NOT NULL,
  view_count        INT NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for fast gallery & leaderboard queries
CREATE INDEX idx_recaps_public_recent
  ON recaps (created_at DESC)
  WHERE visibility = 'public' AND moderation_status = 'approved';

CREATE INDEX idx_recaps_public_featured
  ON recaps (is_featured DESC, created_at DESC)
  WHERE visibility = 'public' AND moderation_status = 'approved';

CREATE INDEX idx_recaps_leaderboard_tokens
  ON recaps (total_tokens DESC)
  WHERE visibility = 'public' AND moderation_status = 'approved' AND is_plausible = TRUE;

CREATE INDEX idx_recaps_leaderboard_curses
  ON recaps (curse_count DESC)
  WHERE visibility = 'public' AND moderation_status = 'approved' AND is_plausible = TRUE;

CREATE INDEX idx_recaps_harness_gin
  ON recaps USING GIN (harness_ids)
  WHERE visibility = 'public' AND moderation_status = 'approved';

-- 2. Single-row global counters for instant homepage pulse & cheap percentiles
CREATE TABLE global_stats (
  year              SMALLINT PRIMARY KEY,
  total_recaps       BIGINT NOT NULL DEFAULT 0,
  public_recaps      BIGINT NOT NULL DEFAULT 0,
  total_prompts     BIGINT NOT NULL DEFAULT 0,
  total_sessions    BIGINT NOT NULL DEFAULT 0,
  total_tokens      BIGINT NOT NULL DEFAULT 0,
  total_curses      BIGINT NOT NULL DEFAULT 0,
  total_polite      BIGINT NOT NULL DEFAULT 0,
  harness_totals    JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- Log-bucket histograms for O(1) percentile computation without full-table scans
  token_buckets     JSONB NOT NULL DEFAULT '{}'::jsonb,
  curse_buckets     JSONB NOT NULL DEFAULT '{}'::jsonb,
  prompt_buckets    JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Lightweight IP rate limiting
CREATE TABLE rate_limits (
  key               TEXT PRIMARY KEY,              -- e.g. 'create:<ip_hash>:<hour>'
  count             INT NOT NULL DEFAULT 1,
  expires_at        TIMESTAMPTZ NOT NULL
);

-- 4. Subtle cross-promo waitlist for Wakey (Jan 2027 launch)
CREATE TABLE waitlist_signups (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email             TEXT UNIQUE NOT NULL,
  source_slug       TEXT,                          -- which Recap card referred them
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

---

## 6. Sharing & Public Showcase Design (Detailed Mechanics)

### 6.1 Unlisted vs. Public Showcase Flow

| Feature | Unlisted (`/r/<slug>`) | Public Showcase (`/r/<slug>` + `/gallery` + `/leaderboard`) |
| :--- | :--- | :--- |
| **Who can view** | Anyone with the 10-char link | Everyone; browsable on `/gallery` & `/leaderboard` |
| **Search engine indexing** | `noindex, nofollow` | `index, follow` |
| **Dynamic OG card unfurl** | Yes (`/api/og/[slug]`) | Yes (`/api/og/[slug]`) |
| **Attribution** | Optional display name + optional promo links | **Mandatory display name** + optional **Verified GitHub** (green check via OAuth) + optional **Promo Links** (X, Product Hunt, Personal Website, etc., available to both verified & guest users) |
| **Contributes to Global Pulse** | Aggregate numbers only (never linkable to user) | Aggregate numbers + listed card |
| **Can toggle anytime?** | Yes (CLI `--make-public` or Web Owner Bar) | Yes (CLI `--make-unlisted` or Web Owner Bar) |
| **Can hard-delete anytime?** | Yes (CLI `--delete` or Web Owner Bar) | Yes (CLI `--delete` or Web Owner Bar) |

### 6.2 Zero-Login Owner Control (`#manage=<token>` Pattern)

Asking developers to sign in with Google/GitHub just to share a Recap kills ~60% of conversions. Instead:
1. `POST /api/recaps` returns `{ slug, url, manageToken }` (a 32-byte random hex secret). Only `sha256(manageToken)` is stored in Postgres.
2. The CLI saves it locally in `~/.agentrecap/last-publish.json` (`0600`) for future CLI commands (`--make-public`, `--make-unlisted`, `--delete`).
3. When the CLI opens the browser, it navigates to `https://<domain>/r/<slug>#manage=<manageToken>`.
4. On hydration, the page reads `window.location.hash`, saves `manageToken` in `sessionStorage` keyed by `slug`, and **immediately calls `history.replaceState(null, "", "/w/" + slug)`** before rendering share buttons.
   - Result: Copying the URL bar or clicking Share never leaks the token.
   - Result: While admiring their own Recap, the user gets an instant **"Post this to the Public Showcase"** toggle (with `@handle` input) and a **"Delete"** button!

### 6.3 Public Showcase (`/gallery`) & Leaderboards (`/leaderboard`)

Making the public gallery genuinely fun to browse solves a classic Product Hunt problem: **visitors browsing PH on mobile (or without running a terminal command yet) still get an awesome, hilarious interactive experience!**

- **Homepage (`/`)** embeds a live **Global Pulse strip** + a horizontal strip of **6–8 curated featured public recaps** right beneath the hero `npx agentrecap` box.
- **`/gallery` (The Public Wall):**
  - **Sort modes:** `Featured` (default), `Newest`, `Most Tokens`, `Most Curses`, `Most Polite`, `Poly-Agentic (Most Harnesses)`, `Longest Streak`.
  - **Filter chips:** By Harness (`Claude Code`, `Codex`, `Cursor`, `Antigravity`, `Pi`, `OpenCode`, ...), By Archetype, `With Crashout Quote`.
  - **Card preview:** Display name + **green GitHub verified check** (when verified; sole legit-identity signal), archetype title, top 3 metrics, harness badges, optional scrubbed quote, subtle promo icon links, and click-through to full `/r/[slug]` story.
  - **Verified Filter:** Optional `Verified Only` toggle on `/gallery` & `/leaderboard` so visitors can browse verified GitHub developers or all submissions.
- **`/leaderboard` (2026 AI Coding Hall of Fame):**
  - Top 25 boards across fun categories: *Biggest Token Incinerators*, *Most Unhinged (Curses)*, *Most Polite (AGI Survivors)*, *Serial Harness Hoppers*, *3 AM Degenerates*.
  - Only includes rows with `visibility = 'public' AND moderation_status = 'approved' AND is_plausible = TRUE`.

### 6.4 Anti-Abuse, Moderation & Fake-Stats Defense

Because the CLI executes on untrusted client machines, treat every `POST /api/recaps` payload as untrusted input:

1. **Strict Zod Schema + Internal Consistency Verification (`packages/shared`):**
   - Reject negative numbers, NaNs, or implausible bounds (e.g., `totalPrompts > 500_000`, `totalTokens > 50_000_000_000`, `longestStreak > 366`, `activeDays > 366`).
   - Verify internal math invariants:
     - `sum(harnesses[].prompts) === totals.prompts`
     - `sum(hourlyDistribution[0..23]) === totals.prompts`
     - `sum(monthlyDistribution[0..11]) === totals.prompts`
     - `totals.curseCount <= totals.prompts * 10`
   - Extreme-but-possible outliers (e.g., `totalTokens > 5_000_000_000` or `prompts > 100_000`) are accepted as valid recaps (`is_plausible = FALSE`) so genuine ultra-heavy agent-swarm users aren't broken, while keeping public leaderboards clean from obvious scripted spoofing unless manually verified/featured.
2. **Identity, Verification & Promo Link Safety:**
   - **GitHub Verification (`github_verified`):** Only set server-side via real GitHub OAuth callback (`/api/auth/github/callback`) bound to the recap's `manageToken`—impossible to spoof via `curl`. This green check is the **sole indicator** of a verified/legit identity.
   - **Promo Links (`promo_links`, available for both verified & guest users):**
     - Max 5 links; allowed platforms: `x`, `producthunt`, `website`, `github`, `linkedin`.
     - Strict URL validation: **`https://` scheme only** (hard-reject `javascript:`, `data:`, `http:`, IP literals, and malformed URLs; max 200 chars each).
     - Rendered as clean clickable icons at the bottom of `/r/[slug]` with `target="_blank" rel="noopener noreferrer nofollow ugc"`.
3. **Quote Moderation (Profanity OK, Slurs/Doxxing Blocked):**
   - Mild profanity (`fuck`, `shit`, `wtf`, `damn`, `ass`, `bitch`, `hell`, `bro`) is **allowed**—that's the core humor!
   - Server-side filter hard-blocks **racial/homophobic/hate slurs, violence threats, URLs, emails, phone numbers, and secret key patterns** (`sk-`, `ghp_`, `AKIA`, `Bearer `, `xoxb-`) before accepting any quote.
   - Public cards with stats-only auto-publish immediately (`approved`). Cards with a quote also auto-publish if they pass the strict server blocklist, with an instant **"Report"** button (`report_count >= 3` auto-sets `moderation_status = 'flagged'` and removes from `/gallery`) + a 1-click admin hide endpoint (`POST /api/admin/moderate`) so you can moderate from your phone on launch day.
4. **Rate Limits:**
   - `POST /api/recaps`: max 5/hour per `ip_hash`.
   - `PATCH` to `public`: max 2/day per `ip_hash`.
   - `POST /api/recaps/[slug]/report`: max 10/hour per `ip_hash`, deduped per `(slug, ip_hash)`.
   - `POST /api/waitlist`: max 5/hour per `ip_hash`.

---

## 7. Privacy & Trust Architecture (Make It Bulletproof for HN & PH)

Developers are rightly paranoid about running a CLI that reads `~/.claude`, Cursor SQLite, and Antigravity transcripts. Turn privacy into a **headline feature**:

1. **Zero Network Calls During Scan:**
   The scanner module literally imports zero HTTP clients. `--offline` mode guarantees zero outbound sockets.
2. **Inspect-Before-Upload (`Press v`):**
   Before posting anything, the CLI offers `v` to print the exact ~2 KB JSON payload to the terminal. Nothing hidden.
3. **Zero Code, Zero Paths, Zero Project Names:**
   Workspace paths are hashed locally (`sha256(path).slice(0, 12)`) strictly to count `distinctProjects`—no repo names, folder names, or usernames are ever uploaded.
4. **Aggressive Local Scrubbing on Candidate Quotes:**
   Before a quote is even shown in the CLI picker:
   - Strip fenced code blocks (` ```...``` `) and inline backtick snippets longer than 20 chars.
   - Redact secrets (`sk-...`, `sk-ant-...`, `ghp_...`, `AKIA...`, JWTs, hex/base64 tokens ≥28 chars), emails, IP addresses, URLs, and absolute paths (`/Users/...`, `C:\Users\...`, `/home/...`).
   - Hard-cap length at 180 characters.
   - Default quote selection in interactive mode requires explicit user opt-in (or clear highlighted review).
5. **Public MIT Source + npm Provenance + Self-Destruct (`--delete`):**
   Link the exact GitHub source file for the scanner and payload schema right on the homepage and `/privacy`.

---

## 8. Content (Finalized) & Visual Style Handoff

- **Content Architecture (`CONTENT_SPEC.md`) is finalized** — covering the 9-card story arc (+ 4-card Ghost Mode fallback), per-card copy & backup cards, curated dictionaries, scale analogies, AGI survival rating, archetypes, collectible badges, the 2026 Annual Performance Review generator, Yearbook Leaderboard titles, and exact text slots for X share copy, OG cards, gallery cards, and `--agent` output.
- **`DATA_CONTRACT.md`** is synced with all additive fields in `RecapPayloadV1`.
- The separate **Visual Style agent** now owns exclusively:
  1. **Visual identity & design system** (`STYLE_SPEC.md` — palette, typography, motion choreography, dark/light surfaces, anti-"AI slop" craft matching `whats-up`'s quality bar).
  2. **Visual card layouts** for Cards 1–9 (and Ghost Mode), `1200×630` & `1080×1350` OG cards, Public Gallery cards, Landing Page, and Terminal ANSI rendering.

---

## 9. Realistic Build & Launch Schedule (Target: Dec 23 PH Launch)

Product Hunt resets at **12:01 AM PST = 1:31 PM IST** (Dec 23). Every block below is sequenced so you have a **shippable MVP early** and polish safely:

| Block | Time (IST) | Deliverable | Exit Check |
| :--- | :--- | :--- | :--- |
| **0. Setup & Name** | 04:30 – 05:00 | Verify npm name (`agentrecap`) + Spaceship domain; create GitHub repo, Supabase project, Vercel project; scaffold `pnpm` monorepo + `packages/shared` Zod schema | `npm view` free, DB migration applied, blank Next.js deployed |
| **1. Tier-1 Adapters** | 05:00 – 06:30 | Build streaming JSONL + 3-tier SQLite reader + Tier-1 adapters: **Claude Code, Codex, Antigravity, Pi, Cursor, OpenCode** (verified on your real local logs!) | `pnpm --filter cli dev --offline` prints real accurate stats from your Mac in <5s |
| **2. Tier-2 Adapters & Analytics** | 06:30 – 07:45 | Add **Pi Durable, Hermes, Gemini CLI, Cline, Roo Code, Goose, Amp, Copilot CLI, Aider, Windsurf (meta)** + analytics engine (deduped tokens, cost, retry loops, curse/polite scorer, PII scrubber, optional fast git scan) | Vitest fixtures pass for every adapter + dedup tests pass |
| **3. Interactive CLI & Publish** | 07:45 – 08:45 | Build `@clack/prompts` TUI, terminal card, `--agent` non-TTY mode, quote picker, `v` payload preview, `--local-html`, `--delete`, `--make-public`, `tsup` single bundle | Clean test via `npx` from `/tmp` on macOS (Node 22 + fallback check) |
| **4. Backend API + OG Images** | 08:45 – 10:00 | Implement `/api/recaps`, `/api/recaps/[slug]`, `/api/recaps/[slug]/report`, `/api/stats/global`, `/api/waitlist`, `/run` shim, and `/api/og/[slug]` (`1200×630` + `1080×1350`) | Verified OG unfurl PNG in browser + X Card validator; consistency checks reject fake JSON |
| **5. Web Experience (Design + Story + Gallery)** | 10:00 – 12:00 | Integrate Content & Style agent's design: Landing page (`/`), Interactive Recap story (`/r/[slug]`) + ephemeral owner bar, Public Gallery (`/gallery`), Leaderboard (`/leaderboard`), `/privacy` | Full E2E test: CLI → unlisted → owner bar toggle to public → appears on `/gallery` → delete removes it |
| **6. Publish CLI + Seed Gallery** | 12:00 – 12:45 | Push public MIT repo, tag `cli-v1.0.0` (`npm publish --provenance`), test `npx agentrecap` + `curl \| sh` on clean shell, publish your own real Recap + 3–5 beta/friend recaps so `/gallery` isn't empty at launch | Zero errors on fresh run; `/gallery` looks alive and hilarious |
| **7. Launch Assets & Submit** | 12:45 – 13:30 | Capture real Recap OG cards as PH gallery images, record 30s terminal→browser→share demo video, write PH tagline + maker comment, go live at **13:31 IST (12:01 AM PST)** | Live on PH + X launch thread with your own Recap card attached |

### Cut List (If Running Behind Schedule)
Never cut: **Tier-1 adapters (Claude Code, Codex, Antigravity, Pi, Cursor, OpenCode)**, **100% local privacy + `v` inspect**, **`/r/[slug]` + dynamic `/api/og/[slug]`**, **Public Gallery opt-in**, **Wakey Jan waitlist footer**.  
Safe to push to v1.1 (evening of Dec 23): Git commit scanning, Tier-2 adapters (Aider/Goose/Amp), `/leaderboard` separate page (keep sort tabs on `/gallery`), `1080×1350` portrait export (ship `1200×630` first).

---

## 10. Pre-Flight Checklist for Satyam

Before starting Hour 0 implementation, confirm these 4 quick items:
1. **Package & Domain Name:** Confirm `agentrecap` (npm) and domain (e.g., `agentrecap.dev` / `agentrecap.com` / `agentrecap.sh`).
2. **Supabase & Vercel:** Spin up a fresh `agentrecap` Supabase project + Vercel project (same pattern as `until`).
3. **Visual Style Agent:** Launch your separate agent pointing it to `PLAN.md`, `DATA_CONTRACT.md`, and `CONTENT_SPEC.md` to produce `STYLE_SPEC.md` (visual tokens, typography, motion, and card/OG mockups).
4. **Seed Public Gallery:** Run it on your own machine (and optionally 2–3 friends' machines) right before 13:31 IST so the Public Gallery has real, hilarious developer cards from minute one.
