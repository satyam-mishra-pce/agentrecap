import fsp from "node:fs/promises";
import path from "node:path";
import * as p from "@clack/prompts";
import pc from "picocolors";
import { formatNumber, recapPayloadV1Schema } from "@agentrecap/shared";
import { aggregateEvents } from "./analytics/aggregator.js";
import { scanGitImpact } from "./git.js";
import { buildCreateUrl, guessName, writeOpener } from "./handoff.js";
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

const CLI_VERSION = "1.1.1";
const DEFAULT_API_URL = process.env.AGENTRECAP_API_URL || "https://agentrecap.vercel.app";

interface CliFlags {
  year: number;
  offline: boolean;
  agent: boolean;
  json: boolean;
  publish: boolean;
  public: boolean;
  noGit: boolean;
  noOpen: boolean;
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
    noOpen: false,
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
      case "--no-open":
        flags.noOpen = true;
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
  --agent                  Markdown summary for AI coding agents, then opens your recap
  --json                   Output raw RecapPayloadV1 JSON to stdout
  --local-html             Save zero-upload HTML preview (./agentrecap-<year>.html)
  --no-git                 Skip optional local git commit scan
  --no-open                Do not open the browser
  --pi-durable-db <path>   Include a specific Pi Durable SQLite database (repeatable)

Publishing & Management:
  --publish                Non-interactive publish (unlisted by default)
  --public                 Put it on the homepage wall (requires --name)
  --name <display_name>    Display name on the wall (alias: --handle)
  --make-public            Put your last published recap on the wall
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
    console.log(pc.green(`✓ Promoted ${updated.url} to the wall as "${flags.name}".`));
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

  // stdout is the report itself in these modes, so warnings go to stderr
  if (flags.json || flags.agent) {
    for (const w of scan.warnings) console.error(`Warning: ${w}`);
  }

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

  if (payload.totals.sessions === 0 && payload.totals.prompts === 0) {
    console.log(`Nothing to recap: no ${flags.year} coding-agent sessions found on this machine.`);
    return;
  }

  // Everyone else, by hand or through an agent: show the summary, then let the browser take over.
  const byAgent = flags.agent || !process.stdin.isTTY;
  const createUrl = buildCreateUrl(flags.apiUrl, {
    v: 1,
    cli: CLI_VERSION,
    name: flags.name?.trim().slice(0, 40) || (await guessName()),
    quotes: candidateQuotes.slice(0, 4),
    payload,
  });
  const opener = await writeOpener(createUrl).catch(() => null);
  // Over SSH or in CI there is no browser here to open.
  const remote = Boolean(process.env.SSH_CONNECTION || process.env.CI);
  const opened = !flags.noOpen && !remote;
  if (opened) openInBrowser(createUrl);

  if (byAgent) {
    console.log(renderAgentMarkdown(payload, { opened, opener, url: createUrl }));
    return;
  }

  console.log(renderTerminalCard(payload));
  if (opened) {
    p.outro(
      `${pc.green("Your recap is opening in the browser.")}\n${pc.dim(`Nothing is uploaded until you say so there.${opener ? ` If it did not, open ${opener}` : ""}`)}`,
    );
  } else {
    p.outro(`${pc.green("Open this in a browser to see your recap. Nothing is uploaded until you say so there.")}\n${createUrl}`);
  }
}

main().catch((err) => {
  console.error(pc.red(err instanceof Error ? err.message : String(err)));
  process.exitCode = 1;
});
