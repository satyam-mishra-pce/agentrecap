# AgentRecap — Supabase → Bluesky (AT Protocol) Storage Migration Plan

> **Purpose:** Implementation-ready handoff spec for migrating recap storage, public feeds, and leaderboards from Supabase Postgres to an app-owned Bluesky PDS repository (modeled on `bambii-satyx`), while eliminating Supabase storage/egress limits, avoiding any custom indexer, protecting private/unlisted recaps with encryption + edge caching, and hardening against read/write DDoS.

---

## 1. Target Architecture Overview

### Responsibility Split

| Component | Backing Store | Why |
| :--- | :--- | :--- |
| **Public Recaps (canonical)** | Bluesky PDS (`dev.agentrecap.recap`) | Zero DB storage cost, TID-ordered O(1) recent feed via `listRecords` |
| **Private / Unlisted Recaps** | Bluesky PDS (`dev.agentrecap.unlisted`) — **AES-128-GCM encrypted** | Short shareable URLs + full SSR/OG cards; unreadable via public `listRecords`; heavily edge-cached |
| **Featured Public Feed** | Bluesky PDS (`dev.agentrecap.featured`) | O(1) `listRecords` for homepage strip & `/gallery?sort=featured` |
| **Leaderboards & Sorted Feeds** | Bluesky PDS (`dev.agentrecap.rank.*`) | Zero-padded lexicographical `rkey`s → O(1) Top-N & paginated sorted feeds with **zero indexer** |
| **Moderated / Hidden Quarantine** | Bluesky PDS (`dev.agentrecap.hidden`) — **encrypted** | Keeps `dev.agentrecap.recap` 100% approved-only while allowing admin restore |
| **IP Rate Limits** | Supabase (`agentrecap_rate_limits`) | Fast atomic IP throttling (`10 req/min` default on origin reads, strict write caps) with **active stale-row pruning** |
| **Global Pulse & Percentiles** | Supabase (`agentrecap_global_stats`) | Single row per year (~2 KB total), atomic counter + log-bucket histograms, cached 60s at edge |
| **Abuse Report Dedup** | Supabase (`agentrecap_recap_reports`) | Deduplicates `(slug, ip_hash)` before auto-hiding on Bluesky at 3 reports |
| **ATProto Write Session Cache** | Supabase (`agentrecap_atproto_session`) | Single row holding `accessJwt`/`refreshJwt` so Vercel cold starts reuse sessions instead of hitting Bluesky's `createSession` limit (30/5 min) |
| **Wakey Waitlist Emails** | Supabase (`agentrecap_waitlist_signups`) | Private PII — **never** store user emails on a public PDS |

**Removed from Supabase:**
- All reads/writes to `agentrecap_recaps`
- `agentrecap_increment_view_count` RPC (drop per-view DB writes entirely; use Vercel Analytics if page view counts are wanted)

---

## 2. Critical Bluesky PDS Constraints (Must Design Around)

Every design choice in this plan accounts for these hard AT Protocol / `bsky.social` limits:

1. **Public Readability:** Every record on a PDS repo is publicly enumerable via `com.atproto.repo.listRecords`. Therefore:
   - Private/unlisted recaps **must** be encrypted with a per-recap key embedded in the URL (never stored on PDS or server).
   - No secrets, emails, IP hashes, or raw `manageToken`s may ever be written to PDS records.
2. **No Floats in DAG-CBOR:** ATProto rejects floating-point numbers in records (see `bambii-satyx/lib/bambii-atproto.ts`).
   - Store monetary/decimal display fields as integers (`estimatedUsdCents`) and serialize the full `RecapPayloadV1` verbatim as `payloadJson: string`.
3. **Read Rate Limit:** `3,000 requests / 5 minutes` per IP address on `bsky.social`.
   - Mitigated by **3 layers**: (a) Vercel Edge CDN + Next.js Data Cache, (b) per-IP Supabase rate limiting on origin misses, (c) pluggable multi-proxy failover on HTTP `429`.
4. **Write Rate Limit (per account):** `5,000 points / hour` and `35,000 points / day` (`CREATE = 3 pts`, `UPDATE = 2 pts`, `DELETE = 1 pt`; `applyWrites` sums points per operation).
   - `1` unlisted recap = 3 pts (up to 1,666/hr).
   - `1` public recap + up to 6 rank entries = 3–21 pts (~238–1,000+ public recaps/hr depending on rank eligibility floors).
5. **Login (`createSession`) Rate Limit:** `30 logins / 5 min`, `300 / day` per account/IP!
   - **NEVER call `agent.login()` on every request** (unlike `bambii-satyx`'s 2-user app).
   - Reads (`getRecord`, `listRecords`) must be **unauthenticated direct HTTP `GET` calls** using `ATPROTO_REPO_DID`.
   - Writes must reuse a cached JWT session (module memory + 1-row Supabase `agentrecap_atproto_session` table) and refresh via `com.atproto.server.refreshSession` before falling back to `createSession`.

---

## 3. Slug Format, Encryption & Stateless Owner Auth

Keep all existing routes (`/r/[slug]`, `/api/recaps/[slug]`, `/api/og/[slug]`) intact by encoding visibility into the `slug`:

### 3.1 Slug Formats
- **Public recap slug:** `<tid>` — 13-character ATProto TID (e.g., `3lf2k9x4m2p8q`), stored in `dev.agentrecap.recap` with `rkey = <tid>`.
- **Unlisted recap slug:** `u_<rkey>_<key>` — 37 characters total:
  - `u_` prefix identifies unlisted mode.
  - `<rkey>`: 12-character random lowercase alphanumeric string (`[a-z0-9]{12}`, **not** a TID so creation time isn't leaked via `listRecords`).
  - `<key>`: 16-byte random key encoded as 22-character `base64url` (`[A-Za-z0-9_-]{22}`).

Add a strict parser helper `parseRecapSlug(slug: string)` in `apps/web/lib/recap-crypto.ts`:
- Public: `/^[234567a-z]{13}$/` → `{ kind: "public", rkey: slug }`
- Unlisted: `/^u_([a-z0-9]{12})_([A-Za-z0-9_-]{22})$/` → `{ kind: "unlisted", rkey, keyBytes }`
- Anything else → `null` (immediately return HTTP 400 **before** touching PDS or Supabase).

### 3.2 Unlisted Recap Encryption (Zero PDS Leakage + Edge-Cacheable SSR/OG)
- Algorithm: **AES-128-GCM** (`node:crypto`), 16-byte random key `<key>`, 12-byte random `iv`, `AAD = Buffer.from("ar:unlisted:v1:" + rkey)`.
- Plaintext envelope (gzipped via `node:zlib` `deflateRawSync` before encrypting to keep PDS records ~1–1.5 KB):
  ```ts
  export interface UnlistedRecapEnvelope {
    schemaVersion: 1;
    year: number;
    createdAt: string;
    updatedAt: string;
    isPlausible: boolean;
    displayName: string | null;
    githubVerified: boolean;
    githubUsername: string | null;
    githubAvatarUrl: string | null;
    promoLinks: PromoLink[];
    cliVersion: string;
    payload: RecapPayloadV1;
    movedToPublicSlug?: string; // optional redirect pointer if owner later makes it public
  }
  ```
- **Why this solves the celebrity/viral private-share problem:**
  1. Anyone calling `listRecords` on `dev.agentrecap.unlisted` only sees opaque ciphertext and cannot decrypt or construct `u_<rkey>_<key>` (even if server env vars leak!).
  2. Because `<key>` is in the URL path (not `#hash`), social crawlers (X, Discord, Slack) get full dynamic OG metadata and `/api/og/[slug]` cards.
  3. Because the decrypted SSR page, API response, and OG image are **cached at Vercel Edge + Next.js Data Cache** (Section 6), a viral unlisted link shared by a famous person hits Bluesky PDS **once per hour**, NOT once per visitor.
  4. Send `robots: { index: false, follow: false }` and `X-Robots-Tag: noindex, nofollow` on unlisted `/w/u_*` pages so search engines never index them.

### 3.3 Stateless Owner Management Token (Zero Secret Hash on PDS)
Instead of storing `manage_token_hash` in public records:
- Derive deterministically on the server:
  ```ts
  manageToken = createHmac("sha256", MANAGE_TOKEN_SECRET)
    .update(`manage:v1:${rkey}`)
    .digest("hex"); // 64 hex chars — compatible with RecapStoryClient.tsx regex
  ```
- Verify via `timingSafeEqual` against the recomputed HMAC for `rkey`.
- Note: When toggling visibility (`unlisted` ↔ `public`), the recap moves between collections and gets a **new `slug` and new `manageToken`**:
  - **Unlisted → Public:** Create `dev.agentrecap.recap/<newTid>` + `rank.*`, then either delete `dev.agentrecap.unlisted/<oldRkey>` OR overwrite it with an encrypted `{ movedToPublicSlug: newTid }` pointer so previously shared unlisted links transparently redirect to `/r/<newTid>`! Return `{ ...hydrated, slug: newTid, manageToken: newManageToken }`.
  - **Public → Unlisted:** Delete `dev.agentrecap.recap/<oldTid>`, `featured`, and all `rank.*` entries atomically via `applyWrites`; create encrypted `dev.agentrecap.unlisted/<newRkey>`; return `{ ...hydrated, slug: newUnlistedSlug, manageToken: newManageToken }`.
  - Update `RecapStoryClient.tsx` and `packages/cli/src/publish.ts` to persist the updated `slug`, `url`, and `manageToken` when `data.slug !== currentSlug`.

---

## 4. AT Protocol Collections & Lexicon Schemas

Create lexicon JSON specs under `apps/web/lexicons/` (following `bambii-satyx/lexicons/`):

### 4.1 `dev.agentrecap.recap` (Canonical Public Recap)
- **`rkey`:** 13-char TID (monotonically increasing timestamp ID → `listRecords(reverse: true)` returns newest first).
- **Record shape:**
  ```ts
  export interface AtpPublicRecapRecord {
    $type: "dev.agentrecap.recap";
    schemaVersion: 1;
    year: number;
    createdAt: string;
    updatedAt: string;
    isFeatured: boolean;
    isPlausible: boolean;
    displayName: string;
    githubVerified: boolean;
    githubUsername?: string;
    githubAvatarUrl?: string;
    promoLinksJson: string; // JSON.stringify(PromoLink[])
    archetypeId: string;
    agiVerdictId: string;
    primaryHarness: string;
    harnessIds: string[];
    harnessCount: number;
    totalPrompts: number;
    totalSessions: number;
    totalTokens: number;
    estimatedUsdCents: number; // Math.round(estimatedUsd * 100)
    curseCount: number;
    politeCount: number;
    apologyCount: number;
    sameRepoSwitches: number;
    longestStreak: number;
    nightOwlPct: number;
    hasQuote: boolean;
    highlightQuoteJson?: string; // JSON.stringify(highlightQuote)
    badgeIds: string[];
    cliVersion: string;
    payloadJson: string; // JSON.stringify(RecapPayloadV1)
  }
  ```

### 4.2 `dev.agentrecap.unlisted` (Encrypted Unlisted Recap)
- **`rkey`:** 12-char random `[a-z0-9]{12}`.
- **Record shape:**
  ```ts
  export interface AtpUnlistedRecapRecord {
    $type: "dev.agentrecap.unlisted";
    v: 1;
    year: number;
    iv: string;         // base64url (12 bytes)
    tag: string;        // base64url (16 bytes)
    ciphertext: string; // base64url (AES-128-GCM of deflated UnlistedRecapEnvelope JSON)
    createdAt: string;
  }
  ```

### 4.3 Compact Card Record (Shared by `featured` and `rank.*`)
Storing compact card fields directly inside `featured` and `rank.*` records means **1 single `listRecords` call renders the entire `/gallery` or `/leaderboard` page with ZERO N+1 `getRecord` hydrations**:
```ts
export interface AtpGalleryCardRecord {
  $type: string; // collection NSID
  slug: string;  // canonical TID in dev.agentrecap.recap
  year: number;
  createdAt: string;
  isFeatured: boolean;
  displayName: string;
  githubVerified: boolean;
  githubUsername?: string;
  githubAvatarUrl?: string;
  promoLinksJson: string;
  archetypeId: string;
  agiVerdictId: string;
  primaryHarness: string;
  harnessIds: string[];
  harnessCount: number;
  totalPrompts: number;
  totalSessions: number;
  totalTokens: number;
  estimatedUsdCents: number;
  curseCount: number;
  politeCount: number;
  apologyCount: number;
  sameRepoSwitches: number;
  longestStreak: number;
  nightOwlPct: number;
  hasQuote: boolean;
  highlightQuoteJson?: string;
  badgeIds: string[];
}
```

### 4.4 `dev.agentrecap.featured`
- **`rkey`:** `<tid>` (same TID as canonical recap).
- Managed by `/api/admin/moderate` when `isFeatured` toggles `true` ↔ `false`.

### 4.5 `dev.agentrecap.rank.*` (Zero-Indexer Sorted Leaderboards)
Written atomically with `dev.agentrecap.recap` via `com.atproto.repo.applyWrites` **only when `isPlausible === true`** and the metric passes its configurable floor (defaults set low so boards populate immediately on launch; raise via env vars if write volume spikes):

| Collection NSID | Sort Mode | `rkey` Format (Zero-Padded ASCII Lexicographical) | Default Floor |
| :--- | :--- | :--- | :--- |
| `dev.agentrecap.rank.tokens` | `tokens` | `${pad(totalTokens, 15)}-${tid}` | `totalTokens > 0` |
| `dev.agentrecap.rank.curses` | `curses` | `${pad(curseCount, 8)}-${tid}` | `curseCount > 0` |
| `dev.agentrecap.rank.polite` | `polite` | `${pad(politeCount, 8)}-${tid}` | `politeCount > 0` |
| `dev.agentrecap.rank.harnesses` | `harnesses` | `${pad(harnessCount, 2)}-${pad(sameRepoSwitches, 6)}-${tid}` | `harnessCount >= 1` |
| `dev.agentrecap.rank.streak` | `streak` | `${pad(longestStreak, 4)}-${tid}` | `longestStreak > 0` |
| `dev.agentrecap.rank.nightowl` | `night_owl` | `${pad(nightOwlPct, 3)}-${pad(totalPrompts, 8)}-${tid}` | `nightOwlPct > 0` |

> **Critical helper:** Write a pure deterministic function `computeRankEntries(record: AtpPublicRecapRecord, tid: string): Array<{ collection: string; rkey: string }>`. Because rank keys depend only on immutable stats + `tid`, `PATCH` (metadata edits), `GitHub OAuth`, `DELETE`, and `hide` can recompute the exact `rank.*` `rkey`s without storing an index table!

### 4.6 `dev.agentrecap.hidden` (Moderation Quarantine)
- **`rkey`:** `<tid>`
- Encrypted with a server-only moderation key (`HKDF(ADMIN_SECRET, tid)`) so hidden/abusive recaps are removed from `dev.agentrecap.recap`, `featured`, and all `rank.*` collections AND are not publicly readable on PDS. Admin can restore via `POST /api/admin/moderate` with `moderationStatus: "approved"`.

---

## 5. Fast Public Feed & Filter Strategy (Zero Indexer)

### 5.1 Mapping `GET /api/recaps` Sort Modes to `listRecords`

| `sort` param | Primary Collection | Behavior |
| :--- | :--- | :--- |
| `recent` | `dev.agentrecap.recap` | `listRecords(limit, reverse: true, cursor)` → 1 call |
| `featured` | `dev.agentrecap.featured` | `listRecords(limit, reverse: true, cursor)`. On page 1 (no cursor) if `< limit` featured recaps exist, backfill from `dev.agentrecap.recap` deduping by `slug` and return a tagged cursor (`f:<cursor>` or `w:<cursor>`). |
| `tokens` | `dev.agentrecap.rank.tokens` | `listRecords(limit, reverse: true, cursor)` → 1 call |
| `curses` | `dev.agentrecap.rank.curses` | `listRecords(limit, reverse: true, cursor)` → 1 call |
| `polite` | `dev.agentrecap.rank.polite` | `listRecords(limit, reverse: true, cursor)` → 1 call |
| `harnesses` | `dev.agentrecap.rank.harnesses` | `listRecords(limit, reverse: true, cursor)` → 1 call |
| `streak` | `dev.agentrecap.rank.streak` | `listRecords(limit, reverse: true, cursor)` → 1 call |
| `night_owl` | `dev.agentrecap.rank.nightowl` | `listRecords(limit, reverse: true, cursor)` → 1 call |

### 5.2 Handling Filter Chips (`harness`, `archetype`, `hasQuote`, `verified`)
- **No filters active:** Single `listRecords(limit: requestedLimit, reverse: true, cursor)` call. O(1).
- **One or more filters active:** Loop `listRecords(limit: 100, reverse: true, cursor)` for **at most `MAX_FILTER_PAGES = 3` calls (300 records scanned max)** per request, filtering in memory until `items.length >= limit` or PDS returns no `cursor`. Return `nextCursor` pointing to the last scanned cursor so "Load More" resumes without duplicates.
- **Cursor pagination UI update:** Replace numeric `offset` / `nextOffset` in `GET /api/recaps` and [GalleryClient.tsx](file:///Users/satyam/Desktop/Projects/producthunt-apps/agentrecap/apps/web/components/GalleryClient.tsx) with opaque string `cursor` / `nextCursor`.
- **Bonus 50% load cut:** Fix [GalleryClient.tsx](file:///Users/satyam/Desktop/Projects/producthunt-apps/agentrecap/apps/web/components/GalleryClient.tsx#L54-L57) and [LeaderboardClient.tsx](file:///Users/satyam/Desktop/Projects/producthunt-apps/agentrecap/apps/web/components/LeaderboardClient.tsx#L44-L66) to skip their redundant initial `useEffect` fetch on mount (SSR already hydrated `initialItems` / `initialRows`!). Use a `didMountRef` guard.

---

## 6. Multi-Layer Caching, Rate Limiting & Proxy Failover (Anti-DDoS)

### 6.1 Layer 1: Caching (Protects Both Public Feed AND Viral Private/Unlisted Recaps)

**Remove `export const dynamic = "force-dynamic"` from all read pages!**

| Route / Data | Next.js / Edge Cache Strategy | Invalidation |
| :--- | :--- | :--- |
| `loadWrapBySlug(slug)` (both public & decrypted unlisted!) | `unstable_cache(..., ["aw-recap", slug], { revalidate: 3600, tags: ["recap:" + slug] })` | `revalidateTag("recap:" + slug)` on `PATCH`, `DELETE`, GitHub OAuth callback, moderation, auto-flag |
| `GET /r/[slug]` (page + `generateMetadata`) | `export const revalidate = 3600;` (shares `loadWrapBySlug` cache — 1 PDS call total for metadata + page!) | `revalidatePath("/w/" + slug)` + tag |
| `GET /api/recaps/[slug]` | `Cache-Control: public, s-maxage=300, stale-while-revalidate=3600` | `revalidateTag` |
| `GET /api/og/[slug]` | `Cache-Control: public, s-maxage=86400, stale-while-revalidate=604800` (already set!) | `revalidatePath("/api/og/" + slug)` |
| `GET /` (Homepage) | `export const revalidate = 60;` | `revalidatePath("/")` on feature/moderate |
| `GET /gallery` & `GET /leaderboard` | `export const revalidate = 30;` | `revalidatePath("/gallery")`, `revalidatePath("/leaderboard")` |
| `GET /api/recaps` (Feed / Leaderboard JSON) | `Cache-Control: public, s-maxage=30, stale-while-revalidate=300` | Edge TTL (30s) |
| `GET /api/stats/global` & `fetchGlobalStatsRow` | `unstable_cache(..., ["aw-stats", year], { revalidate: 60, tags: ["stats:" + year] })` + `s-maxage=60, stale-while-revalidate=300` | TTL (60s) |

> **Why viral private recaps are safe:** Even if a famous developer tweets `https://agentrecap.dev/w/u_<rkey>_<key>` and 50,000 people click it within 5 minutes, Vercel CDN caches the SSR HTML and `/api/og/u_...` PNG for 1 hour / 24 hours. The server decrypts and calls `getRecord` on Bluesky **once**.

### 6.2 Layer 2: First-Catch IP Rate Limiting (Supabase with Active Stale-Row Cleanup)

Rate-limit **origin cache misses** (Vercel Edge Cache absorbs cache hits before the route handler runs, so normal viral traffic never hits Supabase rate limits!):

| Action | Default Limit (Env-Configurable) | Key Format |
| :--- | :--- | :--- |
| Uncached dynamic API reads (`GET /api/recaps`, `GET /api/recaps/[slug]`) | `10 req / 60s` (`RATE_LIMIT_READS_PER_MIN=10`) | `read:<ipHash>:<minuteBucket>` |
| Create recap (`POST /api/recaps`) | `20 req / 3600s` (`RATE_LIMIT_CREATES_PER_HR=20`) | `create:<ipHash>:<hourBucket>` |
| Make public (`PATCH` unlisted → public) | `10 req / 86400s` (`RATE_LIMIT_PUBLIC_PER_DAY=10`) | `public:<ipHash>:<dayBucket>` |
| Report recap (`POST /api/recaps/[slug]/report`) | `10 req / 3600s` | `report:<ipHash>:<hourBucket>` |
| Waitlist (`POST /api/waitlist`) | `5 req / 3600s` | `waitlist:<ipHash>:<hourBucket>` |

**Active Stale-Row Deletion in `agentrecap_check_rate_limit` (SQL):**
Every time `agentrecap_check_rate_limit` runs, actively prune up to 200 expired rows across the table using the existing `idx_ar_rate_limits_expires` index:
```sql
DELETE FROM agentrecap_rate_limits
WHERE ctid IN (
  SELECT ctid FROM agentrecap_rate_limits
  WHERE expires_at <= NOW()
  LIMIT 200
);
```
This keeps `agentrecap_rate_limits` permanently small without needing a separate cron job.

### 6.3 Layer 3: Pluggable Read-Proxy Failover (`ATPROTO_READ_PROXIES`)

Build `apps/web/lib/atproto-read.ts` so all unauthenticated XRPC reads (`getRecord`, `listRecords`) use an ordered failover pool:

1. **Endpoint order:**
   - Primary: `process.env.ATPROTO_PDS_HOST || process.env.ATPROTO_SERVICE || "https://bsky.social"`
   - For `getRecord` only (if `ATPROTO_USE_SLINGSHOT !== "0"`): `https://slingshot.microcosm.blue` (community edge cache supporting `com.atproto.repo.getRecord`!)
   - Additional fallback proxies from `process.env.ATPROTO_READ_PROXIES` (comma-separated base URLs, e.g. `https://bsky-proxy-1.workers.dev,https://bsky-proxy-2.workers.dev`).
2. **Failover & Circuit Breaker logic:**
   - Per-request timeout: `4000ms` via `AbortSignal.timeout(4000)`.
   - Keep an in-memory `Map<string, number>` (`cooldownUntilMs`) per upstream base URL.
   - If an upstream returns HTTP `429`, `502`, `503`, `504`, or times out, mark it in cooldown for `60_000ms` (or `Retry-After` header if present) and immediately retry on the next healthy endpoint in the pool.
   - Only return `503` if **all** configured endpoints fail/rate-limit.
3. **Ready-to-deploy Cloudflare Worker proxy (add later in 2 minutes if needed):**
   Document a ~20-line Worker in `apps/web/docs/read-proxy-worker.ts` that ONLY proxies `GET /xrpc/com.atproto.repo.getRecord` and `GET /xrpc/com.atproto.repo.listRecords` for your single `ATPROTO_REPO_DID` (locked to your DID so nobody can abuse your proxy for arbitrary Bluesky scraping!), optionally verified by an `X-Proxy-Secret` header (`ATPROTO_READ_PROXY_SECRET`).

---

## 7. Supabase Migration (`0002_bluesky_migration.sql`)

Create `apps/web/supabase/migrations/0002_bluesky_migration.sql`:
1. **Drop FK from `agentrecap_recap_reports` to `agentrecap_recaps`** (recaps now live on Bluesky, not Postgres), keeping `PRIMARY KEY (slug, ip_hash)` and adding an index on `slug` so `SELECT count(*) FROM agentrecap_recap_reports WHERE slug = $1` accurately counts reports without needing a `report_count` column on `agentrecap_recaps`!
2. **Add `agentrecap_atproto_session` table** (1 row max, RLS enabled, service_role only):
   ```sql
   CREATE TABLE IF NOT EXISTS agentrecap_atproto_session (
     id           TEXT PRIMARY KEY DEFAULT 'primary',
     did          TEXT NOT NULL,
     handle       TEXT NOT NULL,
     access_jwt   TEXT NOT NULL,
     refresh_jwt  TEXT NOT NULL,
     updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
   );
   ALTER TABLE agentrecap_atproto_session ENABLE ROW LEVEL SECURITY;
   ```
3. **Upgrade `agentrecap_check_rate_limit`** to actively prune up to 200 expired rows per call (Section 6.2).
4. **Drop `agentrecap_increment_view_count` function** (no longer called).
5. **Drop or archive `agentrecap_recaps`** (`DROP TABLE IF EXISTS agentrecap_recaps;` — safe before public launch; if there are already seed/test recaps you want to migrate first, run a one-off script before dropping).

---

## 8. File-by-File Implementation Plan

### Phase 1: Dependencies, Env & Schema
1. **`apps/web/package.json`**
   - Add `"@atproto/api": "^0.15.x"` (or match version used in `bambii-satyx/package.json`).
2. **`apps/web/.env.example`**
   - Add:
     ```env
     # Bluesky / AT Protocol (app-owned storage repo)
     ATPROTO_SERVICE=https://bsky.social
     ATPROTO_IDENTIFIER=agentrecap.bsky.social
     ATPROTO_APP_PASSWORD=xxxx-xxxx-xxxx-xxxx
     ATPROTO_REPO_DID=did:plc:...            # Resolve once & set so reads never call resolveHandle

     # Optional read failover proxies (comma-separated) & shared header secret
     ATPROTO_READ_PROXIES=
     ATPROTO_READ_PROXY_SECRET=
     ATPROTO_USE_SLINGSHOT=1

     # Stateless owner manageToken derivation (required in production)
     MANAGE_TOKEN_SECRET=replace-with-32-byte-random-hex

     # Configurable rate limits
     RATE_LIMIT_READS_PER_MIN=10
     RATE_LIMIT_CREATES_PER_HR=20
     RATE_LIMIT_PUBLIC_PER_DAY=10
     ```
3. **`apps/web/lexicons/*.json`**
   - Add lexicon schemas: `dev.agentrecap.recap.json`, `dev.agentrecap.unlisted.json`, `dev.agentrecap.featured.json`, `dev.agentrecap.hidden.json`, and `dev.agentrecap.rank.*.json`.
4. **`apps/web/supabase/migrations/0002_bluesky_migration.sql`**
   - Implement SQL changes from Section 7.

### Phase 2: Core ATProto Storage & Crypto Layer (`apps/web/lib/`)
5. **`apps/web/lib/atproto-tid.ts`** (new)
   - Implement a monotonic 13-char ATProto TID generator (`nextTid()`, RFC-compliant base32-sortable `234567abcdefghijklmnopqrstuvwxyz`, microsecond timestamp + random 10-bit clock ID) and zero-padding helpers for `rank.*` `rkey`s (`padInt(n, width)` clamped to `[0, 10^width - 1]`).
6. **`apps/web/lib/recap-crypto.ts`** (new)
   - `parseRecapSlug(slug)`
   - `generateUnlistedRkey()` (12-char `[a-z0-9]`) & `generateUnlistedKey()` (16-byte random → 22-char `base64url`)
   - `encryptUnlistedEnvelope(rkey, keyBytes, envelope)` / `decryptUnlistedEnvelope(rkey, keyBytes, record)` using `deflateRawSync` + `aes-128-gcm` with `AAD`
   - `encryptHiddenRecap(tid, record)` / `decryptHiddenRecap(tid, record)` using `HKDF(ADMIN_SECRET, tid)`
   - `deriveManageToken(rkey)` / `verifyManageToken(rkey, candidateToken)` using `HMAC-SHA256(MANAGE_TOKEN_SECRET, "manage:v1:" + rkey)` + `timingSafeEqual`
7. **`apps/web/lib/atproto-read.ts`** (new)
   - Unauthenticated `fetchRecord(collection, rkey)` and `listCollectionRecords(collection, { limit, reverse, cursor })` using `ATPROTO_REPO_DID`.
   - Implements the proxy failover pool + 60s per-endpoint cooldown on `429`/`5xx`/timeout (Section 6.3).
   - Resolves `ATPROTO_REPO_DID` from `ATPROTO_IDENTIFIER` once on boot if `ATPROTO_REPO_DID` env var is omitted (and logs a warning recommending setting `ATPROTO_REPO_DID`).
8. **`apps/web/lib/atproto-write.ts`** (new)
   - Manages authenticated `AtpAgent` with **two-level session cache**:
     1. In-memory cached `AtpAgent` session.
     2. Supabase `agentrecap_atproto_session` row (`resumeSession` on cold start → `refreshSession` on `ExpiredToken` → `login` only if refresh fails, then persist updated JWTs).
   - Export atomic write operations using `agent.com.atproto.repo.applyWrites`:
     - `createPublicRecap(input)` → writes `dev.agentrecap.recap/<tid>` + eligible `rank.*` records in 1 atomic `applyWrites`.
     - `createUnlistedRecap(input)` → writes encrypted `dev.agentrecap.unlisted/<rkey>`.
     - `updatePublicRecapMetadata(tid, patch)` → reads existing canonical recap, updates `dev.agentrecap.recap/<tid>`, `featured` (if `isFeatured`), and all `rank.*` records in 1 atomic `applyWrites`.
     - `updateUnlistedRecapMetadata(rkey, keyBytes, patch)` → decrypts, updates, re-encrypts `dev.agentrecap.unlisted/<rkey>` via `putRecord`.
     - `promoteUnlistedToPublic(rkey, keyBytes, patch)` → creates public recap + `rank.*`, overwrites unlisted record with encrypted `{ movedToPublicSlug: newTid }`.
     - `demotePublicToUnlisted(tid, patch)` → creates encrypted unlisted record, deletes `dev.agentrecap.recap/<tid>`, `featured`, and all `rank.*` records in 1 atomic `applyWrites`.
     - `deletePublicRecap(tid)` → deletes `recap`, `featured`, and all `rank.*` records in 1 atomic `applyWrites`.
     - `deleteUnlistedRecap(rkey)` → deletes `dev.agentrecap.unlisted/<rkey>`.
     - `moderatePublicRecap(tid, { moderationStatus, isFeatured, isPlausible })` → handles hide (move to encrypted `dev.agentrecap.hidden`), restore from `hidden`, toggle `dev.agentrecap.featured`, and toggle `isPlausible` (add/remove `rank.*` entries).
9. **`apps/web/lib/recaps-store.ts`** (new — high-level cached facade used by all pages & API routes)
   - `getCachedRecapBySlug(slug)` recapped in `unstable_cache` (`revalidate: 3600`, tag `recap:${slug}`). Returns `{ recap, movedToSlug? } | null`.
   - `getCachedGalleryFeed({ sort, harness, archetype, hasQuote, verifiedOnly, limit, cursor })` implementing Section 5.1 & 5.2, recapped in `unstable_cache` (`revalidate: 30`, tag `gallery`) for un-cursored / standard queries.
   - `getCachedFeaturedStrip(limit = 8)` recapped in `unstable_cache` (`revalidate: 60`, tag `gallery`).
   - `revalidateRecapCaches(slug, { touchGallery?: boolean })` calling `revalidateTag("recap:" + slug)`, `revalidatePath("/w/" + slug)`, `revalidatePath("/api/og/" + slug)`, and optionally `revalidateTag("gallery")` + `revalidatePath("/")` + `revalidatePath("/gallery")` + `revalidatePath("/leaderboard")`.
10. **`apps/web/lib/stats.ts`** & **`apps/web/lib/security.ts`**
    - Update `stats.ts`: recap `fetchGlobalStatsRow` in `unstable_cache` (`revalidate: 60`); replace `WrapDbRow` mappers with `AtpPublicRecapRecord` / `UnlistedRecapEnvelope` / `AtpGalleryCardRecord` mappers.
    - Update `security.ts`: add `enforceReadRateLimit(req)` using `RATE_LIMIT_READS_PER_MIN` (default `10`, window `60s`), remove unused `generateSlug` / `generateManageToken` (or redirect to `recap-crypto.ts`).

### Phase 3: Migrate API Routes & Pages
11. **`apps/web/app/api/recaps/route.ts`**
    - `POST`: validate + moderate + rate-limit (20/hr) → call `createPublicRecap` or `createUnlistedRecap` → call `supabase.rpc("agentrecap_record_recap_stats", ...)` → `revalidateRecapCaches` (if public) → return `{ slug, url, manageToken, visibility }`.
    - `GET`: apply `enforceReadRateLimit(req)` (10/min on origin misses!) → accept `cursor` instead of `offset` → call `getCachedGalleryFeed(...)` → return `{ items, nextCursor }` with `Cache-Control: public, s-maxage=30, stale-while-revalidate=300`.
12. **`apps/web/app/api/recaps/[slug]/route.ts`**
    - `GET`: validate slug → `enforceReadRateLimit(req)` (origin misses only) → `getCachedRecapBySlug(slug)` (if `movedToSlug`, return 307 redirect or follow transparently) → hydrate with cached `fetchGlobalStatsRow` → return JSON with `Cache-Control: public, s-maxage=300, stale-while-revalidate=3600` (plus `X-Robots-Tag: noindex, nofollow` if unlisted).
    - `PATCH`: verify HMAC `manageToken` against `parsed.rkey` → handle in-place metadata update OR visibility transition (`promoteUnlistedToPublic` / `demotePublicToUnlisted`) → adjust `public_recaps` counter if visibility flipped → `revalidateRecapCaches` → return hydrated recap + `{ manageToken }` if slug changed.
    - `DELETE`: verify HMAC `manageToken` → `deletePublicRecap` or `deleteUnlistedRecap` → `revalidateRecapCaches` → return `{ deleted: true, slug }`.
13. **`apps/web/app/api/recaps/[slug]/report/route.ts`**
    - Only allow reporting public recaps (`parseRecapSlug(slug)?.kind === "public"`).
    - Insert `(slug, ip_hash, reason)` into `agentrecap_recap_reports` (dedupes on PK `23505`).
    - Query `COUNT(*)` for `slug` in `agentrecap_recap_reports`; if `>= 3`, call `moderatePublicRecap(slug, { moderationStatus: "hidden" })` and `revalidateRecapCaches`.
14. **`apps/web/app/api/admin/moderate/route.ts`**
    - Call `moderatePublicRecap(slug, ...)` on Bluesky + `revalidateRecapCaches`.
15. **`apps/web/app/api/auth/github/start/route.ts`** & **`callback/route.ts`**
    - `start`: verify `manageToken` via stateless HMAC + check recap exists via `getCachedRecapBySlug(slug)` → sign OAuth state.
    - `callback`: update `githubVerified`, `githubUsername`, `githubAvatarUrl`, `displayName` on Bluesky (`updatePublicRecapMetadata` or `updateUnlistedRecapMetadata`) → `revalidateRecapCaches` → redirect to `/r/${state.slug}?verified=1`.
16. **`apps/web/app/api/og/[slug]/route.tsx`**
    - Replace Supabase query with `getCachedRecapBySlug(slug)` (if `movedToSlug`, fetch target). Keep existing `Cache-Control: public, s-maxage=86400, stale-while-revalidate=604800`.
17. **`apps/web/app/page.tsx`**, **`gallery/page.tsx`**, **`leaderboard/page.tsx`**, **`r/[slug]/page.tsx`**
    - Replace `export const dynamic = "force-dynamic"` with `export const revalidate = 60` (home), `30` (gallery/leaderboard), `3600` (recap page).
    - Replace direct Supabase recap queries with `recaps-store.ts` helpers.
    - In `r/[slug]/page.tsx`: remove `agentrecap_increment_view_count` RPC; if `movedToSlug` is returned, call Next.js `redirect(\`/w/\${movedToSlug}\`)`.

### Phase 4: Client Components & CLI Compatibility
18. **`apps/web/components/GalleryClient.tsx`**
    - Switch `nextOffset: number | null` → `nextCursor: string | null` and query param `offset` → `cursor`.
    - Pass `initialNextCursor` from `gallery/page.tsx`.
    - Guard `useEffect` with a `didMountRef` so SSR initial load doesn't immediately fire a duplicate `GET /api/recaps`.
19. **`apps/web/components/LeaderboardClient.tsx`**
    - Guard `useEffect` with a `didMountRef` so SSR initial load doesn't immediately fire a duplicate `GET /api/recaps`.
20. **`apps/web/components/RecapStoryClient.tsx`**
    - Update `saveOwnerChanges()`: if `PATCH` returns a new `slug` (visibility toggle), store `data.manageToken` under `sessionStorage["aw_manage_" + data.slug]`, remove old key, update `manageToken` state, and call `router.replace(\`/w/\${data.slug}\`)`.
21. **`packages/cli/src/publish.ts` & `packages/shared/src/schema.ts`**
    - In `patchPublishedRecap()`: read `data.slug` and `data.manageToken` from the `PATCH` response if present, and persist updated `slug`, `url`, and `manageToken` to `~/.agentrecap/last-publish.json`.
    - In `packages/shared/src/schema.ts`: bump `sourceSlug` (line 336) and `adminModerateRequestSchema.slug` (line 340) from `.max(32)` to `.max(64)` (since unlisted slugs `u_<12>_<22>` are 37 chars). Also in `apps/web/app/api/recaps/[slug]/route.ts` (line 21), replace the `slug.length > 32` check with `parseRecapSlug(slug)`.
    - Privacy detail for `POST /api/waitlist`: if `sourceSlug` starts with `u_`, strip the `<key>` suffix before storing (store only `u_<rkey>`) so waitlist rows never hold an unlisted recap's decryption key.

### Phase 5: Optional Proxy Worker Template
22. **`apps/web/docs/read-proxy-worker.ts`** (new reference file)
    - ~25-line Cloudflare Worker locked strictly to `GET /xrpc/com.atproto.repo.{getRecord,listRecords}` with `repo === env.ALLOWED_DID` and optional `X-Proxy-Secret` header check.

---

## 9. Verification & Test Checklist

Before shipping, the implementing agent must verify:

1. **Unit Tests (`tests/atproto-storage.test.ts` via `vitest`):**
   - Monotonic TID ordering: 1,000 rapidly generated TIDs are strictly unique and lexicographically sorted.
   - Rank `rkey` ordering: zero-padded `tokens`, `curses`, `polite`, `harnesses`, `streak`, `nightowl` keys sort identically to numerical descending order.
   - Unlisted crypto round-trip: `encryptUnlistedEnvelope` → `decryptUnlistedEnvelope` preserves `RecapPayloadV1` (including floats!) verbatim; wrong key or swapped `rkey` (AAD mismatch) throws.
   - Stateless HMAC manage token: valid token passes, altered token or mismatched `rkey` fails constant-time check.
   - Proxy failover: mock `429` on primary endpoint → automatically fails over to secondary proxy, puts primary on cooldown, and succeeds.
2. **Typecheck & Build:**
   - `pnpm -r typecheck`
   - `pnpm --filter @agentrecap/web build`
   - `pnpm test`
3. **End-to-End Integration Smoke Tests (against a dedicated dev Bluesky account):**
   - Create unlisted recap → inspect raw record on `bsky.social` via `listRecords` and verify **zero plaintext stats/quotes/names** are visible.
   - Load `/w/u_<rkey>_<key>` and `/api/og/u_<rkey>_<key>` → verify SSR renders, OG PNG generates, `robots` is `noindex`, and response headers include `s-maxage`.
   - Toggle Unlisted → Public via Owner Bar → verify redirect to `/r/<tid>`, old unlisted URL redirects cleanly, card appears in `/gallery` and `/leaderboard`, and `manageToken` remains valid for edits & GitHub OAuth.
   - Toggle Public → Unlisted → verify card disappears from `dev.agentrecap.recap`, `featured`, and all `rank.*` collections.
   - Submit 3 reports from 3 simulated IPs → verify auto-hide removes card from `dev.agentrecap.recap` & `rank.*` and moves encrypted copy to `dev.agentrecap.hidden`.
   - Admin feature / unfeature / restore via `/api/admin/moderate`.
   - Delete recap via Owner Bar & CLI `--delete` → verify `404` on `/r/<slug>` and record removed from PDS.
   - Trigger >10 uncached requests/min from same IP to `/api/recaps` → verify HTTP `429` and verify expired rows in `agentrecap_rate_limits` are actively pruned.
