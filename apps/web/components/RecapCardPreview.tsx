import Link from "next/link";
import {
  AGI_VERDICTS,
  BADGE_META,
  formatNumber,
  formatTokens,
  formatUsd,
  getArchetype,
  harnessShortName,
  type GalleryRecapCard,
} from "@agentrecap/shared";

const PLATFORM_LABELS: Record<string, string> = {
  x: "X",
  producthunt: "Product Hunt",
  website: "Website",
  github: "GitHub",
  linkedin: "LinkedIn",
};

export function RecapCardPreview({ card }: { card: GalleryRecapCard }) {
  const archetype = getArchetype(card.archetypeId);
  const agi = AGI_VERDICTS[card.agiVerdictId] ?? AGI_VERDICTS.probation;

  return (
    <div className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", marginBottom: 0 }}>
      <div>
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
          <div className="row" style={{ gap: 6 }}>
            {card.display.githubVerified && card.display.githubAvatarUrl ? (
              <img
                src={card.display.githubAvatarUrl}
                alt=""
                width={20}
                height={20}
                style={{ borderRadius: "50%" }}
              />
            ) : null}
            <strong>{card.display.displayName || "Anonymous Dev"}</strong>
            {card.display.githubVerified ? (
              <span className="verified-badge" title={`Verified GitHub: @${card.display.githubUsername}`}>
                ✓
              </span>
            ) : null}
          </div>
          <span className="pill">{agi.shortLabel}</span>
        </div>

        <Link href={`/r/${card.slug}`} style={{ textDecoration: "none" }}>
          <h3 style={{ margin: "6px 0 4px" }}>{archetype.title}</h3>
        </Link>
        <p className="muted" style={{ margin: "0 0 10px" }}>
          {archetype.roast}
        </p>

        <div className="row" style={{ marginBottom: 10 }}>
          <span className="pill">
            {card.totalTokens >= 100_000
              ? `${formatTokens(card.totalTokens)} tok (${formatUsd(card.estimatedUsd)})`
              : `${formatNumber(card.totalSessions)} sessions`}
          </span>
          <span className="pill">{formatNumber(card.totalPrompts)} prompts</span>
          <span className="pill">{harnessShortName(card.primaryHarness)}</span>
        </div>

        {card.badgeIds.length > 0 ? (
          <div className="row" style={{ marginBottom: 10 }}>
            {card.badgeIds.slice(0, 2).map((bid) => (
              <span key={bid} className="pill" style={{ fontSize: 12 }}>
                {BADGE_META[bid]?.title ?? bid}
              </span>
            ))}
          </div>
        ) : null}

        {card.highlightQuote ? (
          <blockquote
            style={{
              margin: "8px 0 10px",
              paddingLeft: 10,
              borderLeft: "2px solid #ccc",
              fontSize: 13,
              color: "#333",
            }}
          >
            “{card.highlightQuote.text.slice(0, 110)}”
          </blockquote>
        ) : null}
      </div>

      <div className="row" style={{ justifyContent: "space-between", marginTop: 8, paddingTop: 8, borderTop: "1px solid #eee" }}>
        <Link href={`/r/${card.slug}`} style={{ fontSize: 13, fontWeight: 600 }}>
          View Story →
        </Link>
        {card.display.promoLinks.length > 0 ? (
          <div className="row" style={{ gap: 6 }}>
            {card.display.promoLinks.slice(0, 3).map((link, idx) => (
              <a
                key={`${link.platform}-${idx}`}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer nofollow ugc"
                style={{ fontSize: 12, color: "#555" }}
              >
                {PLATFORM_LABELS[link.platform] ?? link.platform}
              </a>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
