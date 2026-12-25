-- Namuun independent application TOTP (additive; existing D1 booking data unchanged).
-- Apply only to Namuun isolated database. MFA_MASTER_SECRET is a Worker secret, never SQL.
CREATE TABLE IF NOT EXISTS mfa_factors (
 profile_id TEXT PRIMARY KEY REFERENCES profiles(id),
 firebase_uid TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN('pending','active')),
 iv_b64 TEXT NOT NULL,
 ciphertext_b64 TEXT NOT NULL,
 created_at_ms INTEGER NOT NULL,
 confirmed_at_ms INTEGER,
 last_step INTEGER NOT NULL DEFAULT -1,
 attempt_window_ms INTEGER NOT NULL DEFAULT 0,
 attempt_count INTEGER NOT NULL DEFAULT 0 CHECK(attempt_count>=0),
 CHECK(length(iv_b64)=16 AND length(ciphertext_b64)>20)
);
CREATE TABLE IF NOT EXISTS mfa_sessions (
 session_hash TEXT PRIMARY KEY CHECK(length(session_hash)=64),
 profile_id TEXT NOT NULL REFERENCES profiles(id),
 firebase_uid TEXT NOT NULL,
 auth_time INTEGER NOT NULL,
 issued_at_ms INTEGER NOT NULL,
 expires_at_ms INTEGER NOT NULL CHECK(expires_at_ms>issued_at_ms),
 revoked_at_ms INTEGER
);
CREATE INDEX IF NOT EXISTS mfa_sessions_profile ON mfa_sessions(profile_id,expires_at_ms);
CREATE TRIGGER IF NOT EXISTS mfa_revoke_on_staff_disable AFTER UPDATE OF is_active ON profiles
WHEN OLD.is_active=1 AND NEW.is_active=0
BEGIN
 UPDATE mfa_sessions SET revoked_at_ms=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE profile_id=NEW.id AND revoked_at_ms IS NULL;
END;

