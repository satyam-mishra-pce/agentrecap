import Link from "next/link";
import { formatNumber, formatTokens } from "@agentrecap/shared";
import { CopyCommandTabs } from "@/components/CopyCommandTabs";
import { WaitlistForm } from "@/components/WaitlistForm";
import { RecapCardPreview } from "@/components/RecapCardPreview";
import { getAppOrigin } from "@/lib/security";
import { fetchGlobalStatsRow, toGlobalStatsResponse } from "@/lib/stats";
import { getCachedFeaturedStrip } from "@/lib/recaps-store";

export const revalidate = 60;

async function loadLandingData() {
  const [statsRow, featured] = await Promise.all([
    fetchGlobalStatsRow(2026).catch(() => null),
    getCachedFeaturedStrip(8).catch(() => []),
  ]);

  const stats = toGlobalStatsResponse(statsRow, 2026);
  return { stats, featured };
}

export default async function HomePage() {
  const origin = getAppOrigin();
  const { stats, featured } = await loadLandingData();

  return (
    <div>
      <section style={{ marginBottom: 20 }}>
        <div className="kicker">2026 Coding Agent Year-in-Review</div>
        <h1 style={{ margin: "6px 0 8px" }}>Your 2026 coding agents, exposed.</h1>
        <p className="muted" style={{ marginTop: 0 }}>
          Scans Claude Code, OpenAI Codex, Antigravity, Pi, Cursor, OpenCode, Cline, Roo Code,
          Gemini CLI, Hermes, Goose, Amp, Copilot CLI, Aider, and Windsurf — 100% locally on your
          machine.
        </p>
      </section>

      <CopyCommandTabs origin={origin} />

      {/* Live Global Pulse */}
      <section className="card">
        <div className="kicker" style={{ marginBottom: 10 }}>
          Live 2026 Global Pulse
        </div>
        <div className="grid-4">
          <div>
            <div className="muted">Developers Recapped</div>
            <div style={{ fontSize: 24, fontWeight: 700 }}>{formatNumber(stats.totalRecaps)}</div>
          </div>
          <div>
            <div className="muted">Prompts Logged</div>
            <div style={{ fontSize: 24, fontWeight: 700 }}>{formatNumber(stats.totalPrompts)}</div>
          </div>
          <div>
            <div className="muted">Tokens Burned</div>
            <div style={{ fontSize: 24, fontWeight: 700 }}>{formatTokens(stats.totalTokens)}</div>
          </div>
          <div>
            <div className="muted">Curses vs. Please</div>
            <div style={{ fontSize: 24, fontWeight: 700 }}>
              {formatNumber(stats.totalCurses)} / {formatNumber(stats.totalPolite)}
            </div>
          </div>
        </div>
      </section>

      {/* Featured Public Gallery Preview */}
      <section style={{ marginBottom: 20 }}>
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
          <h2 style={{ margin: 0 }}>Featured Public Recaps</h2>
          <div className="row">
            <Link href="/gallery">Browse All →</Link>
            <Link href="/leaderboard">Hall of Fame →</Link>
          </div>
        </div>
        {featured.length === 0 ? (
          <div className="card">
            <p style={{ margin: 0 }}>
              No public recaps yet. Run <code>npx agentrecap-cli</code> and opt in to appear here!
            </p>
          </div>
        ) : (
          <div className="grid-2">
            {featured.map((card) => (
              <RecapCardPreview key={card.slug} card={card} />
            ))}
          </div>
        )}
      </section>

      {/* Privacy Proof */}
      <section className="card">
        <h3 style={{ marginTop: 0 }}>100% Local Parsing. Zero Raw Logs Uploaded.</h3>
        <ul>
          <li>Scanner opens your local logs strictly read-only and makes zero network calls.</li>
          <li>Zero source code, zero file paths, zero repo names, zero server-side LLM calls.</li>
          <li>
            Inspect the exact ~2–4 KB anonymized JSON payload before publishing, or run{" "}
            <code>--offline</code> / <code>--local-html</code>.
          </li>
        </ul>
        <Link href="/privacy">Read the full Privacy &amp; Payload Specification →</Link>
      </section>

      <WaitlistForm />
    </div>
  );
}
