CREATE SCHEMA IF NOT EXISTS app;
REVOKE ALL ON SCHEMA app FROM PUBLIC;
CREATE TABLE IF NOT EXISTS app.users (id bigserial PRIMARY KEY, username text UNIQUE NOT NULL, password_hash text NOT NULL);
CREATE TABLE IF NOT EXISTS app.sessions (token_hash text PRIMARY KEY, user_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE, expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS app.projects (user_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE, name text NOT NULL, data jsonb NOT NULL, version integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, name));
-- ช่องปักหมุดงาน: ฐานข้อมูลเดิมรันเฉพาะบรรทัดนี้ได้ (รันซ้ำได้)
ALTER TABLE app.projects ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false;
CREATE ROLE bi_app NOLOGIN;
GRANT USAGE ON SCHEMA app TO bi_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA app TO bi_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA app TO bi_app;
