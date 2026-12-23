import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { getLocalDateParts, pathExists } from "./utils.js";

const execFileAsync = promisify(execFile);

export interface GitScanStats {
  reposScanned: number;
  commits: number;
  lateNightCommits: number;
  fixOrRevertCommits: number;
  coAuthoredAiCommits: number;
}

const FIX_REVERT_REGEX = /\b(fix|fixed|fixes|wip|revert|reverted|oops|hotfix|typo)\b/i;
const CO_AUTHOR_AI_REGEX =
  /co-authored-by:.*(claude|anthropic|codex|openai|copilot|cursor|aider|gemini|antigravity|windsurf|devin)/i;

export async function scanGitImpact(options: {
  cwds: string[];
  year: number;
  tzOffsetMin: number;
  maxRepos?: number;
  totalBudgetMs?: number;
}): Promise<GitScanStats | undefined> {
  const { cwds, year, tzOffsetMin, maxRepos = 40, totalBudgetMs = 8000 } = options;
  if (cwds.length === 0) return undefined;

  const deadline = Date.now() + totalBudgetMs;

  // Read local git email solely for local --author filtering (NEVER uploaded)
  let authorEmail: string | undefined;
  try {
    const { stdout } = await execFileAsync("git", ["config", "--global", "user.email"], {
      timeout: 1500,
    });
    const trimmed = stdout.trim();
    if (trimmed) authorEmail = trimmed;
  } catch {
    // proceed without email filter if git config unset
  }

  // Deduplicate to unique git top-level roots
  const repoRoots = new Set<string>();
  for (const dir of cwds) {
    if (Date.now() > deadline || repoRoots.size >= maxRepos) break;
    if (!(await pathExists(dir))) continue;
    try {
      const { stdout } = await execFileAsync(
        "git",
        ["-C", dir, "rev-parse", "--show-toplevel"],
        { timeout: 1000 },
      );
      const root = stdout.trim();
      if (root) repoRoots.add(root);
    } catch {
      // not a git repo
    }
  }

  if (repoRoots.size === 0) return undefined;

  let reposScanned = 0;
  let commits = 0;
  let lateNightCommits = 0;
  let fixOrRevertCommits = 0;
  let coAuthoredAiCommits = 0;

  const since = `${year}-01-01T00:00:00`;
  const until = `${year}-12-31T23:59:59`;

  for (const root of repoRoots) {
    if (Date.now() > deadline) break;
    const args = [
      "-C",
      root,
      "log",
      `--since=${since}`,
      `--until=${until}`,
      "--format=%at%x1f%s%x1f%b%x1e",
    ];
    if (authorEmail) args.push(`--author=${authorEmail}`);

    try {
      const { stdout } = await execFileAsync("git", args, {
        timeout: 1500,
        maxBuffer: 8 * 1024 * 1024,
      });
      reposScanned++;
      const records = stdout.split("\x1e");
      for (const rec of records) {
        const trimmed = rec.trim();
        if (!trimmed) continue;
        const [tsStr, subject = "", body = ""] = trimmed.split("\x1f");
        const tsSec = Number(tsStr);
        if (!Number.isFinite(tsSec) || tsSec <= 0) continue;
        commits++;
        const { hour } = getLocalDateParts(tsSec * 1000, tzOffsetMin);
        if (hour >= 0 && hour <= 4) lateNightCommits++;
        if (FIX_REVERT_REGEX.test(subject)) fixOrRevertCommits++;
        if (CO_AUTHOR_AI_REGEX.test(body)) coAuthoredAiCommits++;
      }
    } catch {
      // ignore failed repo
    }
  }

  if (reposScanned === 0) return undefined;
  return {
    reposScanned,
    commits,
    lateNightCommits,
    fixOrRevertCommits,
    coAuthoredAiCommits,
  };
}
