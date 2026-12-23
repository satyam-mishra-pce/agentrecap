"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  PROMO_PLATFORMS,
  buildShareTweet,
  buildRecapDeck,
  isValidPromoUrl,
  type HydratedRecapResponse,
  type PromoLink,
  type PromoPlatform,
  type StoryCard,
} from "@agentrecap/shared";
import { WaitlistForm } from "./WaitlistForm";

const PLATFORM_LABELS: Record<PromoPlatform, string> = {
  x: "X",
  producthunt: "Product Hunt",
  website: "Website",
  github: "GitHub",
  linkedin: "LinkedIn",
};

function renderCardBody(card: StoryCard) {
  return (
    <div>
      <div className="kicker">{card.kicker}</div>
      <h2 style={{ margin: "8px 0 10px" }}>{card.headline}</h2>

      {card.heroValue ? (
        <div style={{ margin: "12px 0" }}>
          <div style={{ fontSize: 36, fontWeight: 800 }}>{card.heroValue}</div>
          {card.heroLabel ? <div className="muted">{card.heroLabel}</div> : null}
        </div>
      ) : null}

      {card.subcopy ? <p style={{ margin: "8px 0 12px" }}>{card.subcopy}</p> : null}

      {card.pills && card.pills.length > 0 ? (
        <div className="row" style={{ margin: "12px 0" }}>
          {card.pills.map((pill) => (
            <span key={pill.label} className="pill">
              <strong>{pill.label}:</strong> {pill.value}
            </span>
          ))}
        </div>
      ) : null}

      {card.quote ? (
        <blockquote
          style={{
            borderLeft: "3px solid #222",
            margin: "12px 0",
            paddingLeft: 14,
          }}
        >
          <p style={{ fontSize: 18, margin: "0 0 6px" }}>“{card.quote.text}”</p>
          <div className="muted">
            {card.quote.meta} — {card.quote.commentary}
          </div>
        </blockquote>
      ) : null}

      {card.performanceReview ? (
        <div style={{ margin: "12px 0" }}>
          <div className="muted" style={{ marginBottom: 8 }}>
            Reviewer: <strong>{card.performanceReview.reviewer}</strong> · Reviewee:{" "}
            {card.performanceReview.reviewee} · Period: {card.performanceReview.period}
          </div>
          <h4>Strengths</h4>
          <ul>
            {card.performanceReview.strengths.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          <h4>Areas for Improvement</h4>
          <ul>
            {card.performanceReview.improvements.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
          <p>
            <strong>Verdict:</strong> {card.performanceReview.verdictTitle}{" "}
            {card.performanceReview.verdictBody}
          </p>
        </div>
      ) : null}

      {card.bento ? (
        <div style={{ margin: "12px 0" }}>
          <div className="grid-4" style={{ marginBottom: 14 }}>
            {card.bento.tiles.map((tile) => (
              <div key={tile.label} className="card" style={{ marginBottom: 0, padding: 12 }}>
                <div className="kicker">{tile.label}</div>
                <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>{tile.value}</div>
              </div>
            ))}
          </div>

          <div className="row" style={{ marginBottom: 10 }}>
            <span className="pill">
              <strong>AGI Verdict:</strong> {card.bento.agiVerdict.title}
            </span>
            {card.bento.percentileText ? (
              <span className="pill">
                <strong>Global Rank:</strong> {card.bento.percentileText}
              </span>
            ) : null}
          </div>

          {card.bento.harnesses.length > 0 ? (
            <div className="row" style={{ marginBottom: 10 }}>
              {card.bento.harnesses.map((h) => (
                <span key={h.id} className="pill">
                  {h.name} {h.pct}%
                </span>
              ))}
            </div>
          ) : null}

          <div className="row" style={{ marginBottom: 10 }}>
            {card.bento.badges.map((b) => (
              <span key={b.id} className="pill">
                <strong>{b.title}</strong> ({b.receipt})
              </span>
            ))}
          </div>

          {card.bento.miniQuote ? (
            <p className="muted" style={{ fontStyle: "italic" }}>
              Exhibit A: “{card.bento.miniQuote}”
            </p>
          ) : null}
        </div>
      ) : null}

      {!card.performanceReview && card.bullets.length > 0 ? (
        <ul style={{ paddingLeft: 20 }}>
          {card.bullets.map((b) => (
            <li key={b} style={{ marginBottom: 6 }}>
              {b}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function RecapStoryClient({
  initialRecap,
  shareOrigin,
}: {
  initialRecap: HydratedRecapResponse;
  shareOrigin: string;
}) {
  const router = useRouter();
  const [recap, setRecap] = useState<HydratedRecapResponse>(initialRecap);
  const [step, setStep] = useState(0);
  const [showAll, setShowAll] = useState(false);

  // Ephemeral owner token state (stripped from URL hash on mount)
  const [manageToken, setManageToken] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<"unlisted" | "public">(initialRecap.visibility);
  const [displayName, setDisplayName] = useState(initialRecap.display.displayName ?? "");
  const [promoLinks, setPromoLinks] = useState<PromoLink[]>(initialRecap.display.promoLinks ?? []);
  const [newPlatform, setNewPlatform] = useState<PromoPlatform>("x");
  const [newUrl, setNewUrl] = useState("");
  const [ownerMsg, setOwnerMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [reportState, setReportState] = useState<"idle" | "done" | "error">("idle");

  const deck = useMemo(
    () => buildRecapDeck(recap.payload, recap.display, recap.percentiles),
    [recap],
  );

  // Strip #manage=<token> immediately into sessionStorage so address bar copy never leaks it
  useEffect(() => {
    const storageKey = `ar_manage_${recap.slug}`;
    const hash = window.location.hash;
    const match = hash.match(/manage=([a-fA-F0-9]+)/);
    if (match?.[1]) {
      const tok = match[1];
      try {
        window.sessionStorage.setItem(storageKey, tok);
      } catch {
        // ignore storage errors
      }
      setManageToken(tok);
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    } else {
      try {
        const stored = window.sessionStorage.getItem(storageKey);
        if (stored) setManageToken(stored);
      } catch {
        // ignore
      }
    }
  }, [recap.slug]);

  // Keyboard navigation
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (showAll) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight") setStep((s) => Math.min(deck.length - 1, s + 1));
      if (e.key === "ArrowLeft") setStep((s) => Math.max(0, s - 1));
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deck.length, showAll]);

  const shareUrl = `${shareOrigin}/r/${recap.slug}`;
  const tweetHref = `https://twitter.com/intent/tweet?text=${encodeURIComponent(
    buildShareTweet(recap.payload, shareUrl),
  )}`;

  async function copyShareLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore
    }
  }

  function addPromoLink() {
    const trimmed = newUrl.trim();
    if (!isValidPromoUrl(trimmed)) {
      setOwnerMsg("Promo link must be a valid https:// URL.");
      return;
    }
    if (promoLinks.length >= 5) {
      setOwnerMsg("Maximum 5 promo links allowed.");
      return;
    }
    setPromoLinks([...promoLinks, { platform: newPlatform, url: trimmed }]);
    setNewUrl("");
    setOwnerMsg("");
  }

  function removePromoLink(idx: number) {
    setPromoLinks(promoLinks.filter((_, i) => i !== idx));
  }

  async function saveOwnerChanges() {
    if (!manageToken) return;
    if (visibility === "public" && !displayName.trim()) {
      setOwnerMsg("Display name is required to list on Public Gallery.");
      return;
    }
    setSaving(true);
    setOwnerMsg("");
    try {
      const res = await fetch(`/api/recaps/${recap.slug}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${manageToken}`,
        },
        body: JSON.stringify({
          visibility,
          displayName: displayName.trim() || null,
          promoLinks,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as HydratedRecapResponse & {
        error?: string;
        manageToken?: string;
      };
      if (!res.ok) {
        setOwnerMsg(data.error || "Failed to save changes.");
        return;
      }
      const previousSlug = recap.slug;
      setRecap(data);
      setVisibility(data.visibility);

      if (data.slug && data.slug !== previousSlug) {
        const nextToken = data.manageToken || manageToken;
        try {
          window.sessionStorage.removeItem(`ar_manage_${previousSlug}`);
          if (nextToken) {
            window.sessionStorage.setItem(`ar_manage_${data.slug}`, nextToken);
          }
        } catch {
          // ignore storage errors
        }
        if (nextToken) {
          setManageToken(nextToken);
        }
        setOwnerMsg("Saved. Updating URL...");
        router.replace(`/r/${data.slug}`);
      } else {
        setOwnerMsg("Saved.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!manageToken) return;
    if (!window.confirm("Permanently delete this Recap? This cannot be undone.")) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/recaps/${recap.slug}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${manageToken}` },
      });
      if (res.ok) {
        try {
          window.sessionStorage.removeItem(`ar_manage_${recap.slug}`);
        } catch {
          // ignore
        }
        router.push("/");
      } else {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setOwnerMsg(d.error || "Delete failed.");
      }
    } finally {
      setDeleting(false);
    }
  }

  async function handleReport() {
    const res = await fetch(`/api/recaps/${recap.slug}/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "User reported from recap page" }),
    });
    setReportState(res.ok ? "done" : "error");
  }

  const currentCard = deck[step] ?? deck[0];

  return (
    <div>
      {/* Identity Header */}
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 14 }}>
        <div className="row">
          {recap.display.githubVerified && recap.display.githubAvatarUrl ? (
            <img
              src={recap.display.githubAvatarUrl}
              alt=""
              width={28}
              height={28}
              style={{ borderRadius: "50%" }}
            />
          ) : null}
          <strong>{recap.display.displayName || `${recap.payload.year} Developer`}</strong>
          {recap.display.githubVerified ? (
            <span className="verified-badge">✓ Verified GitHub (@{recap.display.githubUsername})</span>
          ) : null}
          <span className="pill">{recap.visibility}</span>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setShowAll((v) => !v)}
        >
          {showAll ? "Slide Mode" : `View All ${deck.length} Cards`}
        </button>
      </div>

      {/* Ephemeral Owner Control Bar */}
      {manageToken ? (
        <div className="card" style={{ borderColor: "#111" }}>
          <div className="kicker">Owner Controls (Only visible in your browser session)</div>
          <div className="row" style={{ marginTop: 10 }}>
            <label className="row" style={{ gap: 6 }}>
              <input
                type="checkbox"
                checked={visibility === "public"}
                onChange={(e) => setVisibility(e.target.checked ? "public" : "unlisted")}
              />
              <span>Feature on Public Gallery & Leaderboards</span>
            </label>
          </div>

          <div className="row" style={{ marginTop: 10 }}>
            <input
              type="text"
              className="input"
              maxLength={40}
              placeholder="Display name (mandatory for public)"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              style={{ minWidth: 240 }}
            />
            {!recap.display.githubVerified ? (
              <a
                className="btn btn-secondary"
                href={`/api/auth/github/start?slug=${encodeURIComponent(recap.slug)}&token=${encodeURIComponent(manageToken)}`}
              >
                Verify with GitHub (Optional ✓)
              </a>
            ) : (
              <span className="verified-badge">✓ GitHub Verified</span>
            )}
          </div>

          {/* Optional Promo Links Editor */}
          <div style={{ marginTop: 12 }}>
            <div className="muted" style={{ marginBottom: 6 }}>
              Optional Promo Links (up to 5, https:// only):
            </div>
            {promoLinks.length > 0 ? (
              <div className="row" style={{ marginBottom: 8 }}>
                {promoLinks.map((pl, idx) => (
                  <span key={`${pl.platform}-${idx}`} className="pill">
                    {PLATFORM_LABELS[pl.platform]}: {pl.url}{" "}
                    <button
                      type="button"
                      onClick={() => removePromoLink(idx)}
                      style={{ marginLeft: 4, cursor: "pointer" }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
            {promoLinks.length < 5 ? (
              <div className="row">
                <select
                  className="select"
                  value={newPlatform}
                  onChange={(e) => setNewPlatform(e.target.value as PromoPlatform)}
                >
                  {PROMO_PLATFORMS.map((pl) => (
                    <option key={pl} value={pl}>
                      {PLATFORM_LABELS[pl]}
                    </option>
                  ))}
                </select>
                <input
                  type="url"
                  className="input"
                  placeholder="https://x.com/you"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  style={{ minWidth: 220 }}
                />
                <button type="button" className="btn btn-secondary" onClick={addPromoLink}>
                  Add Link
                </button>
              </div>
            ) : null}
          </div>

          <div className="row" style={{ marginTop: 14, justifyContent: "space-between" }}>
            <div className="row">
              <button type="button" className="btn" disabled={saving} onClick={saveOwnerChanges}>
                {saving ? "Saving..." : "Save Changes"}
              </button>
              {ownerMsg ? <span className="muted">{ownerMsg}</span> : null}
            </div>
            <button
              type="button"
              className="btn btn-danger"
              disabled={deleting}
              onClick={handleDelete}
            >
              {deleting ? "Deleting..." : "Delete my Recap"}
            </button>
          </div>
        </div>
      ) : null}

      {/* Story Deck */}
      {showAll ? (
        <div>
          {deck.map((card, idx) => (
            <section key={card.id} className="card">
              <div className="muted" style={{ marginBottom: 4 }}>
                Card {idx + 1} / {deck.length}
              </div>
              {renderCardBody(card)}
            </section>
          ))}
        </div>
      ) : (
        <section className="card">
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
            <span className="muted">
              Card {step + 1} of {deck.length}
            </span>
            <div className="row">
              {deck.map((c, idx) => (
                <button
                  key={c.id}
                  type="button"
                  className={`btn ${idx === step ? "" : "btn-secondary"}`}
                  style={{ padding: "4px 9px", fontSize: 12 }}
                  onClick={() => setStep(idx)}
                >
                  {idx + 1}
                </button>
              ))}
            </div>
          </div>

          {currentCard ? renderCardBody(currentCard) : null}

          <div className="row" style={{ justifyContent: "space-between", marginTop: 18 }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
            >
              ← Previous
            </button>
            <button
              type="button"
              className="btn"
              disabled={step === deck.length - 1}
              onClick={() => setStep((s) => Math.min(deck.length - 1, s + 1))}
            >
              Next →
            </button>
          </div>
        </section>
      )}

      {/* Share & Export Actions */}
      <div className="card">
        <div className="kicker" style={{ marginBottom: 10 }}>
          Share & Export
        </div>
        <div className="row">
          <a href={tweetHref} target="_blank" rel="noopener noreferrer" className="btn">
            Share on X
          </a>
          <button type="button" className="btn btn-secondary" onClick={copyShareLink}>
            {copiedLink ? "Link Copied" : "Copy Link"}
          </button>
          <a
            href={`/api/og/${recap.slug}?format=landscape&download=1`}
            className="btn btn-secondary"
          >
            Download 1200×630 PNG
          </a>
          <a
            href={`/api/og/${recap.slug}?format=story&download=1`}
            className="btn btn-secondary"
          >
            Download 1080×1350 Story PNG
          </a>
          {recap.visibility === "public" ? (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={reportState === "done"}
              onClick={handleReport}
            >
              {reportState === "done" ? "Reported" : "Report"}
            </button>
          ) : null}
        </div>

        {/* User Promo Links */}
        {recap.display.promoLinks.length > 0 ? (
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid #eee" }}>
            <span className="muted" style={{ marginRight: 10 }}>
              Links from {recap.display.displayName || "this builder"}:
            </span>
            {recap.display.promoLinks.map((pl, idx) => (
              <a
                key={`${pl.platform}-${idx}`}
                href={pl.url}
                target="_blank"
                rel="noopener noreferrer nofollow ugc"
                className="pill"
                style={{ marginRight: 6, textDecoration: "none" }}
              >
                {PLATFORM_LABELS[pl.platform] ?? pl.platform} ↗
              </a>
            ))}
          </div>
        ) : null}
      </div>

      {/* Footer CTA */}
      <div className="card">
        <strong>Try it yourself:</strong> <code>npx agentrecap-cli</code> (100% local scan, zero raw logs uploaded)
      </div>

      <WaitlistForm sourceSlug={recap.slug} />
    </div>
  );
}
