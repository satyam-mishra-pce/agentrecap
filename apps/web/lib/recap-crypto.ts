import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import {
  COLLECTIONS,
  type AtpHiddenRecapRecord,
  type AtpPublicRecapRecord,
  type AtpUnlistedRecapRecord,
  type UnlistedRecapEnvelope,
} from "./atproto-types";

const PUBLIC_SLUG_RE = /^[234567a-z]{13}$/;
const UNLISTED_SLUG_RE = /^u_([a-z0-9]{12})_([A-Za-z0-9_-]{22})$/;
const RKEY_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

export type ParsedRecapSlug =
  | { kind: "public"; rkey: string }
  | { kind: "unlisted"; rkey: string; keyBytes: Buffer; keyB64: string };

export function parseRecapSlug(slug: string): ParsedRecapSlug | null {
  if (!slug || typeof slug !== "string") return null;

  if (PUBLIC_SLUG_RE.test(slug)) {
    return { kind: "public", rkey: slug };
  }

  const m = slug.match(UNLISTED_SLUG_RE);
  if (!m) return null;

  const rkey = m[1];
  const keyB64 = m[2];
  const keyBytes = Buffer.from(keyB64, "base64url");
  if (keyBytes.length !== 16) return null;
  // Ensure canonical base64url encoding (no trailing unused bits)
  if (keyBytes.toString("base64url") !== keyB64) return null;

  return { kind: "unlisted", rkey, keyBytes, keyB64 };
}

export function generateUnlistedRkey(): string {
  // 12 chars from 36-char [a-z0-9] using rejection sampling for zero modulo bias
  const chars: string[] = [];
  const limit = 256 - (256 % RKEY_ALPHABET.length); // 252
  while (chars.length < 12) {
    const buf = randomBytes(24);
    for (let i = 0; i < buf.length && chars.length < 12; i++) {
      if (buf[i] < limit) {
        chars.push(RKEY_ALPHABET[buf[i] % RKEY_ALPHABET.length]);
      }
    }
  }
  return chars.join("");
}

export function generateUnlistedKey(): { keyBytes: Buffer; keyB64: string } {
  const keyBytes = randomBytes(16);
  return { keyBytes, keyB64: keyBytes.toString("base64url") };
}

export function buildUnlistedSlug(rkey: string, keyB64: string): string {
  return `u_${rkey}_${keyB64}`;
}

export function encryptUnlistedEnvelope(
  rkey: string,
  keyBytes: Buffer,
  envelope: UnlistedRecapEnvelope,
): AtpUnlistedRecapRecord {
  if (keyBytes.length !== 16) {
    throw new Error("AES-128-GCM key must be exactly 16 bytes");
  }

  const compressed = deflateRawSync(Buffer.from(JSON.stringify(envelope), "utf8"));
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-128-gcm", keyBytes, iv);
  cipher.setAAD(Buffer.from(`ar:unlisted:v1:${rkey}`, "utf8"));

  const ciphertext = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    $type: COLLECTIONS.unlisted,
    v: 1,
    year: Math.floor(envelope.year),
    iv: iv.toString("base64url"),
    tag: tag.toString("base64url"),
    ciphertext: ciphertext.toString("base64url"),
    createdAt: envelope.createdAt,
  };
}

export function decryptUnlistedEnvelope(
  rkey: string,
  keyBytes: Buffer,
  record: AtpUnlistedRecapRecord,
): UnlistedRecapEnvelope {
  if (keyBytes.length !== 16) {
    throw new Error("AES-128-GCM key must be exactly 16 bytes");
  }

  const iv = Buffer.from(record.iv, "base64url");
  const tag = Buffer.from(record.tag, "base64url");
  const ciphertext = Buffer.from(record.ciphertext, "base64url");

  const decipher = createDecipheriv("aes-128-gcm", keyBytes, iv);
  decipher.setAAD(Buffer.from(`ar:unlisted:v1:${rkey}`, "utf8"));
  decipher.setAuthTag(tag);

  const compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const json = inflateRawSync(compressed).toString("utf8");
  return JSON.parse(json) as UnlistedRecapEnvelope;
}

function getModerationMasterSecret(): string {
  const secret = process.env.ADMIN_SECRET || process.env.MANAGE_TOKEN_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Missing ADMIN_SECRET environment variable for hidden recap encryption.");
    }
    return "dev-admin-moderation-secret";
  }
  return secret;
}

function deriveHiddenKey(tid: string): Buffer {
  const raw = hkdfSync(
    "sha256",
    Buffer.from(getModerationMasterSecret(), "utf8"),
    Buffer.from(`ar:hidden:v1:${tid}`, "utf8"),
    Buffer.from("agentrecap-moderation-quarantine", "utf8"),
    16,
  );
  return Buffer.from(raw);
}

export function encryptHiddenRecap(
  tid: string,
  record: AtpPublicRecapRecord,
): AtpHiddenRecapRecord {
  const keyBytes = deriveHiddenKey(tid);
  const compressed = deflateRawSync(Buffer.from(JSON.stringify(record), "utf8"));
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-128-gcm", keyBytes, iv);
  cipher.setAAD(Buffer.from(`ar:hidden:v1:${tid}`, "utf8"));

  const ciphertext = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    $type: COLLECTIONS.hidden,
    v: 1,
    year: Math.floor(record.year),
    iv: iv.toString("base64url"),
    tag: tag.toString("base64url"),
    ciphertext: ciphertext.toString("base64url"),
    hiddenAt: new Date().toISOString(),
  };
}

export function decryptHiddenRecap(
  tid: string,
  record: AtpHiddenRecapRecord,
): AtpPublicRecapRecord {
  const keyBytes = deriveHiddenKey(tid);
  const iv = Buffer.from(record.iv, "base64url");
  const tag = Buffer.from(record.tag, "base64url");
  const ciphertext = Buffer.from(record.ciphertext, "base64url");

  const decipher = createDecipheriv("aes-128-gcm", keyBytes, iv);
  decipher.setAAD(Buffer.from(`ar:hidden:v1:${tid}`, "utf8"));
  decipher.setAuthTag(tag);

  const compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const json = inflateRawSync(compressed).toString("utf8");
  return JSON.parse(json) as AtpPublicRecapRecord;
}

function getManageTokenSecret(): string {
  const secret = process.env.MANAGE_TOKEN_SECRET || process.env.ADMIN_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Missing MANAGE_TOKEN_SECRET environment variable.");
    }
    return "dev-manage-token-secret";
  }
  return secret;
}

/**
 * Deterministically derives a 64-char hex owner management token for an rkey.
 * Zero token hashes ever need to be stored in public ATProto records.
 */
export function deriveManageToken(rkey: string): string {
  return createHmac("sha256", getManageTokenSecret())
    .update(`manage:v1:${rkey}`)
    .digest("hex");
}

export function verifyManageToken(rkey: string, candidateToken: string): boolean {
  if (!candidateToken || !/^[a-fA-F0-9]{64}$/.test(candidateToken)) {
    return false;
  }
  const expected = deriveManageToken(rkey);
  try {
    return timingSafeEqual(
      Buffer.from(candidateToken.toLowerCase(), "hex"),
      Buffer.from(expected, "hex"),
    );
  } catch {
    return false;
  }
}
