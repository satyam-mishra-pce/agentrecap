import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "AgentRecap 2026 — Your Coding Agents, Exposed",
  description:
    "100% local analytics across Claude Code, OpenAI Codex, Antigravity, Pi, Cursor, OpenCode, and more. Zero raw logs uploaded.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="nav">
          <div className="nav-inner">
            <Link href="/" style={{ fontWeight: 700, textDecoration: "none" }}>
              AgentRecap 2026
            </Link>
            <nav className="nav-links">
              <Link href="/">Home</Link>
              <Link href="/gallery">Gallery</Link>
              <Link href="/leaderboard">Leaderboard</Link>
              <Link href="/privacy">Privacy</Link>
            </nav>
          </div>
        </header>
        <main className="container">{children}</main>
      </body>
    </html>
  );
}
