import { execFile } from "node:child_process";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { deflateRawSync } from "node:zlib";
import type { Handoff } from "@agentrecap/shared";

/** The whole recap fits in the URL fragment, so the page can show it before anything is uploaded. */
export function buildCreateUrl(apiBaseUrl: string, handoff: Handoff): string {
  const packed = deflateRawSync(Buffer.from(JSON.stringify(handoff), "utf8"), { level: 9 }).toString("base64url");
  return `${apiBaseUrl.replace(/\/$/, "")}/create#${packed}`;
}

/** First name from git, so the only field on the page is already filled in. */
export function guessName(): Promise<string | null> {
  return new Promise((resolve) => {
    execFile("git", ["config", "--get", "user.name"], { timeout: 900 }, (err, stdout) => {
      const name = err ? "" : stdout.trim().replace(/\s+/g, " ");
      resolve(name ? name.slice(0, 40) : null);
    });
  });
}

/**
 * The link is a couple of kilobytes, too long to print and expect anyone to paste. This
 * leaves a tiny local page that forwards to it, for when the browser did not open.
 */
export async function writeOpener(url: string): Promise<string> {
  const dir = path.join(os.homedir(), ".agentrecap");
  const file = path.join(dir, "open.html");
  await fsp.mkdir(dir, { recursive: true, mode: 0o700 });
  await fsp.writeFile(
    file,
    `<!doctype html><meta charset="utf-8"><title>AgentRecap</title><script>location.replace(${JSON.stringify(url)})</script>`,
    { mode: 0o600 },
  );
  return file;
}
