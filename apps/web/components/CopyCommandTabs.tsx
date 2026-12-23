"use client";

import { useState } from "react";

interface CopyCommandTabsProps {
  origin: string;
}

export function CopyCommandTabs({ origin }: CopyCommandTabsProps) {
  const [tab, setTab] = useState<"npx" | "curl" | "agent">("npx");
  const [copied, setCopied] = useState(false);

  const commands = {
    npx: "npx agentrecap-cli",
    curl: `curl -fsSL ${origin}/run | sh`,
    agent: "Run `npx agentrecap-cli --agent` in my terminal and show me my 2026 AI Recap.",
  };

  const activeText = commands[tab];

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(activeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  }

  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 12 }}>
        <button
          type="button"
          className={`btn ${tab === "npx" ? "" : "btn-secondary"}`}
          onClick={() => setTab("npx")}
        >
          Terminal (npx)
        </button>
        <button
          type="button"
          className={`btn ${tab === "curl" ? "" : "btn-secondary"}`}
          onClick={() => setTab("curl")}
        >
          Shell Shim (curl)
        </button>
        <button
          type="button"
          className={`btn ${tab === "agent" ? "" : "btn-secondary"}`}
          onClick={() => setTab("agent")}
        >
          Ask Your Coding Agent
        </button>
      </div>

      <div className="row" style={{ justifyContent: "space-between", background: "#f5f5f5", padding: 12, borderRadius: 6 }}>
        <code style={{ wordBreak: "break-all" }}>{activeText}</code>
        <button type="button" className="btn" onClick={handleCopy}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="muted" style={{ marginBottom: 0, marginTop: 8 }}>
        100% local scan. Inspect the exact ~2 KB summary JSON before anything is uploaded, or run{" "}
        <code>--offline</code> / <code>--local-html</code> for zero network calls.
      </p>
    </div>
  );
}
