import pc from "picocolors";
import {
  AGI_VERDICTS,
  buildRecapDeck,
  computeBadges,
  formatNumber,
  formatTokens,
  formatUsd,
  generatePerformanceReview,
  getArchetype,
  getCacheReadPct,
  harnessDisplayName,
  type RecapPayloadV1,
} from "@agentrecap/shared";

export function renderTerminalCard(payload: RecapPayloadV1): string {
  const archetype = getArchetype(payload.archetypeId);
  const agi = AGI_VERDICTS[payload.agiVerdictId] ?? AGI_VERDICTS.probation;
  const badges = computeBadges(payload, 3);
  const totalPrompts = Math.max(1, payload.totals.prompts);
  const top3Harnesses = payload.harnesses
    .slice(0, 3)
    .map((h) => `${harnessDisplayName(h.id)} ${Math.round((h.prompts / totalPrompts) * 100)}%`)
    .join(" · ");
  const top3Phrases = payload.behavior.topCatchphrases
    .slice(0, 3)
    .map((c) => `"${c.phrase}" (${c.count}×)`)
    .join(" · ");

  const lines = [
    "",
    pc.bold(pc.cyan(`┌─ AGENTRECAP ${payload.year} ───────────────────────────────────────────`)),
    `│ ${pc.bold(archetype.title)}`,
    `│ ${pc.dim(archetype.roast)}`,
    "│",
    `│ Prompts: ${pc.bold(formatNumber(payload.totals.prompts))}  ·  Tokens: ${pc.bold(formatTokens(payload.totals.totalTokens))}  ·  API Value: ${pc.bold(formatUsd(payload.totals.estimatedUsd))}`,
    `│ Active: ${pc.bold(`${payload.totals.activeDays}d`)}  ·  Streak: ${pc.bold(`${payload.rhythm.longestStreakDays}d`)}  ·  Max Break: ${pc.bold(`${payload.rhythm.longestBreakDays}d`)}`,
    `│ Stack: ${top3Harnesses || "None"}`,
    `│ AGI Verdict: ${pc.bold(agi.title)} (Polite: ${payload.behavior.politeCount} · Apologies: ${payload.behavior.apologyCount} · Curses: ${payload.behavior.curseCount})`,
    ...(top3Phrases ? [`│ Catchphrases: ${top3Phrases}`] : []),
    `│ Badges: ${badges.map((b) => `[${b.title}]`).join(" ")}`,
    ...(payload.highlightQuote ? [`│ Quote: "${payload.highlightQuote.text}"`] : []),
    pc.cyan("└─────────────────────────────────────────────────────────────────"),
    "",
  ];
  return lines.join("\n");
}

export function renderAgentMarkdown(
  payload: RecapPayloadV1,
  handoff?: { opened: boolean; opener: string | null; url: string },
): string {
  const archetype = getArchetype(payload.archetypeId);
  const agi = AGI_VERDICTS[payload.agiVerdictId] ?? AGI_VERDICTS.probation;
  const badges = computeBadges(payload, 4);
  const review = generatePerformanceReview(payload);
  const cacheReadPct = getCacheReadPct(payload);
  const topHarness = payload.harnesses[0] ? harnessDisplayName(payload.harnesses[0].id) : "None";

  const phrases = payload.behavior.topCatchphrases
    .slice(0, 3)
    .map((c) => `\`"${c.phrase}"\` (${c.count}×)`)
    .join(", ");

  const lines = [
    `# AgentRecap ${payload.year}: ${archetype.title}`,
    "",
    `> ${archetype.roast}`,
    "",
    `**AGI Survival Verdict:** ${agi.title} — _${agi.oneLiner}_`,
    "",
    "## Key Stats",
    "",
    "| Metric | Value |",
    "| :--- | :--- |",
    `| Prompts | ${formatNumber(payload.totals.prompts)} across ${formatNumber(payload.totals.sessions)} sessions |`,
    `| Total Tokens | ${formatTokens(payload.totals.totalTokens)} (${cacheReadPct}% cache reads) |`,
    `| Est. Raw API Value | ${formatUsd(payload.totals.estimatedUsd)} |`,
    `| Primary Harness | ${topHarness} (${payload.harnesses.length} detected) |`,
    `| Same-Repo Switches ("Asked Dad") | ${payload.behavior.sameRepoSwitches} |`,
    `| Polite / Apologies / Curses | ${payload.behavior.politeCount} / ${payload.behavior.apologyCount} / ${payload.behavior.curseCount} |`,
    `| Longest Streak vs. AI-Free Break | ${payload.rhythm.longestStreakDays}d streak / ${payload.rhythm.longestBreakDays}d break |`,
    "",
    ...(phrases ? [`**Top Catchphrases:** ${phrases}`, ""] : []),
    `**Earned Badges:** ${badges.map((b) => `**${b.title}** (${b.receipt})`).join(" · ")}`,
    "",
    `## ${payload.year} Annual Performance Review (by ${review.reviewer})`,
    "",
    "**Strengths:**",
    ...review.strengths.map((s) => `- ${s}`),
    "",
    "**Areas for Improvement:**",
    ...review.improvements.map((i) => `- ${i}`),
    "",
    `**Verdict:** **${review.verdictTitle}** ${review.verdictBody}`,
    "",
    ...(handoff
      ? [
          "## Next step",
          ...(handoff.opened
            ? [
                "The animated recap just opened in the user's browser. Nothing is uploaded until they publish it there.",
                ...(handoff.opener ? [`If they do not see it, open this file in a browser: \`${handoff.opener}\``] : []),
              ]
            : [
                `Open this in a browser to see the animated recap: ${handoff.opener ? `\`${handoff.opener}\`` : handoff.url}`,
                "Nothing is uploaded until the user publishes it there.",
              ]),
        ]
      : []),
    "",
  ];
  return lines.join("\n");
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderLocalHtml(payload: RecapPayloadV1): string {
  const deck = buildRecapDeck(payload);
  const cardsHtml = deck
    .map(
      (card, idx) => `
      <section style="border:1px solid #333;padding:24px;margin:16px 0;border-radius:8px;background:#111;">
        <div style="font-size:12px;color:#888;letter-spacing:1px;">CARD ${idx + 1}/${deck.length} · ${escapeHtml(card.kicker)}</div>
        <h2 style="margin:8px 0 12px;">${escapeHtml(card.headline)}</h2>
        ${card.heroValue ? `<div style="font-size:36px;font-weight:700;margin:8px 0;">${escapeHtml(card.heroValue)} <span style="font-size:14px;color:#aaa;">${escapeHtml(card.heroLabel ?? "")}</span></div>` : ""}
        ${card.subcopy ? `<p style="color:#ccc;">${escapeHtml(card.subcopy)}</p>` : ""}
        ${card.pills && card.pills.length > 0 ? `<div style="display:flex;flex-wrap:wrap;gap:8px;margin:12px 0;">${card.pills.map((p) => `<span style="border:1px solid #444;padding:4px 10px;border-radius:6px;font-size:13px;"><strong>${escapeHtml(p.label)}:</strong> ${escapeHtml(p.value)}</span>`).join("")}</div>` : ""}
        ${card.quote ? `<blockquote style="border-left:3px solid #666;padding-left:12px;margin:12px 0;"><p>“${escapeHtml(card.quote.text)}”</p><small style="color:#999;">${escapeHtml(card.quote.meta)} — ${escapeHtml(card.quote.commentary)}</small></blockquote>` : ""}
        ${card.bullets.length > 0 ? `<ul>${card.bullets.map((b) => `<li style="margin:6px 0;">${escapeHtml(b)}</li>`).join("")}</ul>` : ""}
      </section>`,
    )
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>AgentRecap ${payload.year} (Local Preview)</title>
</head>
<body style="background:#0a0a0a;color:#f5f5f5;font-family:system-ui,sans-serif;max-width:760px;margin:0 auto;padding:24px;">
  <h1>AgentRecap ${payload.year} — Zero-Upload Local Preview</h1>
  <p style="color:#999;">Generated locally on your machine. Nothing was uploaded.</p>
  ${cardsHtml}
</body>
</html>`;
}
