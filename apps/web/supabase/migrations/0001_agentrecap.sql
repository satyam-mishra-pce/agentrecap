-- AgentRecap 2026 Schema (Supabase support tables alongside Bluesky PDS canonical storage)
-- All tables enable RLS with zero public client policies (server-side service_role only).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Single-row-per-year global counters for instant homepage pulse & cheap percentiles
CREATE TABLE IF NOT EXISTS agentrecap_global_stats (
  year            SMALLINT PRIMARY KEY,
  total_recaps    BIGINT NOT NULL DEFAULT 0,
  public_recaps   BIGINT NOT NULL DEFAULT 0,
  total_prompts   BIGINT NOT NULL DEFAULT 0,
  total_sessions  BIGINT NOT NULL DEFAULT 0,
  total_tokens    BIGINT NOT NULL DEFAULT 0,
  total_curses    BIGINT NOT NULL DEFAULT 0,
  total_polite    BIGINT NOT NULL DEFAULT 0,
  harness_totals  JSONB NOT NULL DEFAULT '{}'::jsonb,
  token_buckets   JSONB NOT NULL DEFAULT '{}'::jsonb,
  curse_buckets   JSONB NOT NULL DEFAULT '{}'::jsonb,
  prompt_buckets  JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO agentrecap_global_stats (year)
VALUES (2026)
ON CONFLICT (year) DO NOTHING;

-- 2. Lightweight IP rate limiting with active stale-row pruning
CREATE TABLE IF NOT EXISTS agentrecap_rate_limits (
  key         TEXT PRIMARY KEY,
  count       INT NOT NULL DEFAULT 1,
  expires_at  TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ar_rate_limits_expires
  ON agentrecap_rate_limits (expires_at);

-- 3. Deduplicated abuse reports per (slug, ip_hash)
CREATE TABLE IF NOT EXISTS agentrecap_recap_reports (
  slug        TEXT NOT NULL,
  ip_hash     TEXT NOT NULL,
  reason      TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (slug, ip_hash)
);

CREATE INDEX IF NOT EXISTS idx_ar_recap_reports_slug
  ON agentrecap_recap_reports (slug);

-- 4. Single-row ATProto write session cache (reused across serverless cold starts)
CREATE TABLE IF NOT EXISTS agentrecap_atproto_session (
  id           TEXT PRIMARY KEY DEFAULT 'primary',
  did          TEXT NOT NULL,
  handle       TEXT NOT NULL,
  access_jwt   TEXT NOT NULL,
  refresh_jwt  TEXT NOT NULL,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Subtle cross-promo waitlist for Wakey (Jan 2027 launch) — PII stays private in Postgres
CREATE TABLE IF NOT EXISTS agentrecap_waitlist_signups (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email       TEXT UNIQUE NOT NULL,
  source_slug TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS on all tables (zero public policies -> strictly service_role only)
ALTER TABLE agentrecap_global_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE agentrecap_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE agentrecap_recap_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE agentrecap_atproto_session ENABLE ROW LEVEL SECURITY;
ALTER TABLE agentrecap_waitlist_signups ENABLE ROW LEVEL SECURITY;

-- Atomic rate-limit checker with active stale-row pruning (up to 200 rows/call)
CREATE OR REPLACE FUNCTION agentrecap_check_rate_limit(
  p_key TEXT,
  p_limit INT,
  p_window_seconds INT
)
RETURNS TABLE(allowed BOOLEAN, current_count INT)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_count INT;
BEGIN
  -- Actively prune up to 200 expired rows across the table using idx_ar_rate_limits_expires
  DELETE FROM agentrecap_rate_limits
  WHERE ctid IN (
    SELECT ctid FROM agentrecap_rate_limits
    WHERE expires_at <= NOW()
    LIMIT 200
  );

  -- Also ensure the current key is expired-pruned even if >200 stale rows existed
  DELETE FROM agentrecap_rate_limits
  WHERE key = p_key AND expires_at <= NOW();

  INSERT INTO agentrecap_rate_limits (key, count, expires_at)
  VALUES (p_key, 1, NOW() + make_interval(secs => p_window_seconds))
  ON CONFLICT (key) DO UPDATE
    SET count = agentrecap_rate_limits.count + 1
  RETURNING agentrecap_rate_limits.count INTO v_count;

  RETURN QUERY SELECT (v_count <= p_limit), v_count;
END;
$$;

-- Atomic global stats updater
CREATE OR REPLACE FUNCTION agentrecap_record_recap_stats(
  p_year SMALLINT,
  p_is_public BOOLEAN,
  p_prompts BIGINT,
  p_sessions BIGINT,
  p_tokens BIGINT,
  p_curses BIGINT,
  p_polite BIGINT,
  p_harness_ids TEXT[],
  p_token_bucket TEXT,
  p_curse_bucket TEXT,
  p_prompt_bucket TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_harness TEXT;
  v_ht JSONB;
  v_tb JSONB;
  v_cb JSONB;
  v_pb JSONB;
BEGIN
  INSERT INTO agentrecap_global_stats (year)
  VALUES (p_year)
  ON CONFLICT (year) DO NOTHING;

  SELECT harness_totals, token_buckets, curse_buckets, prompt_buckets
  INTO v_ht, v_tb, v_cb, v_pb
  FROM agentrecap_global_stats
  WHERE year = p_year
  FOR UPDATE;

  IF p_harness_ids IS NOT NULL THEN
    FOREACH v_harness IN ARRAY p_harness_ids LOOP
      v_ht := jsonb_set(
        v_ht,
        ARRAY[v_harness],
        to_jsonb(COALESCE((v_ht ->> v_harness)::BIGINT, 0) + 1),
        TRUE
      );
    END LOOP;
  END IF;

  v_tb := jsonb_set(v_tb, ARRAY[p_token_bucket], to_jsonb(COALESCE((v_tb ->> p_token_bucket)::BIGINT, 0) + 1), TRUE);
  v_cb := jsonb_set(v_cb, ARRAY[p_curse_bucket], to_jsonb(COALESCE((v_cb ->> p_curse_bucket)::BIGINT, 0) + 1), TRUE);
  v_pb := jsonb_set(v_pb, ARRAY[p_prompt_bucket], to_jsonb(COALESCE((v_pb ->> p_prompt_bucket)::BIGINT, 0) + 1), TRUE);

  UPDATE agentrecap_global_stats
  SET
    total_recaps = total_recaps + 1,
    public_recaps = public_recaps + CASE WHEN p_is_public THEN 1 ELSE 0 END,
    total_prompts = total_prompts + GREATEST(0, p_prompts),
    total_sessions = total_sessions + GREATEST(0, p_sessions),
    total_tokens = total_tokens + GREATEST(0, p_tokens),
    total_curses = total_curses + GREATEST(0, p_curses),
    total_polite = total_polite + GREATEST(0, p_polite),
    harness_totals = v_ht,
    token_buckets = v_tb,
    curse_buckets = v_cb,
    prompt_buckets = v_pb,
    updated_at = NOW()
  WHERE year = p_year;
END;
$$;
