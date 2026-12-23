/**
 * Optional Cloudflare Worker read-failover proxy for AgentRecap ATProto reads.
 *
 * Locked strictly to:
 *  - GET /xrpc/com.atproto.repo.getRecord
 *  - GET /xrpc/com.atproto.repo.listRecords
 *  - repo === env.ALLOWED_DID (prevents arbitrary Bluesky scraping)
 *  - Optional X-Proxy-Secret header matching env.PROXY_SECRET
 *
 * Deploy via Wrangler and add the worker URL to ATPROTO_READ_PROXIES (comma-separated).
 */

export interface Env {
  ALLOWED_DID: string;
  UPSTREAM_PDS?: string; // defaults to https://bsky.social
  PROXY_SECRET?: string;
}

const ALLOWED_PATHS = new Set([
  "/xrpc/com.atproto.repo.getRecord",
  "/xrpc/com.atproto.repo.listRecords",
]);

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== "GET") {
      return new Response("Method Not Allowed", { status: 405 });
    }

    if (env.PROXY_SECRET && request.headers.get("X-Proxy-Secret") !== env.PROXY_SECRET) {
      return new Response("Unauthorized", { status: 401 });
    }

    const url = new URL(request.url);
    if (!ALLOWED_PATHS.has(url.pathname)) {
      return new Response("Forbidden", { status: 403 });
    }

    if (!env.ALLOWED_DID || url.searchParams.get("repo") !== env.ALLOWED_DID) {
      return new Response("Forbidden repo", { status: 403 });
    }

    const upstreamBase = (env.UPSTREAM_PDS || "https://bsky.social").replace(/\/$/, "");
    const targetUrl = `${upstreamBase}${url.pathname}${url.search}`;

    const upstreamRes = await fetch(targetUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
    });

    const headers = new Headers(upstreamRes.headers);
    headers.set("Cache-Control", "public, max-age=30, s-maxage=30");
    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      headers,
    });
  },
};

export default worker;
