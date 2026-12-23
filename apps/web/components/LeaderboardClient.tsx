"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  LEADERBOARD_BOARDS,
  formatNumber,
  formatTokens,
  formatUsd,
  getArchetype,
  harnessShortName,
  type GallerySort,
  type GalleryRecapCard,
} from "@agentrecap/shared";

function formatBoardMetric(board: GallerySort, row: GalleryRecapCard): string {
  switch (board) {
    case "tokens":
      return `${formatTokens(row.totalTokens)} (${formatUsd(row.estimatedUsd)})`;
    case "curses":
      return `${formatNumber(row.curseCount)} curses`;
    case "polite":
      return `${formatNumber(row.politeCount)} polite · ${formatNumber(row.apologyCount)} apologies`;
    case "harnesses":
      return `${row.harnessCount} harnesses · ${row.sameRepoSwitches} switches`;
    case "streak":
      return `${row.longestStreak} days`;
    case "night_owl":
      return `${row.nightOwlPct}% (00:00–04:59)`;
    default:
      return formatNumber(row.totalPrompts);
  }
}

export function LeaderboardClient({ initialRows }: { initialRows: GalleryRecapCard[] }) {
  const [board, setBoard] = useState<GallerySort>("tokens");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [rows, setRows] = useState<GalleryRecapCard[]>(initialRows);
  const [loading, setLoading] = useState(false);
  const didMountRef = useRef(false);

  const activeSpec =
    LEADERBOARD_BOARDS.find((b) => b.key === board) ?? LEADERBOARD_BOARDS[0];

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const qs = new URLSearchParams({
          sort: board,
          leaderboard: "1",
          limit: "25",
        });
        if (verifiedOnly) qs.set("verified", "1");
        const res = await fetch(`/api/recaps?${qs.toString()}`);
        const data = (await res.json()) as { items?: GalleryRecapCard[] };
        if (!cancelled) setRows(data.items ?? []);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [board, verifiedOnly]);

  return (
    <div>
      <div className="card">
        <div className="row" style={{ marginBottom: 10 }}>
          {LEADERBOARD_BOARDS.map((b) => (
            <button
              key={b.key}
              type="button"
              className={`btn ${board === b.key ? "" : "btn-secondary"}`}
              onClick={() => setBoard(b.key)}
            >
              {b.title}
            </button>
          ))}
        </div>

        <label className="row" style={{ gap: 6 }}>
          <input
            type="checkbox"
            checked={verifiedOnly}
            onChange={(e) => setVerifiedOnly(e.target.checked)}
          />
          <span>Verified GitHub Only ✓</span>
        </label>
      </div>

      <div className="card">
        <h2 style={{ margin: "0 0 4px" }}>{activeSpec.title}</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          {activeSpec.subtitle}
        </p>

        {loading && rows.length === 0 ? (
          <p className="muted">Loading rankings...</p>
        ) : rows.length === 0 ? (
          <p className="muted">No ranked public recaps yet. Run <code>npx agentrecap-cli</code> to claim #1.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Developer</th>
                <th>Archetype</th>
                <th>Top Harness</th>
                <th>{activeSpec.metricLabel}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => (
                <tr key={row.slug}>
                  <td>{idx + 1}</td>
                  <td>
                    <Link href={`/r/${row.slug}`} style={{ fontWeight: 600 }}>
                      {row.display.displayName || "Anonymous"}
                    </Link>{" "}
                    {row.display.githubVerified ? (
                      <span className="verified-badge" title={`@${row.display.githubUsername}`}>
                        ✓
                      </span>
                    ) : null}
                  </td>
                  <td>{getArchetype(row.archetypeId).title}</td>
                  <td>{harnessShortName(row.primaryHarness)}</td>
                  <td>
                    <strong>{formatBoardMetric(board, row)}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
