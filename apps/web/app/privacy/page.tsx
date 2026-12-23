import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy & Data Specification — AgentRecap 2026",
  description: "Exact transparency guarantee: 100% local parsing, zero raw transcripts uploaded, inspect-before-upload.",
};

export default function PrivacyPage() {
  return (
    <div>
      <h1>Privacy &amp; Data Specification</h1>

      <div className="card">
        <h2>Core Guarantees</h2>
        <ul>
          <li>
            <strong>Zero Network Calls During Local Scan:</strong> All log parsing runs locally on
            your machine in strictly read-only mode. Use <code>--offline</code> or{" "}
            <code>--local-html</code> to never touch the network at all.
          </li>
          <li>
            <strong>Zero Raw Prompts, Zero Code, Zero Paths:</strong> Raw prompt text exists only in
            memory during the local scan and is discarded immediately. Workspace paths are hashed
            locally (<code>sha256(path).slice(0, 12)</code>) solely to count distinct projects.
          </li>
          <li>
            <strong>Zero Server-Side LLM Calls:</strong> Every archetype, badge, roast, and
            Performance Review is computed deterministically from numeric counters.
          </li>
          <li>
            <strong>Inspect Before Upload:</strong> The interactive CLI lets you inspect the exact
            ~2–4 KB <code>RecapPayloadV1</code> JSON before deciding whether to publish.
          </li>
          <li>
            <strong>Opt-In Scrubbed Quote:</strong> Including a quote is strictly opt-in (defaults
            to None) and scrubbed locally + server-side for secrets, tokens, URLs, emails, paths,
            and slurs.
          </li>
          <li>
            <strong>Instant Self-Destruct:</strong> Delete your published recap anytime from the
            browser Owner Bar or via <code>npx agentrecap-cli --delete</code>.
          </li>
        </ul>
      </div>

      <div className="card">
        <h2>Exact Uploaded JSON Shape (RecapPayloadV1)</h2>
        <pre style={{ overflowX: "auto", background: "#f5f5f5", padding: 12, borderRadius: 6 }}>
{`{
  "schemaVersion": 1,
  "year": 2026,
  "generatedAt": "2026-12-23T00:00:00.000Z",
  "timezoneOffsetMin": -330,
  "totals": { "sessions": 120, "prompts": 1840, "totalTokens": 45000000, "estimatedUsd": 310.5, ... },
  "harnesses": [{ "id": "claude_code", "sessions": 80, "prompts": 1200, ... }],
  "orchestratorsDetected": [],
  "topModels": [{ "model": "claude-opus-4-6", "turns": 540, "tokens": 30000000, "estimatedUsd": 220 }],
  "rhythm": { "hourlyPrompts": [/* 24 ints */], "weekdayPrompts": [/* 7 ints */], "monthlyPrompts": [/* 12 ints */], ... },
  "behavior": { "curseCount": 14, "politeCount": 92, "sameRepoSwitches": 6, "topCatchphrases": [...], ... },
  "tools": { "totalToolCalls": 3400, "topTools": [{ "name": "bash", "count": 900 }] },
  "git": { "reposScanned": 6, "commits": 140, "lateNightCommits": 18, ... },
  "highlightQuote": null,
  "archetypeId": "three_am_goblin",
  "agiVerdictId": "spared",
  "badgeIds": ["asked_dad", "rawdogging_bash"]
}`}
        </pre>
      </div>
    </div>
  );
}
