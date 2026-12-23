import fsp from "node:fs/promises";
import path from "node:path";
import * as p from "@clack/prompts";
import pc from "picocolors";
import {
  PROMO_PLATFORMS,
  formatHour,
  formatNumber,
  harnessDisplayName,
  isValidPromoUrl,
  monthName,
  recapPayloadV1Schema,
  type PromoLink,
  type PromoPlatform,
} from "@agentrecap/shared";
import { aggregateEvents } from "./analytics/aggregator.js";
import { scanGitImpact } from "./git.js";
import {
  deletePublishedRecap,
  openInBrowser,
  patchPublishedRecap,
  publishRecap,
} from "./publish.js";
import { runLocalScan } from "./scanner.js";
import {
  renderAgentMarkdown,
  renderLocalHtml,
  renderTerminalCard,
} from "./terminal-card.js";

const CLI_VERSION = "1.0.0";
const DEFAULT_API_URL = process.env.AGENTRECAP_API_URL || "https://agentrecap.vercel.app";

interface CliFlags {
  year: number;
  offline: boolean;
  agent: boolean;
  json: boolean;
  publish: boolean;
  public: boolean;
  noGit: boolean;
  localHtml: boolean;
  makePublic: boolean;
  makeUnlisted: boolean;
  delete: boolean;
  name?: string;
  apiUrl: string;
  piDurableDbs: string[];
  help: boolean;
  version: boolean;
}

function parseArgs(argv: string[]): CliFlags {
  const flags: CliFlags = {
    year: 2026,
    offline: false,
    agent: false,
    json: false,
    publish: false,
    public: false,
    noGit: false,
    localHtml: false,
    makePublic: false,
    makeUnlisted: false,
    delete: false,
    apiUrl: DEFAULT_API_URL,
    piDurableDbs: [],
    help: false,
    version: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case "--help":
      case "-h":
        flags.help = true;
        break;
      case "--version":
      case "-v":
        flags.version = true;
        break;
      case "--offline":
        flags.offline = true;
        break;
      case "--agent":
        flags.agent = true;
        break;
      case "--json":
        flags.json = true;
        break;
      case "--publish":
        flags.publish = true;
        break;
      case "--public":
        flags.public = true;
        break;
      case "--no-git":
        flags.noGit = true;
        break;
      case "--local-html":
        flags.localHtml = true;
        break;
      case "--make-public":
        flags.makePublic = true;
        break;
      case "--make-unlisted":
        flags.makeUnlisted = true;
        break;
      case "--delete":
        flags.delete = true;
        break;
      case "--year":
        flags.year = Number(argv[++i]) || 2026;
        break;
      case "--name":
      case "--handle":
        flags.name = argv[++i];
        break;
      case "--api-url":
        flags.apiUrl = argv[++i] || DEFAULT_API_URL;
        break;
      case "--pi-durable-db": {
        const db = argv[++i];
        if (db) flags.piDurableDbs.push(db);
        break;
      }
      default:
        break;
    }
  }
  return flags;
}

function printHelp() {
  console.log(`
AgentRecap v${CLI_VERSION} — 100% local coding-agent analytics

Usage:
  npx agentrecap-cli [options]

Options:
  --year <YYYY>            Target year (default: 2026)
  --offline                Scan locally and print summary; zero network calls
  --agent                  Non-interactive Markdown output for AI coding agents
  --json                   Output raw RecapPayloadV1 JSON to stdout
  --local-html             Save zero-upload HTML preview (./agentrecap-<year>.html)
  --no-git                 Skip optional local git commit scan
  --pi-durable-db <path>   Include a specific Pi Durable SQLite database (repeatable)

Publishing & Management:
  --publish                Non-interactive publish (unlisted by default)
  --public                 Publish to Public Gallery (requires --name)
  --name <display_name>    Display name for Public Gallery (alias: --handle)
  --make-public            Promote your last published recap to Public Gallery
  --make-unlisted          Move your last published recap back to Unlisted
  --delete                 Hard-delete your last published recap
  --api-url <url>          Override API base URL (default: ${DEFAULT_API_URL})
`);
}

async function main() {
  const flags = parseArgs(process.argv.slice(2));

  if (flags.help) {
    printHelp();
    return;
  }
  if (flags.version) {
    console.log(CLI_VERSION);
    return;
  }

  // Handle management commands against last published recap
  if (flags.delete) {
    const slug = await deletePublishedRecap(flags.apiUrl === DEFAULT_API_URL ? undefined : flags.apiUrl);
    console.log(pc.green(`✓ Deleted recap /r/${slug} and cleared local state.`));
    return;
  }
  if (flags.makePublic) {
    if (!flags.name) {
      console.error(pc.red("Error: --make-public requires --name \"Your Name\""));
      process.exitCode = 1;
      return;
    }
    const updated = await patchPublishedRecap({
      apiBaseUrl: flags.apiUrl === DEFAULT_API_URL ? undefined : flags.apiUrl,
      visibility: "public",
      displayName: flags.name,
    });
    console.log(pc.green(`✓ Promoted ${updated.url} to Public Gallery as "${flags.name}".`));
    return;
  }
  if (flags.makeUnlisted) {
    const updated = await patchPublishedRecap({
      apiBaseUrl: flags.apiUrl === DEFAULT_API_URL ? undefined : flags.apiUrl,
      visibility: "unlisted",
    });
    console.log(pc.green(`✓ Moved ${updated.url} back to Unlisted.`));
    return;
  }

  const isNonInteractive =
    flags.agent ||
    flags.json ||
    flags.offline ||
    flags.publish ||
    flags.localHtml ||
    !process.stdin.isTTY;

  const tzOffsetMin = new Date().getTimezoneOffset();

  if (!isNonInteractive) {
    p.intro(pc.bold(pc.cyan(`AgentRecap ${flags.year} — 100% Local Scan`)));
  }

  const spinner = !isNonInteractive ? p.spinner() : null;
  spinner?.start("Scanning local coding-agent logs (strictly read-only, zero network calls)...");

  const scan = await runLocalScan({
    year: flags.year,
    tzOffsetMin,
    piDurableDbs: flags.piDurableDbs,
  });

  let gitStats;
  if (!flags.noGit && scan.discoveredCwds.length > 0) {
    spinner?.message("Scanning git impact on discovered AI-assisted repos...");
    gitStats = await scanGitImpact({
      cwds: scan.discoveredCwds,
      year: flags.year,
      tzOffsetMin,
    });
  }

  const { payload, candidateQuotes } = aggregateEvents({
    events: scan.events,
    year: flags.year,
    tzOffsetMin,
    orchestratorsDetected: scan.orchestratorsDetected,
    git: gitStats,
  });

  // Self-validate against shared Zod contract before outputting/publishing
  const check = recapPayloadV1Schema.safeParse(payload);
  if (!check.success) {
    spinner?.stop("Validation warning");
    console.error(pc.red("Internal payload validation failed:"), check.error.issues);
    process.exitCode = 1;
    return;
  }

  spinner?.stop(`Scan finished in ${(scan.durationMs / 1000).toFixed(1)}s`);

  if (!flags.json && !flags.agent) {
    const detected = scan.adapterSummaries.filter((a) => a.detected);
    if (detected.length === 0) {
      console.log(pc.yellow(`\nNo ${flags.year} coding-agent logs detected on this machine.`));
    } else {
      console.log("");
      for (const a of detected) {
        const detail = a.metadataOnly
          ? `${formatNumber(a.sessions)} sessions (metadata only)`
          : `${formatNumber(a.sessions)} sessions · ${formatNumber(a.prompts)} prompts`;
        console.log(`  ${pc.green("✓")} ${a.displayName.padEnd(18)} ${pc.dim(detail)}`);
      }
    }
    for (const w of scan.warnings) {
      console.log(`  ${pc.yellow("!")} ${pc.dim(w)}`);
    }
  }

  // --json mode
  if (flags.json) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }

  // --local-html mode
  if (flags.localHtml) {
    const outPath = path.resolve(process.cwd(), `agentrecap-${flags.year}.html`);
    await fsp.writeFile(outPath, renderLocalHtml(payload), "utf8");
    if (!flags.agent) {
      console.log(renderTerminalCard(payload));
      console.log(pc.green(`✓ Saved zero-upload local preview to ${outPath}`));
    } else {
      console.log(renderAgentMarkdown(payload));
      console.log(`Saved local HTML preview: \`${outPath}\``);
    }
    return;
  }

  // --agent or non-TTY (without --publish)
  if (flags.agent || (!process.stdin.isTTY && !flags.publish && !flags.offline)) {
    console.log(renderAgentMarkdown(payload));
    return;
  }

  // --offline mode
  if (flags.offline) {
    console.log(renderTerminalCard(payload));
    return;
  }

  // Non-interactive --publish mode
  if (flags.publish) {
    const visibility = flags.public ? "public" : "unlisted";
    if (visibility === "public" && !flags.name) {
      console.error(pc.red("Error: --public requires --name \"Your Name\""));
      process.exitCode = 1;
      return;
    }
    console.log(renderTerminalCard(payload));
    const res = await publishRecap({
      apiBaseUrl: flags.apiUrl,
      payload,
      visibility,
      displayName: flags.name ?? null,
      cliVersion: CLI_VERSION,
    });
    const manageUrl = `${res.url}#manage=${res.manageToken}`;
    console.log(pc.green(`✓ Published (${visibility}): ${res.url}`));
    if (process.stdin.isTTY) openInBrowser(manageUrl);
    return;
  }

  // Interactive TTY flow
  console.log(renderTerminalCard(payload));

  // 1. Optional scrubbed quote picker
  if (candidateQuotes.length > 0) {
    const quoteChoice = await p.select({
      message: "Include a scrubbed quote on your card? (Strictly opt-in)",
      options: [
        { value: "none", label: "None (stats only — recommended for max privacy)" },
        ...candidateQuotes.map((q, idx) => ({
          value: String(idx),
          label: `"${q.text}"`,
          hint: `${harnessDisplayName(q.harness)} · ${formatHour(q.hour)} · ${monthName(q.month)} [${q.category}]`,
        })),
      ],
    });
    if (p.isCancel(quoteChoice)) {
      p.cancel("Cancelled. Nothing was uploaded.");
      return;
    }
    if (quoteChoice !== "none") {
      const chosen = candidateQuotes[Number(quoteChoice)];
      if (chosen) {
        payload.highlightQuote = {
          text: chosen.text,
          harness: chosen.harness,
          hour: chosen.hour,
          month: chosen.month,
          category: chosen.category,
        };
      }
    }
  }

  // 2. Visibility choice + inspect JSON loop
  let action: string | symbol = "inspect";
  while (action === "inspect") {
    action = await p.select({
      message: "How should we share your Recap? (~2–4 KB summary JSON only, never raw logs)",
      options: [
        { value: "unlisted", label: "Unlisted link only (anyone with link can view)" },
        { value: "public", label: "Public — list on Gallery & Leaderboards" },
        { value: "local", label: "Local only — don't upload anything (saves HTML preview)" },
        { value: "inspect", label: "Inspect exact JSON payload before deciding" },
      ],
    });
    if (p.isCancel(action)) {
      p.cancel("Cancelled. Nothing was uploaded.");
      return;
    }
    if (action === "inspect") {
      console.log(pc.dim("\n--- Exact JSON Payload That Would Be Uploaded ---"));
      console.log(JSON.stringify(payload, null, 2));
      console.log(pc.dim("--- End Payload ---\n"));
    }
  }

  if (action === "local") {
    const outPath = path.resolve(process.cwd(), `agentrecap-${flags.year}.html`);
    await fsp.writeFile(outPath, renderLocalHtml(payload), "utf8");
    p.outro(pc.green(`Saved zero-upload local preview to ${outPath}`));
    return;
  }

  const visibility = action === "public" ? "public" : "unlisted";
  let displayName: string | null = null;
  const promoLinks: PromoLink[] = [];

  if (visibility === "public") {
    const nameInput = await p.text({
      message: "Display name for Public Gallery (mandatory, max 40 chars):",
      placeholder: "Satyam",
      validate: (val) => {
        if (!val || val.trim().length === 0) return "Display name is required for Public Gallery";
        if (val.trim().length > 40) return "Max 40 characters";
      },
    });
    if (p.isCancel(nameInput)) {
      p.cancel("Cancelled. Nothing was uploaded.");
      return;
    }
    displayName = String(nameInput).trim();

    const addLinks = await p.confirm({
      message: "Want to add optional promo links (X, Product Hunt, Website, GitHub, LinkedIn)?",
      initialValue: false,
    });
    if (!p.isCancel(addLinks) && addLinks) {
      while (promoLinks.length < 5) {
        const platform = await p.select({
          message: `Select link platform (${promoLinks.length}/5 added):`,
          options: [
            ...PROMO_PLATFORMS.map((pl) => ({ value: pl, label: pl })),
            { value: "done", label: "Done adding links" },
          ],
        });
        if (p.isCancel(platform) || platform === "done") break;
        const urlInput = await p.text({
          message: `Enter https:// URL for ${String(platform)}:`,
          placeholder: "https://example.com",
          validate: (val) => (!isValidPromoUrl(val.trim()) ? "Must be a valid https:// URL" : undefined),
        });
        if (p.isCancel(urlInput)) break;
        promoLinks.push({ platform: platform as PromoPlatform, url: String(urlInput).trim() });
      }
    }
  }

  const pubSpinner = p.spinner();
  pubSpinner.start("Uploading ~2 KB summary JSON...");
  try {
    const res = await publishRecap({
      apiBaseUrl: flags.apiUrl,
      payload,
      visibility,
      displayName,
      promoLinks,
      cliVersion: CLI_VERSION,
    });
    pubSpinner.stop("Published!");
    const manageUrl = `${res.url}#manage=${res.manageToken}`;
    openInBrowser(manageUrl);
    p.outro(
      `${pc.green("✓ Live at:")} ${pc.underline(res.url)}\n${pc.dim("Manage anytime via browser Owner Bar or CLI (--make-public / --make-unlisted / --delete).")}`,
    );
  } catch (err) {
    pubSpinner.stop("Upload failed");
    const msg = err instanceof Error ? err.message : String(err);
    console.error(pc.red(`Failed to publish: ${msg}`));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(pc.red(err instanceof Error ? err.message : String(err)));
  process.exitCode = 1;
});
