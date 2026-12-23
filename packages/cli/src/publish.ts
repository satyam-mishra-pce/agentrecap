import { spawn } from "node:child_process";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { PromoLink, RecapPayloadV1 } from "@agentrecap/shared";

export interface LastPublishRecord {
  apiBaseUrl: string;
  slug: string;
  url: string;
  manageToken: string;
  visibility: "unlisted" | "public";
  createdAt: string;
}

const STATE_DIR = path.join(os.homedir(), ".agentrecap");
const STATE_FILE = path.join(STATE_DIR, "last-publish.json");

export async function saveLastPublish(record: LastPublishRecord): Promise<void> {
  await fsp.mkdir(STATE_DIR, { recursive: true, mode: 0o700 });
  await fsp.writeFile(STATE_FILE, JSON.stringify(record, null, 2), { mode: 0o600 });
}

export async function loadLastPublish(): Promise<LastPublishRecord | null> {
  try {
    const raw = await fsp.readFile(STATE_FILE, "utf8");
    return JSON.parse(raw) as LastPublishRecord;
  } catch {
    return null;
  }
}

export async function clearLastPublish(): Promise<void> {
  try {
    await fsp.unlink(STATE_FILE);
  } catch {
    // ignore
  }
}

export async function publishRecap(options: {
  apiBaseUrl: string;
  payload: RecapPayloadV1;
  visibility: "unlisted" | "public";
  displayName?: string | null;
  promoLinks?: PromoLink[];
  cliVersion: string;
}): Promise<{ slug: string; url: string; manageToken: string }> {
  const endpoint = `${options.apiBaseUrl.replace(/\/$/, "")}/api/recaps`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      payload: options.payload,
      visibility: options.visibility,
      displayName: options.displayName ?? null,
      promoLinks: options.promoLinks ?? [],
      cliVersion: options.cliVersion,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(
      typeof data.error === "string"
        ? data.error
        : `Upload failed with HTTP ${res.status}`,
    );
  }

  const slug = String(data.slug);
  const url = String(data.url);
  const manageToken = String(data.manageToken);

  await saveLastPublish({
    apiBaseUrl: options.apiBaseUrl,
    slug,
    url,
    manageToken,
    visibility: options.visibility,
    createdAt: new Date().toISOString(),
  });

  return { slug, url, manageToken };
}

export async function patchPublishedRecap(options: {
  apiBaseUrl?: string;
  visibility?: "unlisted" | "public";
  displayName?: string;
  promoLinks?: PromoLink[];
}): Promise<LastPublishRecord> {
  const last = await loadLastPublish();
  if (!last) {
    throw new Error("No previous publish found in ~/.agentrecap/last-publish.json");
  }
  const base = (options.apiBaseUrl ?? last.apiBaseUrl).replace(/\/$/, "");
  const res = await fetch(`${base}/api/recaps/${encodeURIComponent(last.slug)}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${last.manageToken}`,
    },
    body: JSON.stringify({
      ...(options.visibility ? { visibility: options.visibility } : {}),
      ...(options.displayName !== undefined ? { displayName: options.displayName } : {}),
      ...(options.promoLinks !== undefined ? { promoLinks: options.promoLinks } : {}),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(typeof data.error === "string" ? data.error : `Update failed (HTTP ${res.status})`);
  }

  const nextSlug = typeof data.slug === "string" && data.slug ? data.slug : last.slug;
  const nextManageToken =
    typeof data.manageToken === "string" && data.manageToken ? data.manageToken : last.manageToken;
  const nextVisibility =
    data.visibility === "public" || data.visibility === "unlisted"
      ? data.visibility
      : (options.visibility ?? last.visibility);
  const nextUrl =
    nextSlug !== last.slug ? `${base}/r/${nextSlug}` : last.url;

  const updated: LastPublishRecord = {
    ...last,
    slug: nextSlug,
    url: nextUrl,
    manageToken: nextManageToken,
    visibility: nextVisibility,
  };
  await saveLastPublish(updated);
  return updated;
}

export async function deletePublishedRecap(apiBaseUrl?: string): Promise<string> {
  const last = await loadLastPublish();
  if (!last) {
    throw new Error("No previous publish found in ~/.agentrecap/last-publish.json");
  }
  const base = (apiBaseUrl ?? last.apiBaseUrl).replace(/\/$/, "");
  const res = await fetch(`${base}/api/recaps/${encodeURIComponent(last.slug)}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${last.manageToken}`,
    },
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    throw new Error(typeof data.error === "string" ? data.error : `Delete failed (HTTP ${res.status})`);
  }
  await clearLastPublish();
  return last.slug;
}

export function openInBrowser(url: string): void {
  const platform = process.platform;
  const cmd = platform === "darwin" ? "open" : platform === "win32" ? "cmd" : "xdg-open";
  const args = platform === "win32" ? ["/c", "start", "", url] : [url];
  // Fully detached: some openers stay alive as long as the browser does, and the CLI should not.
  const child = spawn(cmd, args, { detached: true, stdio: "ignore" });
  child.on("error", () => {});
  child.unref();
}
