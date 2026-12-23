import type { HarnessId, NormalizedEvent } from "@agentrecap/shared";

export interface DetectedSource {
  path: string;
  kind: "jsonl" | "json" | "sqlite" | "markdown" | "metadata_dir";
  extra?: Record<string, unknown>;
}

export interface ScanContext {
  year: number;
  tzOffsetMin: number;
  homeDir: string;
  cwd: string;
  piDurableDbs: string[];
  onWarn: (msg: string) => void;
}

export interface HarnessAdapter {
  id: HarnessId;
  displayName: string;
  metadataOnly?: boolean;
  detect(ctx: ScanContext): Promise<DetectedSource[]>;
  parse(sources: DetectedSource[], ctx: ScanContext): AsyncGenerator<NormalizedEvent>;
}
