import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RecapPayloadV1 } from "@agentrecap/shared";
import { computeRankEntries, nextTid, padInt } from "../apps/web/lib/atproto-tid";
import {
  AtprotoUpstreamUnavailableError,
  fetchRecord,
  getReadEndpointCooldown,
  resetReadEndpointCooldowns,
} from "../apps/web/lib/atproto-read";
import { COLLECTIONS, type AtpPublicRecapRecord, type UnlistedRecapEnvelope } from "../apps/web/lib/atproto-types";
import {
  buildUnlistedSlug,
  decryptHiddenRecap,
  decryptUnlistedEnvelope,
  deriveManageToken,
  encryptHiddenRecap,
  encryptUnlistedEnvelope,
  generateUnlistedKey,
  generateUnlistedRkey,
  parseRecapSlug,
  verifyManageToken,
} from "../apps/web/lib/recap-crypto";

function makeSamplePayload(): RecapPayloadV1 {
  const hourly = new Array<number>(24).fill(0);
  hourly[2] = 60;
  hourly[14] = 40;
  const weekday = [15, 20, 20, 15, 10, 10, 10];
  const monthly = [10, 10, 10, 10, 10, 10, 10, 10, 5, 5, 5, 5];
  const monthlyTokens = monthly.map((m) => m * 100_000);

  return {
    schemaVersion: 1,
    year: 2026,
    generatedAt: "2026-12-23T00:00:00.000Z",
    timezoneOffsetMin: -300,
    totals: {
      sessions: 18,
      prompts: 100,
      subagentTurns: 12,
      userWords: 1200,
      assistantWords: 24000,
      avgPromptWords: 12,
      longestPromptWords: 180,
      activeDays: 25,
      activeMonths: 12,
      distinctProjects: 4,
      totalTokens: 10_000_000,
      inputTokens: 1_000_000,
      outputTokens: 500_000,
      cacheReadTokens: 8_000_000,
      cacheWriteTokens: 500_000,
      reasoningTokens: 0,
      estimatedUsd: 123.4567, // float preserved verbatim inside encrypted envelope
      tokensEstimatedPct: 0,
    },
    harnesses: [
      {
        id: "claude_code",
        sessions: 12,
        prompts: 70,
        tokens: 7_000_000,
        estimatedUsd: 80.12,
        firstSeenMonth: 0,
        lastSeenMonth: 11,
      },
      {
        id: "codex",
        sessions: 6,
        prompts: 30,
        tokens: 3_000_000,
        estimatedUsd: 43.3367,
        firstSeenMonth: 2,
        lastSeenMonth: 11,
      },
    ],
    orchestratorsDetected: ["herdr"],
    topModels: [
      { model: "claude-opus-4-6", turns: 80, tokens: 7_000_000, estimatedUsd: 80.12 },
    ],
    rhythm: {
      hourlyPrompts: hourly,
      weekdayPrompts: weekday,
      monthlyPrompts: monthly,
      monthlyTokens,
      peakHour: 2,
      peakWeekday: 1,
      peakMonth: 0,
      peakDayDate: "2026-04-12",
      peakDayPrompts: 22,
      peakDayTokens: 2_500_000,
      peakDayHarnesses: 2,
      longestStreakDays: 10,
      longestBreakDays: 4,
      longestSessionMin: 95,
      longestSessionPrompts: 32,
      nightOwlPct: 60,
      weekendPct: 25,
      sundayEveningPct: 8,
    },
    behavior: {
      curseCount: 14,
      cursedPrompts: 10,
      politeCount: 18,
      apologyCount: 3,
      allCapsPrompts: 2,
      lowercasePromptsPct: 65,
      shortPromptsCount: 20,
      manifestoPromptsCount: 2,
      scopeCreepCount: 12,
      exclamationCount: 15,
      questionPrompts: 28,
      retryLoopCount: 6,
      wastedTokensEstimate: 600_000,
      abortedTurns: 4,
      sameRepoSwitches: 6,
      multiHarnessDays: 5,
      fastestCrashoutSec: 120,
      earlyPolitePct: 35,
      lateCursePct: 12,
      topCurseWords: [{ word: "fuck", count: 8 }],
      topCatchphrases: [{ phrase: "actually", count: 14 }],
    },
    tools: {
      totalToolCalls: 250,
      maxToolCallsInOneTurn: 18,
      avgToolCallsPerPrompt: 2.5,
      toolErrorCount: 7,
      topTools: [{ name: "bash", count: 120 }],
    },
    highlightQuote: {
      text: "bro why did you rewrite the whole auth file",
      harness: "claude_code",
      hour: 2,
      month: 3,
      category: "crashout",
    },
    archetypeId: "three_am_goblin",
    agiVerdictId: "probation",
    badgeIds: ["asked_dad"],
  };
}

describe("ATProto TID & lexicographical rank keys", () => {
  it("generates 1,000 rapidly called TIDs that are strictly unique and lexicographically sorted", () => {
    const tids: string[] = [];
    for (let i = 0; i < 1000; i++) {
      tids.push(nextTid());
    }

    const unique = new Set(tids);
    expect(unique.size).toBe(1000);

    for (let i = 0; i < tids.length; i++) {
      expect(tids[i]).toMatch(/^[234567a-z]{13}$/);
      if (i > 0) {
        expect(tids[i] > tids[i - 1]).toBe(true);
      }
    }
  });

  it("zero-pads rank rkeys across all 6 boards so ASCII descending matches numerical descending", () => {
    const samples = [
      {
        tid: "3lf2k9x4m2p8a",
        totalTokens: 500,
        curseCount: 9,
        politeCount: 100,
        harnessCount: 2,
        sameRepoSwitches: 5,
        longestStreak: 9,
        nightOwlPct: 9,
        totalPrompts: 5000,
      },
      {
        tid: "3lf2k9x4m2p8b",
        totalTokens: 12_000_000_000,
        curseCount: 1200,
        politeCount: 42,
        harnessCount: 11,
        sameRepoSwitches: 3,
        longestStreak: 120,
        nightOwlPct: 100,
        totalPrompts: 80,
      },
      {
        tid: "3lf2k9x4m2p8c",
        totalTokens: 99_999,
        curseCount: 45,
        politeCount: 9999,
        harnessCount: 2,
        sameRepoSwitches: 120,
        longestStreak: 365,
        nightOwlPct: 60,
        totalPrompts: 900,
      },
      {
        tid: "3lf2k9x4m2p8d",
        totalTokens: 5_000_000,
        curseCount: 45,
        politeCount: 100,
        harnessCount: 11,
        sameRepoSwitches: 40,
        longestStreak: 40,
        nightOwlPct: 60,
        totalPrompts: 15_000,
      },
    ];

    const byCollection = new Map<string, Array<{ tid: string; rkey: string }>>();
    for (const s of samples) {
      const entries = computeRankEntries({ ...s, isPlausible: true }, s.tid);
      expect(entries).toHaveLength(6);
      for (const e of entries) {
        const list = byCollection.get(e.collection) ?? [];
        list.push({ tid: s.tid, rkey: e.rkey });
        byCollection.set(e.collection, list);
      }
    }

    const sortDesc = (col: string) =>
      [...(byCollection.get(col) ?? [])]
        .sort((a, b) => (a.rkey < b.rkey ? 1 : a.rkey > b.rkey ? -1 : 0))
        .map((x) => x.tid);

    expect(sortDesc(COLLECTIONS.rankTokens)).toEqual([
      "3lf2k9x4m2p8b",
      "3lf2k9x4m2p8d",
      "3lf2k9x4m2p8c",
      "3lf2k9x4m2p8a",
    ]);
    expect(sortDesc(COLLECTIONS.rankCurses)).toEqual([
      "3lf2k9x4m2p8b",
      "3lf2k9x4m2p8d",
      "3lf2k9x4m2p8c",
      "3lf2k9x4m2p8a",
    ]);
    expect(sortDesc(COLLECTIONS.rankPolite)).toEqual([
      "3lf2k9x4m2p8c",
      "3lf2k9x4m2p8d",
      "3lf2k9x4m2p8a",
      "3lf2k9x4m2p8b",
    ]);
    expect(sortDesc(COLLECTIONS.rankHarnesses)).toEqual([
      "3lf2k9x4m2p8d", // 11 harnesses, 40 switches
      "3lf2k9x4m2p8b", // 11 harnesses, 3 switches
      "3lf2k9x4m2p8c", // 2 harnesses, 120 switches
      "3lf2k9x4m2p8a", // 2 harnesses, 5 switches
    ]);
    expect(sortDesc(COLLECTIONS.rankStreak)).toEqual([
      "3lf2k9x4m2p8c",
      "3lf2k9x4m2p8b",
      "3lf2k9x4m2p8d",
      "3lf2k9x4m2p8a",
    ]);
    expect(sortDesc(COLLECTIONS.rankNightOwl)).toEqual([
      "3lf2k9x4m2p8b", // 100%
      "3lf2k9x4m2p8d", // 60%, 15000 prompts
      "3lf2k9x4m2p8c", // 60%, 900 prompts
      "3lf2k9x4m2p8a", // 9%
    ]);

    // Implausible recaps get zero rank entries
    expect(computeRankEntries({ ...samples[0], isPlausible: false }, samples[0].tid)).toEqual([]);

    // padInt clamps out-of-range values safely
    expect(padInt(-50, 4)).toBe("0000");
    expect(padInt(999_999, 4)).toBe("9999");
  });
});

describe("Unlisted AES-128-GCM encryption, hidden quarantine & stateless HMAC manage tokens", () => {
  it("round-trips UnlistedRecapEnvelope preserving floats verbatim and rejects wrong key or AAD mismatch", () => {
    const rkey = generateUnlistedRkey();
    const { keyBytes, keyB64 } = generateUnlistedKey();
    const slug = buildUnlistedSlug(rkey, keyB64);

    expect(slug).toHaveLength(37);
    const parsed = parseRecapSlug(slug);
    expect(parsed?.kind).toBe("unlisted");
    if (parsed?.kind === "unlisted") {
      expect(parsed.rkey).toBe(rkey);
      expect(parsed.keyBytes.equals(keyBytes)).toBe(true);
    }

    const envelope: UnlistedRecapEnvelope = {
      schemaVersion: 1,
      year: 2026,
      createdAt: "2026-12-23T00:00:00.000Z",
      updatedAt: "2026-12-23T00:00:00.000Z",
      isPlausible: true,
      displayName: "Secret Builder",
      githubVerified: false,
      githubUsername: null,
      githubAvatarUrl: null,
      promoLinks: [{ platform: "x", url: "https://x.com/builder" }],
      cliVersion: "1.0.0",
      payload: makeSamplePayload(),
    };

    const encrypted = encryptUnlistedEnvelope(rkey, keyBytes, envelope);
    const rawSerialized = JSON.stringify(encrypted);
    expect(rawSerialized).not.toContain("Secret Builder");
    expect(rawSerialized).not.toContain("rewrite the whole auth file");
    expect(rawSerialized).not.toContain("three_am_goblin");

    const decrypted = decryptUnlistedEnvelope(rkey, keyBytes, encrypted);
    expect(decrypted).toEqual(envelope);
    expect(decrypted.payload.totals.estimatedUsd).toBe(123.4567);

    // Wrong key fails
    const { keyBytes: wrongKey } = generateUnlistedKey();
    expect(() => decryptUnlistedEnvelope(rkey, wrongKey, encrypted)).toThrow();

    // Swapped rkey (AAD mismatch) fails
    const otherRkey = generateUnlistedRkey();
    expect(() => decryptUnlistedEnvelope(otherRkey, keyBytes, encrypted)).toThrow();
  });

  it("encrypts and decrypts hidden moderation quarantine recaps with HKDF(ADMIN_SECRET, tid)", () => {
    const tid = nextTid();
    const payload = makeSamplePayload();
    const rec: AtpPublicRecapRecord = {
      $type: COLLECTIONS.recap,
      schemaVersion: 1,
      year: 2026,
      createdAt: "2026-12-23T00:00:00.000Z",
      updatedAt: "2026-12-23T00:00:00.000Z",
      isFeatured: false,
      isPlausible: true,
      displayName: "Quarantined User",
      githubVerified: false,
      promoLinksJson: "[]",
      archetypeId: "three_am_goblin",
      agiVerdictId: "probation",
      primaryHarness: "claude_code",
      harnessIds: ["claude_code"],
      harnessCount: 1,
      totalPrompts: 100,
      totalSessions: 18,
      totalTokens: 10_000_000,
      estimatedUsdCents: 12346,
      curseCount: 14,
      politeCount: 18,
      apologyCount: 3,
      sameRepoSwitches: 6,
      longestStreak: 10,
      nightOwlPct: 60,
      hasQuote: true,
      badgeIds: ["asked_dad"],
      cliVersion: "1.0.0",
      payloadJson: JSON.stringify(payload),
    };

    const hidden = encryptHiddenRecap(tid, rec);
    expect(JSON.stringify(hidden)).not.toContain("Quarantined User");
    expect(decryptHiddenRecap(tid, hidden)).toEqual(rec);
    expect(() => decryptHiddenRecap(nextTid(), hidden)).toThrow();
  });

  it("verifies stateless HMAC manage tokens in constant time and rejects invalid slugs/tokens", () => {
    const rkey = nextTid();
    const token = deriveManageToken(rkey);
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(verifyManageToken(rkey, token)).toBe(true);

    // Altered character fails
    const altered = (token[0] === "a" ? "b" : "a") + token.slice(1);
    expect(verifyManageToken(rkey, altered)).toBe(false);

    // Mismatched rkey fails
    expect(verifyManageToken(nextTid(), token)).toBe(false);

    // Non-hex / short fails
    expect(verifyManageToken(rkey, "not-a-valid-token")).toBe(false);

    // Slug parser rejects invalid formats
    expect(parseRecapSlug("")).toBeNull();
    expect(parseRecapSlug("invalid_slug")).toBeNull();
    expect(parseRecapSlug("u_short_key")).toBeNull();
    expect(parseRecapSlug(rkey)).toEqual({ kind: "public", rkey });
  });
});

describe("ATProto read proxy failover & cooldown circuit breaker", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetReadEndpointCooldowns();
    process.env.ATPROTO_REPO_DID = "did:plc:testrepo1234567890abcdef";
    process.env.ATPROTO_PDS_HOST = "https://primary.test";
    process.env.ATPROTO_USE_SLINGSHOT = "0";
    process.env.ATPROTO_READ_PROXIES = "https://proxy1.test,https://proxy2.test";
    process.env.ATPROTO_READ_PROXY_SECRET = "super-secret";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("fails over to secondary proxy on HTTP 429, places primary on cooldown, and skips primary on next call", async () => {
    const calls: Array<{ url: string; secret: string | null }> = [];

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      calls.push({ url, secret: headers.get("X-Proxy-Secret") });

      if (url.startsWith("https://primary.test")) {
        return new Response("Too Many Requests", {
          status: 429,
          headers: { "Retry-After": "45" },
        });
      }
      if (url.startsWith("https://proxy1.test")) {
        return new Response(
          JSON.stringify({
            uri: "at://did:plc:testrepo1234567890abcdef/dev.agentrecap.recap/3lf2k9x4m2p8q",
            value: { displayName: "From Proxy 1" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const first = await fetchRecord<{ displayName: string }>(COLLECTIONS.recap, "3lf2k9x4m2p8q");
    expect(first?.value.displayName).toBe("From Proxy 1");
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toContain("https://primary.test");
    expect(calls[0].secret).toBeNull();
    expect(calls[1].url).toContain("https://proxy1.test");
    expect(calls[1].secret).toBe("super-secret");
    expect(getReadEndpointCooldown("https://primary.test")).toBeGreaterThan(Date.now());

    // Second request immediately skips cooled-down primary and hits proxy1 directly
    const second = await fetchRecord<{ displayName: string }>(COLLECTIONS.recap, "3lf2k9x4m2p8q");
    expect(second?.value.displayName).toBe("From Proxy 1");
    expect(calls).toHaveLength(3);
    expect(calls[2].url).toContain("https://proxy1.test");
  });

  it("returns null on RecordNotFound without cooling down primary", async () => {
    globalThis.fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({ error: "RecordNotFound", message: "Could not locate record: ..." }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    const res = await fetchRecord(COLLECTIONS.recap, "3lf2k9x4m2p8q");
    expect(res).toBeNull();
    expect(getReadEndpointCooldown("https://primary.test")).toBe(0);
  });

  it("throws AtprotoUpstreamUnavailableError (503) when all configured upstreams fail", async () => {
    globalThis.fetch = vi.fn(async () => {
      return new Response("Service Unavailable", { status: 503 });
    }) as typeof fetch;

    await expect(fetchRecord(COLLECTIONS.recap, "3lf2k9x4m2p8q")).rejects.toBeInstanceOf(
      AtprotoUpstreamUnavailableError,
    );
  });
});
