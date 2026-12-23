const DEFAULT_TIMEOUT_MS = 4000;
const DEFAULT_COOLDOWN_MS = 60_000;
const SLINGSHOT_BASE = "https://slingshot.microcosm.blue";

export class AtprotoUpstreamUnavailableError extends Error {
  readonly status = 503;
  constructor(message = "All ATProto read endpoints are temporarily unavailable") {
    super(message);
    this.name = "AtprotoUpstreamUnavailableError";
  }
}

interface ReadEndpoint {
  baseUrl: string;
  isCustomProxy: boolean;
}

// Per-upstream circuit breaker cooldown timestamps (epoch ms)
const cooldownUntilMs = new Map<string, number>();

// Cached DID resolved from handle when ATPROTO_REPO_DID env var is omitted
let cachedResolvedDid: string | null = null;
let warnedMissingDid = false;

export function resetReadEndpointCooldowns(): void {
  cooldownUntilMs.clear();
  cachedResolvedDid = null;
}

export function getReadEndpointCooldown(baseUrl: string): number {
  return cooldownUntilMs.get(baseUrl.replace(/\/$/, "")) ?? 0;
}

function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@/, "");
}

function getPrimaryHost(): string {
  return (
    process.env.ATPROTO_PDS_HOST ||
    process.env.ATPROTO_SERVICE ||
    "https://bsky.social"
  ).replace(/\/$/, "");
}

function getCustomProxyUrls(): string[] {
  const raw = process.env.ATPROTO_READ_PROXIES;
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim().replace(/\/$/, ""))
    .filter(Boolean);
}

export function getReadEndpoints(method: "getRecord" | "listRecords"): ReadEndpoint[] {
  const seen = new Set<string>();
  const endpoints: ReadEndpoint[] = [];

  const add = (url: string, isCustomProxy: boolean) => {
    const clean = url.replace(/\/$/, "");
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    endpoints.push({ baseUrl: clean, isCustomProxy });
  };

  add(getPrimaryHost(), false);

  if (method === "getRecord" && process.env.ATPROTO_USE_SLINGSHOT !== "0") {
    add(SLINGSHOT_BASE, false);
  }

  for (const proxyUrl of getCustomProxyUrls()) {
    add(proxyUrl, true);
  }

  return endpoints;
}

function parseRetryAfterMs(headerVal: string | null): number {
  if (!headerVal) return DEFAULT_COOLDOWN_MS;
  const seconds = Number(headerVal);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(300_000, Math.max(5_000, Math.round(seconds * 1000)));
  }
  const dateMs = Date.parse(headerVal);
  if (Number.isFinite(dateMs)) {
    const delta = dateMs - Date.now();
    if (delta > 0) return Math.min(300_000, Math.max(5_000, delta));
  }
  return DEFAULT_COOLDOWN_MS;
}

export async function getRepoDid(): Promise<string> {
  const envDid = process.env.ATPROTO_REPO_DID?.trim();
  if (envDid) return envDid;

  if (cachedResolvedDid) return cachedResolvedDid;

  const rawHandle =
    process.env.ATPROTO_IDENTIFIER || process.env.NEXT_PUBLIC_BSKY_HANDLE;
  if (!rawHandle) {
    throw new Error("Missing ATPROTO_REPO_DID or ATPROTO_IDENTIFIER environment variable.");
  }

  const handle = normalizeHandle(rawHandle);
  if (!warnedMissingDid) {
    warnedMissingDid = true;
    console.warn(
      `[atproto-read] ATPROTO_REPO_DID is not set; resolving handle "${handle}" once. Set ATPROTO_REPO_DID in env for faster cold starts.`,
    );
  }

  const primary = getPrimaryHost();
  const url = `${primary}/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(handle)}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Failed to resolve ATProto handle "${handle}" (HTTP ${res.status})`);
  }
  const data = (await res.json()) as { did?: string };
  if (!data.did) {
    throw new Error(`resolveHandle returned no DID for "${handle}"`);
  }
  cachedResolvedDid = data.did;
  return cachedResolvedDid;
}

async function xrpcGetWithFailover(
  method: "getRecord" | "listRecords",
  nsid: string,
  params: URLSearchParams,
): Promise<{ status: number; json: Record<string, unknown> } | null> {
  const endpoints = getReadEndpoints(method);
  const now = Date.now();

  // Try endpoints not currently in cooldown first
  const healthy = endpoints.filter((ep) => (cooldownUntilMs.get(ep.baseUrl) ?? 0) <= now);
  const candidates = healthy.length > 0 ? healthy : endpoints;

  const proxySecret = process.env.ATPROTO_READ_PROXY_SECRET?.trim();
  let lastError: unknown = null;

  for (const ep of candidates) {
    const url = `${ep.baseUrl}/xrpc/${nsid}?${params.toString()}`;
    const headers: Record<string, string> = { Accept: "application/json" };
    if (ep.isCustomProxy && proxySecret) {
      headers["X-Proxy-Secret"] = proxySecret;
    }

    try {
      const res = await fetch(url, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
        cache: "no-store",
      });

      if (res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504) {
        const cooldownMs = parseRetryAfterMs(res.headers.get("retry-after"));
        cooldownUntilMs.set(ep.baseUrl, Date.now() + cooldownMs);
        lastError = new Error(`Upstream ${ep.baseUrl} returned HTTP ${res.status}`);
        continue;
      }

      if (res.status === 404) {
        return null;
      }

      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;

      // Bluesky PDS returns HTTP 400 with error="RecordNotFound" when an rkey doesn't exist
      if (
        res.status === 400 &&
        method === "getRecord" &&
        (json.error === "RecordNotFound" ||
          (typeof json.message === "string" && json.message.includes("Could not locate record")))
      ) {
        return null;
      }

      if (!res.ok) {
        if (res.status >= 500) {
          cooldownUntilMs.set(ep.baseUrl, Date.now() + DEFAULT_COOLDOWN_MS);
          lastError = new Error(`Upstream ${ep.baseUrl} returned HTTP ${res.status}`);
          continue;
        }
        throw new Error(
          typeof json.message === "string"
            ? json.message
            : `ATProto XRPC ${nsid} failed with HTTP ${res.status}`,
        );
      }

      return { status: res.status, json };
    } catch (err) {
      // Network error or AbortSignal timeout: cool down this upstream and fail over
      const isTimeoutOrNetwork =
        err instanceof Error &&
        (err.name === "TimeoutError" ||
          err.name === "AbortError" ||
          err.name === "TypeError" ||
          err.message.includes("fetch failed"));

      if (isTimeoutOrNetwork) {
        cooldownUntilMs.set(ep.baseUrl, Date.now() + DEFAULT_COOLDOWN_MS);
        lastError = err;
        continue;
      }
      throw err;
    }
  }

  throw new AtprotoUpstreamUnavailableError(
    lastError instanceof Error ? lastError.message : undefined,
  );
}

export interface FetchedAtpRecord<T> {
  uri: string;
  cid?: string;
  value: T;
}

export async function fetchRecord<T>(
  collection: string,
  rkey: string,
): Promise<FetchedAtpRecord<T> | null> {
  const repo = await getRepoDid();
  const params = new URLSearchParams({
    repo,
    collection,
    rkey,
  });

  const res = await xrpcGetWithFailover("getRecord", "com.atproto.repo.getRecord", params);
  if (!res) return null;

  const { uri, cid, value } = res.json as {
    uri?: string;
    cid?: string;
    value?: T;
  };
  if (!value) return null;
  return {
    uri: uri ?? `at://${repo}/${collection}/${rkey}`,
    cid,
    value,
  };
}

export interface ListedAtpRecord<T> {
  uri: string;
  rkey: string;
  cid?: string;
  value: T;
}

export async function listCollectionRecords<T>(
  collection: string,
  options?: {
    limit?: number;
    reverse?: boolean;
    cursor?: string;
  },
): Promise<{ records: ListedAtpRecord<T>[]; cursor?: string }> {
  const repo = await getRepoDid();
  const limit = Math.min(100, Math.max(1, options?.limit ?? 50));
  const params = new URLSearchParams({
    repo,
    collection,
    limit: String(limit),
  });
  if (options?.reverse) {
    params.set("reverse", "true");
  }
  if (options?.cursor) {
    params.set("cursor", options.cursor);
  }

  const res = await xrpcGetWithFailover("listRecords", "com.atproto.repo.listRecords", params);
  if (!res) {
    return { records: [] };
  }

  const rawRecords = Array.isArray(res.json.records)
    ? (res.json.records as Array<{ uri: string; cid?: string; value: T }>)
    : [];
  const cursor = typeof res.json.cursor === "string" && res.json.cursor ? res.json.cursor : undefined;

  const records: ListedAtpRecord<T>[] = rawRecords.map((r) => {
    const parts = String(r.uri || "").split("/");
    const rkey = parts[parts.length - 1] ?? "";
    return {
      uri: r.uri,
      rkey,
      cid: r.cid,
      value: r.value,
    };
  });

  return { records, cursor };
}
