import os from "node:os";
import type { HarnessId, NormalizedEvent } from "@agentrecap/shared";
import { ALL_ADAPTERS, detectOrchestrators, type HarnessAdapter, type ScanContext } from "./adapters/index.js";

export interface AdapterSummary {
  id: HarnessId;
  displayName: string;
  detected: boolean;
  metadataOnly: boolean;
  sessions: number;
  prompts: number;
  error?: string;
}

export interface ScanResult {
  events: NormalizedEvent[];
  adapterSummaries: AdapterSummary[];
  orchestratorsDetected: string[];
  discoveredCwds: string[];
  warnings: string[];
  durationMs: number;
}

async function runAdapterWithTimeout(
  adapter: HarnessAdapter,
  ctx: ScanContext,
  timeoutMs: number,
): Promise<{ events: NormalizedEvent[]; summary: AdapterSummary }> {
  const events: NormalizedEvent[] = [];
  const sessions = new Set<string>();
  let prompts = 0;

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
  }, timeoutMs);

  try {
    const sources = await adapter.detect(ctx);
    if (sources.length === 0) {
      return {
        events,
        summary: {
          id: adapter.id,
          displayName: adapter.displayName,
          detected: false,
          metadataOnly: Boolean(adapter.metadataOnly),
          sessions: 0,
          prompts: 0,
        },
      };
    }

    for await (const ev of adapter.parse(sources, ctx)) {
      if (timedOut) {
        ctx.onWarn(`${adapter.displayName} timed out after ${Math.round(timeoutMs / 1000)}s (partial scan used, so usage may be low).`);
        break;
      }
      events.push(ev);
      sessions.add(ev.sessionId);
      if (ev.role === "user" && !ev.isSidechain) prompts++;
    }

    return {
      events,
      summary: {
        id: adapter.id,
        displayName: adapter.displayName,
        detected: sessions.size > 0 || prompts > 0,
        metadataOnly: Boolean(adapter.metadataOnly),
        sessions: sessions.size,
        prompts,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      events,
      summary: {
        id: adapter.id,
        displayName: adapter.displayName,
        detected: false,
        metadataOnly: Boolean(adapter.metadataOnly),
        sessions: 0,
        prompts: 0,
        error: msg,
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function runLocalScan(options: {
  year: number;
  tzOffsetMin?: number;
  homeDir?: string;
  cwd?: string;
  piDurableDbs?: string[];
  adapterTimeoutMs?: number;
  adapters?: HarnessAdapter[];
  onAdapterDone?: (summary: AdapterSummary) => void;
}): Promise<ScanResult> {
  const start = Date.now();
  const warnings: string[] = [];
  const homeDir = options.homeDir ?? os.homedir();
  const ctx: ScanContext = {
    year: options.year,
    tzOffsetMin: options.tzOffsetMin ?? new Date().getTimezoneOffset(),
    homeDir,
    cwd: options.cwd ?? process.cwd(),
    piDurableDbs: options.piDurableDbs ?? [],
    onWarn: (msg) => warnings.push(msg),
  };

  const adapters = options.adapters ?? ALL_ADAPTERS;
  const timeoutMs = options.adapterTimeoutMs ?? 180_000;

  const [adapterResults, orchestratorsDetected] = await Promise.all([
    Promise.all(
      adapters.map(async (adapter) => {
        const res = await runAdapterWithTimeout(adapter, ctx, timeoutMs);
        options.onAdapterDone?.(res.summary);
        return res;
      }),
    ),
    detectOrchestrators(homeDir),
  ]);

  const allEvents: NormalizedEvent[] = [];
  const adapterSummaries: AdapterSummary[] = [];
  const cwdSet = new Set<string>();

  for (const r of adapterResults) {
    adapterSummaries.push(r.summary);
    for (const ev of r.events) {
      allEvents.push(ev);
      if (ev.rawCwd) cwdSet.add(ev.rawCwd);
    }
  }

  return {
    events: allEvents,
    adapterSummaries,
    orchestratorsDetected,
    discoveredCwds: [...cwdSet],
    warnings,
    durationMs: Date.now() - start,
  };
}
