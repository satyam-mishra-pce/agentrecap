import {
  AtpAgent,
  type AtpPersistSessionHandler,
  type AtpSessionData,
  type ComAtprotoRepoApplyWrites,
} from "@atproto/api";
import type { PromoLink, RecapPayloadV1 } from "@agentrecap/shared";
import { computeRankEntries, nextTid } from "./atproto-tid";
import {
  COLLECTIONS,
  type AtpGalleryCardRecord,
  type AtpHiddenRecapRecord,
  type AtpPublicRecapRecord,
  type AtpUnlistedRecapRecord,
  type UnlistedRecapEnvelope,
} from "./atproto-types";
import { getSupabaseAdmin } from "./supabase";
import {
  buildUnlistedSlug,
  decryptHiddenRecap,
  decryptUnlistedEnvelope,
  deriveManageToken,
  encryptHiddenRecap,
  encryptUnlistedEnvelope,
  generateUnlistedKey,
  generateUnlistedRkey,
} from "./recap-crypto";

const SESSION_ROW_ID = "primary";

let cachedAgent: AtpAgent | null = null;
let initPromise: Promise<AtpAgent> | null = null;

function getAtprotoServiceUrl(): string {
  return (process.env.ATPROTO_SERVICE || "https://bsky.social").replace(/\/$/, "");
}

function getAtprotoCredentials(): { identifier: string; password: string } {
  const rawIdentifier =
    process.env.ATPROTO_IDENTIFIER || process.env.NEXT_PUBLIC_BSKY_HANDLE || "";
  const password = process.env.ATPROTO_APP_PASSWORD || process.env.BSKY_PASSWORD || "";
  const identifier = rawIdentifier.trim().replace(/^@/, "");
  if (!identifier || !password) {
    throw new Error(
      "Missing ATPROTO_IDENTIFIER (or NEXT_PUBLIC_BSKY_HANDLE) and ATPROTO_APP_PASSWORD (or BSKY_PASSWORD).",
    );
  }
  return { identifier, password };
}

async function persistSessionToSupabase(session: AtpSessionData): Promise<void> {
  try {
    const supabase = getSupabaseAdmin();
    await supabase.from("agentrecap_atproto_session").upsert(
      {
        id: SESSION_ROW_ID,
        did: session.did,
        handle: session.handle,
        access_jwt: session.accessJwt,
        refresh_jwt: session.refreshJwt,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );
  } catch (err) {
    // Non-fatal: in-memory session still works even if DB cache write hiccups
    console.warn("[atproto-write] Failed to persist session cache:", err);
  }
}

async function loadSessionFromSupabase(): Promise<AtpSessionData | null> {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("agentrecap_atproto_session")
      .select("did, handle, access_jwt, refresh_jwt")
      .eq("id", SESSION_ROW_ID)
      .maybeSingle();

    if (error || !data || !data.access_jwt || !data.refresh_jwt) {
      return null;
    }
    return {
      did: String(data.did),
      handle: String(data.handle),
      accessJwt: String(data.access_jwt),
      refreshJwt: String(data.refresh_jwt),
      active: true,
    };
  } catch {
    return null;
  }
}

function createAgentInstance(): AtpAgent {
  const persistSession: AtpPersistSessionHandler = (evt, session) => {
    if ((evt === "create" || evt === "update") && session) {
      void persistSessionToSupabase(session);
    }
  };

  return new AtpAgent({
    service: getAtprotoServiceUrl(),
    persistSession,
  });
}

async function loginFresh(agent: AtpAgent): Promise<AtpAgent> {
  const { identifier, password } = getAtprotoCredentials();
  const res = await agent.login({ identifier, password });
  if (agent.session) {
    await persistSessionToSupabase(agent.session);
  } else if (res.data.accessJwt && res.data.refreshJwt) {
    await persistSessionToSupabase({
      did: res.data.did,
      handle: res.data.handle,
      accessJwt: res.data.accessJwt,
      refreshJwt: res.data.refreshJwt,
      active: true,
    });
  }
  return agent;
}

async function getAuthenticatedAgent(): Promise<AtpAgent> {
  if (cachedAgent?.hasSession) {
    return cachedAgent;
  }

  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    const agent = createAgentInstance();
    const stored = await loadSessionFromSupabase();

    if (stored) {
      try {
        await agent.resumeSession(stored);
        if (agent.hasSession) {
          cachedAgent = agent;
          return agent;
        }
      } catch {
        // Stored session expired or revoked — try explicit refresh, then fall back to login
        try {
          if (agent.session?.refreshJwt) {
            await agent.sessionManager.refreshSession();
            if (agent.hasSession && agent.session) {
              await persistSessionToSupabase(agent.session);
              cachedAgent = agent;
              return agent;
            }
          }
        } catch {
          // Fall through to fresh login
        }
      }
    }

    await loginFresh(agent);
    cachedAgent = agent;
    return agent;
  })();

  try {
    return await initPromise;
  } finally {
    initPromise = null;
  }
}

function isAuthError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { status?: number; error?: string; message?: string };
  if (e.status === 401) return true;
  if (e.error === "ExpiredToken" || e.error === "InvalidToken") return true;
  const msg = String(e.message ?? "");
  return msg.includes("ExpiredToken") || msg.includes("InvalidToken") || msg.includes("Token could not be verified");
}

function isNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { status?: number; error?: string; message?: string };
  if (e.status === 404) return true;
  if (e.error === "RecordNotFound") return true;
  const msg = String(e.message ?? "");
  return msg.includes("Could not locate record") || msg.includes("RecordNotFound");
}

async function withAuthenticatedAgent<T>(
  fn: (agent: AtpAgent, repoDid: string) => Promise<T>,
): Promise<T> {
  const agent = await getAuthenticatedAgent();
  const repoDid = agent.session?.did || process.env.ATPROTO_REPO_DID;
  if (!repoDid) {
    throw new Error("Authenticated ATProto agent is missing repo DID.");
  }

  try {
    return await fn(agent, repoDid);
  } catch (err) {
    if (!isAuthError(err)) throw err;

    // Refresh session first; only call createSession (login) if refresh fails
    try {
      await agent.sessionManager.refreshSession();
      if (agent.session) {
        await persistSessionToSupabase(agent.session);
      }
    } catch {
      cachedAgent = null;
      await loginFresh(agent);
      cachedAgent = agent;
    }

    const nextDid = agent.session?.did || repoDid;
    return fn(agent, nextDid);
  }
}

async function getRecordViaAgent<T>(
  agent: AtpAgent,
  repo: string,
  collection: string,
  rkey: string,
): Promise<T | null> {
  try {
    const res = await agent.com.atproto.repo.getRecord({
      repo,
      collection,
      rkey,
    });
    return (res.data.value as T) ?? null;
  } catch (err) {
    if (isNotFoundError(err)) return null;
    throw err;
  }
}

async function safeDeleteRecord(
  agent: AtpAgent,
  repo: string,
  collection: string,
  rkey: string,
): Promise<void> {
  try {
    await agent.com.atproto.repo.deleteRecord({
      repo,
      collection,
      rkey,
    });
  } catch (err) {
    if (!isNotFoundError(err)) throw err;
  }
}

export function buildPublicRecapRecord(input: {
  payload: RecapPayloadV1;
  displayName: string;
  promoLinks: PromoLink[];
  cliVersion: string;
  isPlausible: boolean;
  isFeatured?: boolean;
  githubVerified?: boolean;
  githubUsername?: string | null;
  githubAvatarUrl?: string | null;
  createdAt?: string;
  updatedAt?: string;
}): AtpPublicRecapRecord {
  const now = new Date().toISOString();
  const createdAt = input.createdAt ?? now;
  const updatedAt = input.updatedAt ?? now;
  const payload = input.payload;
  const primaryHarness = payload.harnesses[0]?.id ?? "claude_code";
  const harnessIds = payload.harnesses.map((h) => h.id);

  const rec: AtpPublicRecapRecord = {
    $type: COLLECTIONS.recap,
    schemaVersion: 1,
    year: Math.floor(payload.year),
    createdAt,
    updatedAt,
    isFeatured: Boolean(input.isFeatured),
    isPlausible: Boolean(input.isPlausible),
    displayName: input.displayName.trim(),
    githubVerified: Boolean(input.githubVerified),
    promoLinksJson: JSON.stringify(input.promoLinks ?? []),
    archetypeId: payload.archetypeId,
    agiVerdictId: payload.agiVerdictId,
    primaryHarness,
    harnessIds,
    harnessCount: Math.floor(harnessIds.length),
    totalPrompts: Math.floor(payload.totals.prompts),
    totalSessions: Math.floor(payload.totals.sessions),
    totalTokens: Math.floor(payload.totals.totalTokens),
    estimatedUsdCents: Math.max(0, Math.round(payload.totals.estimatedUsd * 100)),
    curseCount: Math.floor(payload.behavior.curseCount),
    politeCount: Math.floor(payload.behavior.politeCount),
    apologyCount: Math.floor(payload.behavior.apologyCount),
    sameRepoSwitches: Math.floor(payload.behavior.sameRepoSwitches),
    longestStreak: Math.floor(payload.rhythm.longestStreakDays),
    nightOwlPct: Math.floor(payload.rhythm.nightOwlPct),
    hasQuote: Boolean(payload.highlightQuote),
    badgeIds: Array.isArray(payload.badgeIds) ? payload.badgeIds : [],
    cliVersion: input.cliVersion || "1.0.0",
    payloadJson: JSON.stringify(payload),
  };

  if (input.githubVerified && input.githubUsername) {
    rec.githubUsername = input.githubUsername;
  }
  if (input.githubVerified && input.githubAvatarUrl) {
    rec.githubAvatarUrl = input.githubAvatarUrl;
  }
  if (payload.highlightQuote) {
    rec.highlightQuoteJson = JSON.stringify(payload.highlightQuote);
  }

  return rec;
}

export function buildGalleryCardRecord(
  collection: string,
  slug: string,
  record: AtpPublicRecapRecord,
): AtpGalleryCardRecord {
  const card: AtpGalleryCardRecord = {
    $type: collection,
    slug,
    year: Math.floor(record.year),
    createdAt: record.createdAt,
    isFeatured: Boolean(record.isFeatured),
    displayName: record.displayName,
    githubVerified: Boolean(record.githubVerified),
    promoLinksJson: record.promoLinksJson,
    archetypeId: record.archetypeId,
    agiVerdictId: record.agiVerdictId,
    primaryHarness: record.primaryHarness,
    harnessIds: record.harnessIds,
    harnessCount: Math.floor(record.harnessCount),
    totalPrompts: Math.floor(record.totalPrompts),
    totalSessions: Math.floor(record.totalSessions),
    totalTokens: Math.floor(record.totalTokens),
    estimatedUsdCents: Math.floor(record.estimatedUsdCents),
    curseCount: Math.floor(record.curseCount),
    politeCount: Math.floor(record.politeCount),
    apologyCount: Math.floor(record.apologyCount),
    sameRepoSwitches: Math.floor(record.sameRepoSwitches),
    longestStreak: Math.floor(record.longestStreak),
    nightOwlPct: Math.floor(record.nightOwlPct),
    hasQuote: Boolean(record.hasQuote),
    badgeIds: record.badgeIds,
  };

  if (record.githubVerified && record.githubUsername) {
    card.githubUsername = record.githubUsername;
  }
  if (record.githubVerified && record.githubAvatarUrl) {
    card.githubAvatarUrl = record.githubAvatarUrl;
  }
  if (record.highlightQuoteJson) {
    card.highlightQuoteJson = record.highlightQuoteJson;
  }

  return card;
}

type WriteOp = ComAtprotoRepoApplyWrites.InputSchema["writes"][number];

function createOp(collection: string, rkey: string, value: object): WriteOp {
  return {
    $type: "com.atproto.repo.applyWrites#create",
    collection,
    rkey,
    value: value as Record<string, unknown>,
  };
}

function updateOp(collection: string, rkey: string, value: object): WriteOp {
  return {
    $type: "com.atproto.repo.applyWrites#update",
    collection,
    rkey,
    value: value as Record<string, unknown>,
  };
}

function deleteOp(collection: string, rkey: string): WriteOp {
  return {
    $type: "com.atproto.repo.applyWrites#delete",
    collection,
    rkey,
  };
}

export interface CreateRecapInput {
  payload: RecapPayloadV1;
  displayName: string | null;
  promoLinks: PromoLink[];
  cliVersion: string;
  isPlausible: boolean;
}

export interface RecapMetadataPatch {
  displayName?: string | null;
  promoLinks?: PromoLink[];
  githubVerified?: boolean;
  githubUsername?: string | null;
  githubAvatarUrl?: string | null;
}

export async function createPublicRecap(input: CreateRecapInput): Promise<{
  slug: string;
  manageToken: string;
  record: AtpPublicRecapRecord;
}> {
  if (!input.displayName || !input.displayName.trim()) {
    throw new Error("Display name is required for public recaps.");
  }

  const tid = nextTid();
  const record = buildPublicRecapRecord({
    payload: input.payload,
    displayName: input.displayName.trim(),
    promoLinks: input.promoLinks,
    cliVersion: input.cliVersion,
    isPlausible: input.isPlausible,
  });

  const rankEntries = computeRankEntries(record, tid);
  const writes: WriteOp[] = [
    createOp(COLLECTIONS.recap, tid, record),
    ...rankEntries.map((entry) =>
      createOp(entry.collection, entry.rkey, buildGalleryCardRecord(entry.collection, tid, record)),
    ),
  ];

  await withAuthenticatedAgent(async (agent, repo) => {
    await agent.com.atproto.repo.applyWrites({
      repo,
      validate: false,
      writes,
    });
  });

  return {
    slug: tid,
    manageToken: deriveManageToken(tid),
    record,
  };
}

export async function createUnlistedRecap(input: CreateRecapInput): Promise<{
  slug: string;
  rkey: string;
  manageToken: string;
  envelope: UnlistedRecapEnvelope;
}> {
  const now = new Date().toISOString();
  const rkey = generateUnlistedRkey();
  const { keyBytes, keyB64 } = generateUnlistedKey();

  const envelope: UnlistedRecapEnvelope = {
    schemaVersion: 1,
    year: Math.floor(input.payload.year),
    createdAt: now,
    updatedAt: now,
    isPlausible: Boolean(input.isPlausible),
    displayName: input.displayName?.trim() || null,
    githubVerified: false,
    githubUsername: null,
    githubAvatarUrl: null,
    promoLinks: input.promoLinks ?? [],
    cliVersion: input.cliVersion || "1.0.0",
    payload: input.payload,
  };

  const encrypted = encryptUnlistedEnvelope(rkey, keyBytes, envelope);

  await withAuthenticatedAgent(async (agent, repo) => {
    await agent.com.atproto.repo.putRecord({
      repo,
      collection: COLLECTIONS.unlisted,
      rkey,
      validate: false,
      record: encrypted as unknown as Record<string, unknown>,
    });
  });

  return {
    slug: buildUnlistedSlug(rkey, keyB64),
    rkey,
    manageToken: deriveManageToken(rkey),
    envelope,
  };
}

export async function updatePublicRecapMetadata(
  tid: string,
  patch: RecapMetadataPatch,
): Promise<AtpPublicRecapRecord | null> {
  return withAuthenticatedAgent(async (agent, repo) => {
    const existing = await getRecordViaAgent<AtpPublicRecapRecord>(
      agent,
      repo,
      COLLECTIONS.recap,
      tid,
    );
    if (!existing) return null;

    const nextDisplayName =
      patch.displayName !== undefined
        ? patch.displayName?.trim() || existing.displayName
        : existing.displayName;
    const nextPromoLinksJson =
      patch.promoLinks !== undefined
        ? JSON.stringify(patch.promoLinks)
        : existing.promoLinksJson;
    const nextGithubVerified =
      patch.githubVerified !== undefined ? patch.githubVerified : existing.githubVerified;

    const updated: AtpPublicRecapRecord = {
      ...existing,
      displayName: nextDisplayName,
      promoLinksJson: nextPromoLinksJson,
      githubVerified: nextGithubVerified,
      updatedAt: new Date().toISOString(),
    };

    if (nextGithubVerified) {
      const ghUser =
        patch.githubUsername !== undefined ? patch.githubUsername : existing.githubUsername;
      const ghAvatar =
        patch.githubAvatarUrl !== undefined ? patch.githubAvatarUrl : existing.githubAvatarUrl;
      if (ghUser) updated.githubUsername = ghUser;
      else delete updated.githubUsername;
      if (ghAvatar) updated.githubAvatarUrl = ghAvatar;
      else delete updated.githubAvatarUrl;
    } else {
      delete updated.githubUsername;
      delete updated.githubAvatarUrl;
    }

    const rankEntries = computeRankEntries(updated, tid);
    const writes: WriteOp[] = [updateOp(COLLECTIONS.recap, tid, updated)];
    if (updated.isFeatured) {
      writes.push(
        updateOp(COLLECTIONS.featured, tid, buildGalleryCardRecord(COLLECTIONS.featured, tid, updated)),
      );
    }
    for (const entry of rankEntries) {
      writes.push(
        updateOp(entry.collection, entry.rkey, buildGalleryCardRecord(entry.collection, tid, updated)),
      );
    }

    try {
      await agent.com.atproto.repo.applyWrites({
        repo,
        validate: false,
        writes,
      });
    } catch {
      // Fallback: if an index record was missing (e.g., floor changed), upsert via putRecord
      await agent.com.atproto.repo.putRecord({
        repo,
        collection: COLLECTIONS.recap,
        rkey: tid,
        validate: false,
        record: updated as unknown as Record<string, unknown>,
      });
      if (updated.isFeatured) {
        await agent.com.atproto.repo.putRecord({
          repo,
          collection: COLLECTIONS.featured,
          rkey: tid,
          validate: false,
          record: buildGalleryCardRecord(COLLECTIONS.featured, tid, updated) as unknown as Record<
            string,
            unknown
          >,
        });
      }
      for (const entry of rankEntries) {
        await agent.com.atproto.repo.putRecord({
          repo,
          collection: entry.collection,
          rkey: entry.rkey,
          validate: false,
          record: buildGalleryCardRecord(entry.collection, tid, updated) as unknown as Record<
            string,
            unknown
          >,
        });
      }
    }

    return updated;
  });
}

export async function updateUnlistedRecapMetadata(
  rkey: string,
  keyBytes: Buffer,
  patch: RecapMetadataPatch,
): Promise<UnlistedRecapEnvelope | null> {
  return withAuthenticatedAgent(async (agent, repo) => {
    const existingRaw = await getRecordViaAgent<AtpUnlistedRecapRecord>(
      agent,
      repo,
      COLLECTIONS.unlisted,
      rkey,
    );
    if (!existingRaw) return null;

    let envelope: UnlistedRecapEnvelope;
    try {
      envelope = decryptUnlistedEnvelope(rkey, keyBytes, existingRaw);
    } catch {
      return null;
    }

    const updated: UnlistedRecapEnvelope = {
      ...envelope,
      displayName:
        patch.displayName !== undefined
          ? patch.displayName?.trim() || null
          : envelope.displayName,
      promoLinks: patch.promoLinks !== undefined ? patch.promoLinks : envelope.promoLinks,
      githubVerified:
        patch.githubVerified !== undefined ? patch.githubVerified : envelope.githubVerified,
      githubUsername:
        patch.githubUsername !== undefined ? patch.githubUsername : envelope.githubUsername,
      githubAvatarUrl:
        patch.githubAvatarUrl !== undefined ? patch.githubAvatarUrl : envelope.githubAvatarUrl,
      updatedAt: new Date().toISOString(),
    };

    const encrypted = encryptUnlistedEnvelope(rkey, keyBytes, updated);
    await agent.com.atproto.repo.putRecord({
      repo,
      collection: COLLECTIONS.unlisted,
      rkey,
      validate: false,
      record: encrypted as unknown as Record<string, unknown>,
    });

    return updated;
  });
}

export async function promoteUnlistedToPublic(
  rkey: string,
  keyBytes: Buffer,
  patch: RecapMetadataPatch,
): Promise<{
  slug: string;
  manageToken: string;
  record: AtpPublicRecapRecord;
} | null> {
  return withAuthenticatedAgent(async (agent, repo) => {
    const existingRaw = await getRecordViaAgent<AtpUnlistedRecapRecord>(
      agent,
      repo,
      COLLECTIONS.unlisted,
      rkey,
    );
    if (!existingRaw) return null;

    let envelope: UnlistedRecapEnvelope;
    try {
      envelope = decryptUnlistedEnvelope(rkey, keyBytes, existingRaw);
    } catch {
      return null;
    }

    const nextDisplayName =
      patch.displayName !== undefined
        ? patch.displayName?.trim() || null
        : envelope.displayName;
    if (!nextDisplayName) {
      throw new Error("Display name is required when visibility is public.");
    }

    const nextPromoLinks = patch.promoLinks ?? envelope.promoLinks ?? [];
    const now = new Date().toISOString();
    const newTid = nextTid();

    const record = buildPublicRecapRecord({
      payload: envelope.payload,
      displayName: nextDisplayName,
      promoLinks: nextPromoLinks,
      cliVersion: envelope.cliVersion,
      isPlausible: envelope.isPlausible,
      isFeatured: false,
      githubVerified: patch.githubVerified ?? envelope.githubVerified,
      githubUsername: patch.githubUsername ?? envelope.githubUsername,
      githubAvatarUrl: patch.githubAvatarUrl ?? envelope.githubAvatarUrl,
      createdAt: envelope.createdAt,
      updatedAt: now,
    });

    // Overwrite unlisted record with an encrypted redirect pointer so old shared URLs redirect cleanly
    const redirectEnvelope: UnlistedRecapEnvelope = {
      ...envelope,
      displayName: nextDisplayName,
      promoLinks: nextPromoLinks,
      updatedAt: now,
      movedToPublicSlug: newTid,
    };
    const encryptedRedirect = encryptUnlistedEnvelope(rkey, keyBytes, redirectEnvelope);

    const rankEntries = computeRankEntries(record, newTid);
    const writes: WriteOp[] = [
      createOp(COLLECTIONS.recap, newTid, record),
      ...rankEntries.map((entry) =>
        createOp(entry.collection, entry.rkey, buildGalleryCardRecord(entry.collection, newTid, record)),
      ),
      updateOp(COLLECTIONS.unlisted, rkey, encryptedRedirect),
    ];

    await agent.com.atproto.repo.applyWrites({
      repo,
      validate: false,
      writes,
    });

    return {
      slug: newTid,
      manageToken: deriveManageToken(newTid),
      record,
    };
  });
}

export async function demotePublicToUnlisted(
  tid: string,
  patch: RecapMetadataPatch,
): Promise<{
  slug: string;
  manageToken: string;
  envelope: UnlistedRecapEnvelope;
} | null> {
  return withAuthenticatedAgent(async (agent, repo) => {
    const existing = await getRecordViaAgent<AtpPublicRecapRecord>(
      agent,
      repo,
      COLLECTIONS.recap,
      tid,
    );
    if (!existing) return null;

    const payload = JSON.parse(existing.payloadJson) as RecapPayloadV1;
    let existingPromoLinks: PromoLink[] = [];
    try {
      existingPromoLinks = JSON.parse(existing.promoLinksJson) as PromoLink[];
    } catch {
      existingPromoLinks = [];
    }

    const newRkey = generateUnlistedRkey();
    const { keyBytes, keyB64 } = generateUnlistedKey();
    const now = new Date().toISOString();

    const envelope: UnlistedRecapEnvelope = {
      schemaVersion: 1,
      year: existing.year,
      createdAt: existing.createdAt,
      updatedAt: now,
      isPlausible: existing.isPlausible,
      displayName:
        patch.displayName !== undefined
          ? patch.displayName?.trim() || null
          : existing.displayName || null,
      githubVerified: patch.githubVerified ?? existing.githubVerified,
      githubUsername: patch.githubUsername ?? existing.githubUsername ?? null,
      githubAvatarUrl: patch.githubAvatarUrl ?? existing.githubAvatarUrl ?? null,
      promoLinks: patch.promoLinks ?? existingPromoLinks,
      cliVersion: existing.cliVersion,
      payload,
    };

    const encrypted = encryptUnlistedEnvelope(newRkey, keyBytes, envelope);
    const rankEntries = computeRankEntries(existing, tid);

    const writes: WriteOp[] = [
      createOp(COLLECTIONS.unlisted, newRkey, encrypted),
      deleteOp(COLLECTIONS.recap, tid),
      ...(existing.isFeatured ? [deleteOp(COLLECTIONS.featured, tid)] : []),
      ...rankEntries.map((entry) => deleteOp(entry.collection, entry.rkey)),
    ];

    try {
      await agent.com.atproto.repo.applyWrites({
        repo,
        validate: false,
        writes,
      });
    } catch {
      // Fallback: ensure encrypted unlisted record is created and all public/index records are removed
      await agent.com.atproto.repo.putRecord({
        repo,
        collection: COLLECTIONS.unlisted,
        rkey: newRkey,
        validate: false,
        record: encrypted as unknown as Record<string, unknown>,
      });
      await safeDeleteRecord(agent, repo, COLLECTIONS.recap, tid);
      await safeDeleteRecord(agent, repo, COLLECTIONS.featured, tid);
      for (const entry of computeRankEntries(existing, tid, { ignorePlausible: true, ignoreFloors: true })) {
        await safeDeleteRecord(agent, repo, entry.collection, entry.rkey);
      }
    }

    return {
      slug: buildUnlistedSlug(newRkey, keyB64),
      manageToken: deriveManageToken(newRkey),
      envelope,
    };
  });
}

export async function deletePublicRecap(tid: string): Promise<boolean> {
  return withAuthenticatedAgent(async (agent, repo) => {
    const existing = await getRecordViaAgent<AtpPublicRecapRecord>(
      agent,
      repo,
      COLLECTIONS.recap,
      tid,
    );
    if (!existing) {
      // Also clean up if it was quarantined in hidden
      const hidden = await getRecordViaAgent<AtpHiddenRecapRecord>(
        agent,
        repo,
        COLLECTIONS.hidden,
        tid,
      );
      if (!hidden) return false;
      await safeDeleteRecord(agent, repo, COLLECTIONS.hidden, tid);
      return true;
    }

    const rankEntries = computeRankEntries(existing, tid);
    const writes: WriteOp[] = [
      deleteOp(COLLECTIONS.recap, tid),
      ...(existing.isFeatured ? [deleteOp(COLLECTIONS.featured, tid)] : []),
      ...rankEntries.map((entry) => deleteOp(entry.collection, entry.rkey)),
    ];

    try {
      await agent.com.atproto.repo.applyWrites({
        repo,
        validate: false,
        writes,
      });
    } catch {
      await safeDeleteRecord(agent, repo, COLLECTIONS.recap, tid);
      await safeDeleteRecord(agent, repo, COLLECTIONS.featured, tid);
      for (const entry of computeRankEntries(existing, tid, { ignorePlausible: true, ignoreFloors: true })) {
        await safeDeleteRecord(agent, repo, entry.collection, entry.rkey);
      }
    }

    return true;
  });
}

export async function deleteUnlistedRecap(rkey: string): Promise<boolean> {
  return withAuthenticatedAgent(async (agent, repo) => {
    const existing = await getRecordViaAgent<AtpUnlistedRecapRecord>(
      agent,
      repo,
      COLLECTIONS.unlisted,
      rkey,
    );
    if (!existing) return false;
    await safeDeleteRecord(agent, repo, COLLECTIONS.unlisted, rkey);
    return true;
  });
}

export interface ModeratePublicRecapInput {
  moderationStatus?: "approved" | "pending" | "hidden" | "flagged";
  isFeatured?: boolean;
  isPlausible?: boolean;
}

export interface ModeratePublicRecapResult {
  slug: string;
  moderationStatus: "approved" | "pending" | "hidden" | "flagged";
  isFeatured: boolean;
  isPlausible: boolean;
}

export async function moderatePublicRecap(
  tid: string,
  input: ModeratePublicRecapInput,
): Promise<ModeratePublicRecapResult | null> {
  return withAuthenticatedAgent(async (agent, repo) => {
    const existingPublic = await getRecordViaAgent<AtpPublicRecapRecord>(
      agent,
      repo,
      COLLECTIONS.recap,
      tid,
    );

    const shouldQuarantine =
      input.moderationStatus === "hidden" ||
      input.moderationStatus === "flagged" ||
      input.moderationStatus === "pending";

    // Case 1: Hide / quarantine a public recap -> encrypt into dev.agentrecap.hidden and purge public + indexes
    if (shouldQuarantine) {
      if (!existingPublic) {
        const alreadyHidden = await getRecordViaAgent<AtpHiddenRecapRecord>(
          agent,
          repo,
          COLLECTIONS.hidden,
          tid,
        );
        if (!alreadyHidden) return null;
        return {
          slug: tid,
          moderationStatus: input.moderationStatus!,
          isFeatured: false,
          isPlausible: false,
        };
      }

      const archivedRecord: AtpPublicRecapRecord = {
        ...existingPublic,
        isFeatured: input.isFeatured ?? existingPublic.isFeatured,
        isPlausible: input.isPlausible ?? existingPublic.isPlausible,
        updatedAt: new Date().toISOString(),
      };
      const encryptedHidden = encryptHiddenRecap(tid, archivedRecord);
      const rankEntries = computeRankEntries(existingPublic, tid);

      const writes: WriteOp[] = [
        createOp(COLLECTIONS.hidden, tid, encryptedHidden),
        deleteOp(COLLECTIONS.recap, tid),
        ...(existingPublic.isFeatured ? [deleteOp(COLLECTIONS.featured, tid)] : []),
        ...rankEntries.map((entry) => deleteOp(entry.collection, entry.rkey)),
      ];

      try {
        await agent.com.atproto.repo.applyWrites({
          repo,
          validate: false,
          writes,
        });
      } catch {
        await agent.com.atproto.repo.putRecord({
          repo,
          collection: COLLECTIONS.hidden,
          rkey: tid,
          validate: false,
          record: encryptedHidden as unknown as Record<string, unknown>,
        });
        await safeDeleteRecord(agent, repo, COLLECTIONS.recap, tid);
        await safeDeleteRecord(agent, repo, COLLECTIONS.featured, tid);
        for (const entry of computeRankEntries(existingPublic, tid, { ignorePlausible: true, ignoreFloors: true })) {
          await safeDeleteRecord(agent, repo, entry.collection, entry.rkey);
        }
      }

      return {
        slug: tid,
        moderationStatus: input.moderationStatus!,
        isFeatured: archivedRecord.isFeatured,
        isPlausible: archivedRecord.isPlausible,
      };
    }

    // Case 2: Restore from dev.agentrecap.hidden when approving a hidden recap
    if (!existingPublic) {
      if (input.moderationStatus !== "approved") {
        return null;
      }

      const hiddenRec = await getRecordViaAgent<AtpHiddenRecapRecord>(
        agent,
        repo,
        COLLECTIONS.hidden,
        tid,
      );
      if (!hiddenRec) return null;

      const restoredBase = decryptHiddenRecap(tid, hiddenRec);
      const restored: AtpPublicRecapRecord = {
        ...restoredBase,
        isFeatured: input.isFeatured ?? restoredBase.isFeatured,
        isPlausible: input.isPlausible ?? restoredBase.isPlausible,
        updatedAt: new Date().toISOString(),
      };

      const rankEntries = computeRankEntries(restored, tid);
      const writes: WriteOp[] = [
        createOp(COLLECTIONS.recap, tid, restored),
        ...(restored.isFeatured
          ? [createOp(COLLECTIONS.featured, tid, buildGalleryCardRecord(COLLECTIONS.featured, tid, restored))]
          : []),
        ...rankEntries.map((entry) =>
          createOp(entry.collection, entry.rkey, buildGalleryCardRecord(entry.collection, tid, restored)),
        ),
        deleteOp(COLLECTIONS.hidden, tid),
      ];

      await agent.com.atproto.repo.applyWrites({
        repo,
        validate: false,
        writes,
      });

      return {
        slug: tid,
        moderationStatus: "approved",
        isFeatured: restored.isFeatured,
        isPlausible: restored.isPlausible,
      };
    }

    // Case 3: In-place moderation update on an active public recap (isFeatured / isPlausible)
    const nextFeatured = input.isFeatured ?? existingPublic.isFeatured;
    const nextPlausible = input.isPlausible ?? existingPublic.isPlausible;
    const updated: AtpPublicRecapRecord = {
      ...existingPublic,
      isFeatured: nextFeatured,
      isPlausible: nextPlausible,
      updatedAt: new Date().toISOString(),
    };

    const writes: WriteOp[] = [updateOp(COLLECTIONS.recap, tid, updated)];

    // Featured index diff
    if (!existingPublic.isFeatured && nextFeatured) {
      writes.push(
        createOp(COLLECTIONS.featured, tid, buildGalleryCardRecord(COLLECTIONS.featured, tid, updated)),
      );
    } else if (existingPublic.isFeatured && !nextFeatured) {
      writes.push(deleteOp(COLLECTIONS.featured, tid));
    } else if (nextFeatured) {
      writes.push(
        updateOp(COLLECTIONS.featured, tid, buildGalleryCardRecord(COLLECTIONS.featured, tid, updated)),
      );
    }

    // Rank indexes diff
    const prevRankEntries = computeRankEntries(existingPublic, tid);
    const nextRankEntries = computeRankEntries(updated, tid);
    if (!existingPublic.isPlausible && nextPlausible) {
      for (const entry of nextRankEntries) {
        writes.push(
          createOp(entry.collection, entry.rkey, buildGalleryCardRecord(entry.collection, tid, updated)),
        );
      }
    } else if (existingPublic.isPlausible && !nextPlausible) {
      for (const entry of prevRankEntries) {
        writes.push(deleteOp(entry.collection, entry.rkey));
      }
    } else if (nextPlausible && existingPublic.isFeatured !== nextFeatured) {
      for (const entry of nextRankEntries) {
        writes.push(
          updateOp(entry.collection, entry.rkey, buildGalleryCardRecord(entry.collection, tid, updated)),
        );
      }
    }

    try {
      await agent.com.atproto.repo.applyWrites({
        repo,
        validate: false,
        writes,
      });
    } catch {
      // Safe fallback using idempotent putRecord / deleteRecord
      await agent.com.atproto.repo.putRecord({
        repo,
        collection: COLLECTIONS.recap,
        rkey: tid,
        validate: false,
        record: updated as unknown as Record<string, unknown>,
      });
      if (nextFeatured) {
        await agent.com.atproto.repo.putRecord({
          repo,
          collection: COLLECTIONS.featured,
          rkey: tid,
          validate: false,
          record: buildGalleryCardRecord(COLLECTIONS.featured, tid, updated) as unknown as Record<
            string,
            unknown
          >,
        });
      } else {
        await safeDeleteRecord(agent, repo, COLLECTIONS.featured, tid);
      }
      if (nextPlausible) {
        for (const entry of nextRankEntries) {
          await agent.com.atproto.repo.putRecord({
            repo,
            collection: entry.collection,
            rkey: entry.rkey,
            validate: false,
            record: buildGalleryCardRecord(entry.collection, tid, updated) as unknown as Record<
              string,
              unknown
            >,
          });
        }
      } else {
        for (const entry of computeRankEntries(existingPublic, tid, { ignorePlausible: true, ignoreFloors: true })) {
          await safeDeleteRecord(agent, repo, entry.collection, entry.rkey);
        }
      }
    }

    return {
      slug: tid,
      moderationStatus: "approved",
      isFeatured: nextFeatured,
      isPlausible: nextPlausible,
    };
  });
}
