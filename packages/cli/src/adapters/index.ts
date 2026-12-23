import { antigravityAdapter } from "./antigravity.js";
import { claudeCodeAdapter } from "./claude-code.js";
import { codexAdapter } from "./codex.js";
import { cursorAdapter } from "./cursor.js";
import { opencodeAdapter } from "./opencode.js";
import { piAdapter } from "./pi.js";
import {
  aiderAdapter,
  ampAdapter,
  clineAdapter,
  copilotAdapter,
  detectOrchestrators,
  geminiCliAdapter,
  gooseAdapter,
  hermesAdapter,
  piDurableAdapter,
  rooCodeAdapter,
  windsurfAdapter,
} from "./tier2.js";
import type { HarnessAdapter } from "./types.js";

export const ALL_ADAPTERS: HarnessAdapter[] = [
  // Tier 1
  claudeCodeAdapter,
  codexAdapter,
  antigravityAdapter,
  piAdapter,
  cursorAdapter,
  opencodeAdapter,
  // Tier 2
  piDurableAdapter,
  geminiCliAdapter,
  hermesAdapter,
  clineAdapter,
  rooCodeAdapter,
  gooseAdapter,
  ampAdapter,
  copilotAdapter,
  aiderAdapter,
  // Tier 3 (metadata-only)
  windsurfAdapter,
];

export {
  claudeCodeAdapter,
  codexAdapter,
  antigravityAdapter,
  piAdapter,
  cursorAdapter,
  opencodeAdapter,
  piDurableAdapter,
  geminiCliAdapter,
  hermesAdapter,
  clineAdapter,
  rooCodeAdapter,
  gooseAdapter,
  ampAdapter,
  copilotAdapter,
  aiderAdapter,
  windsurfAdapter,
  detectOrchestrators,
};
export type { DetectedSource, HarnessAdapter, ScanContext } from "./types.js";
