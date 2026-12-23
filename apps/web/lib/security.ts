import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { getSupabaseAdmin } from "./supabase";

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

export function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
  } catch {
    return false;
  }
}

export function getClientIpHash(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  const realIp = req.headers.get("x-real-ip");
  const rawIp = forwarded?.split(",")[0]?.trim() || realIp?.trim() || "127.0.0.1";
  const day = new Date().toISOString().slice(0, 10);
  const salt = process.env.IP_HASH_SALT || "agentrecap-default-salt";
  return sha256Hex(`${rawIp}:${day}:${salt}`).slice(0, 32);
}

export function extractBearerToken(req: NextRequest): string | null {
  const auth = req.headers.get("authorization");
  if (!auth) return null;
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

function readEnvInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export function getRateLimitConfig() {
  return {
    readsPerMin: readEnvInt("RATE_LIMIT_READS_PER_MIN", 10),
    createsPerHr: readEnvInt("RATE_LIMIT_CREATES_PER_HR", 20),
    publicPerDay: readEnvInt("RATE_LIMIT_PUBLIC_PER_DAY", 10),
  };
}

export async function enforceRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; count: number }> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc("agentrecap_check_rate_limit", {
    p_key: key,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });

  if (error || !Array.isArray(data) || !data[0]) {
    // Fail open on transient DB errors rather than taking down launch traffic
    return { allowed: true, count: 0 };
  }
  return {
    allowed: Boolean(data[0].allowed),
    count: Number(data[0].current_count ?? 0),
  };
}

export async function enforceReadRateLimit(
  req: NextRequest,
): Promise<{ allowed: boolean; count: number; limit: number }> {
  const { readsPerMin } = getRateLimitConfig();
  const ipHash = getClientIpHash(req);
  const minuteBucket = new Date().toISOString().slice(0, 16); // YYYY-MM-DDTHH:MM
  const res = await enforceRateLimit(`read:${ipHash}:${minuteBucket}`, readsPerMin, 60);
  return { ...res, limit: readsPerMin };
}

export interface SignedOAuthState {
  slug: string;
  manageTokenHash: string;
  exp: number;
}

function getOAuthSecret(): string {
  return process.env.OAUTH_STATE_SECRET || process.env.ADMIN_SECRET || "dev-oauth-secret";
}

export function signOAuthState(payload: SignedOAuthState): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", getOAuthSecret()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyOAuthState(token: string): SignedOAuthState | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = createHmac("sha256", getOAuthSecret()).update(body).digest("base64url");
  if (sig.length !== expected.length) return null;
  if (!timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SignedOAuthState;
    if (!parsed.slug || !parsed.manageTokenHash || typeof parsed.exp !== "number") return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getAppOrigin(req?: NextRequest): string {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  }
  if (req) {
    const proto = req.headers.get("x-forwarded-proto") || "http";
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "localhost:3000";
    return `${proto}://${host}`;
  }
  return "http://localhost:3000";
}
