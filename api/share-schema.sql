-- Additive migration for Mini BI's application database. Run as database owner.
-- The query-only BI reader must never be granted access to this private schema.
CREATE TABLE IF NOT EXISTS app.presentation_shares (
  id text PRIMARY KEY,
  owner_id text NOT NULL,
  title text NOT NULL,
  snapshot jsonb,
  requires_password boolean NOT NULL DEFAULT false,
  password_salt text,
  password_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  failed_attempts integer NOT NULL DEFAULT 0,
  attempt_started_at timestamptz,
  locked_until timestamptz
);
CREATE INDEX IF NOT EXISTS presentation_shares_owner_idx ON app.presentation_shares(owner_id,created_at DESC);
GRANT SELECT, INSERT, UPDATE ON app.presentation_shares TO bi_app;
