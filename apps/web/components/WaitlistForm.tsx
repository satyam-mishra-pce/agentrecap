"use client";

import { useState, type FormEvent } from "react";

export function WaitlistForm({ sourceSlug }: { sourceSlug?: string }) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setStatus("loading");
    setErrorMsg("");
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), sourceSlug }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setStatus("error");
        setErrorMsg(data.error || "Could not join waitlist.");
        return;
      }
      setStatus("done");
      setEmail("");
    } catch {
      setStatus("error");
      setErrorMsg("Network error.");
    }
  }

  return (
    <div className="card">
      <div className="kicker">Coming Jan 2027 from the maker</div>
      <p style={{ margin: "6px 0 10px" }}>
        <strong>Wakey</strong> — Wake your sleeping MacBook with the lid shut. Join the early waitlist:
      </p>
      {status === "done" ? (
        <p style={{ color: "#16a34a", margin: 0 }}>You&apos;re on the Wakey waitlist.</p>
      ) : (
        <form onSubmit={onSubmit} className="row">
          <input
            type="email"
            required
            className="input"
            placeholder="you@domain.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{ minWidth: 240 }}
          />
          <button type="submit" className="btn" disabled={status === "loading"}>
            {status === "loading" ? "Joining..." : "Join Waitlist"}
          </button>
          {errorMsg ? <span style={{ color: "#b91c1c", fontSize: 13 }}>{errorMsg}</span> : null}
        </form>
      )}
    </div>
  );
}
