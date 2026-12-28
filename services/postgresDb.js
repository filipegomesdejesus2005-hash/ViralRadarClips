const { Pool } = require('pg');

let poolInstance = null;
let schemaReadyPromise = null;

function getDatabaseUrl() {
  return (
    process.env.DATABASE_URL_POOLED?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    ''
  );
}

function isPostgresConfigured() {
  return Boolean(getDatabaseUrl());
}

function getPool() {
  const connStr = getDatabaseUrl();
  if (!connStr) return null;

  if (!poolInstance) {
    const isLocal =
      connStr.includes('localhost') ||
      connStr.includes('127.0.0.1') ||
      connStr.includes('sslmode=disable');

    poolInstance = new Pool({
      connectionString: connStr,
      max: 5,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 8000,
      ssl: isLocal ? false : { rejectUnauthorized: false }
    });

    try {
      const { attachDatabasePool } = require('@vercel/functions');
      if (typeof attachDatabasePool === 'function') {
        attachDatabasePool(poolInstance);
      }
    } catch {
      // @vercel/functions attachDatabasePool opcional fora da Vercel
    }
  }

  return poolInstance;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS social_accounts (
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  id TEXT NOT NULL,
  provider_account_id TEXT NOT NULL,
  handle TEXT NOT NULL,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  access_token_enc TEXT NOT NULL,
  refresh_token_enc TEXT,
  expires_at BIGINT,
  scopes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, provider)
);

CREATE TABLE IF NOT EXISTS publish_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  staged_media_id TEXT NOT NULL,
  clip_title TEXT NOT NULL,
  status TEXT NOT NULL,
  targets_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_publish_jobs_user_created
  ON publish_jobs (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS kick_sessions (
  sid TEXT PRIMARY KEY,
  user_id TEXT,
  session_enc TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS kick_follows (
  owner_key TEXT NOT NULL,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  profile_picture TEXT NOT NULL DEFAULT '',
  broadcaster_user_id BIGINT,
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (owner_key, slug)
);

CREATE TABLE IF NOT EXISTS kick_web_tokens (
  owner_key TEXT PRIMARY KEY,
  token_enc TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS twitch_sessions (
  sid TEXT PRIMARY KEY,
  twitch_user_id TEXT,
  login TEXT,
  display_name TEXT,
  avatar_url TEXT,
  session_enc TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tiktok_analytics_snapshots (
  user_id TEXT NOT NULL,
  provider_account_id TEXT NOT NULL,
  snapshot_date DATE NOT NULL DEFAULT CURRENT_DATE,
  follower_count BIGINT NOT NULL DEFAULT 0,
  following_count BIGINT NOT NULL DEFAULT 0,
  likes_count BIGINT NOT NULL DEFAULT 0,
  video_count BIGINT NOT NULL DEFAULT 0,
  sampled_views BIGINT NOT NULL DEFAULT 0,
  sampled_likes BIGINT NOT NULL DEFAULT 0,
  sampled_comments BIGINT NOT NULL DEFAULT 0,
  sampled_shares BIGINT NOT NULL DEFAULT 0,
  engagement_rate NUMERIC(8,3) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, provider_account_id, snapshot_date)
);

CREATE INDEX IF NOT EXISTS idx_tiktok_snapshots_user_date
  ON tiktok_analytics_snapshots (user_id, provider_account_id, snapshot_date DESC);

CREATE TABLE IF NOT EXISTS user_authored_clips (
  owner_key TEXT NOT NULL,
  platform TEXT NOT NULL,
  clip_id TEXT NOT NULL,
  broadcaster_slug TEXT NOT NULL DEFAULT '',
  clip_created_at TIMESTAMPTZ,
  view_count BIGINT NOT NULL DEFAULT 0,
  clip_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (owner_key, platform, clip_id)
);

CREATE INDEX IF NOT EXISTS idx_user_authored_clips_owner_created
  ON user_authored_clips (owner_key, clip_created_at DESC NULLS LAST);

ALTER TABLE social_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE publish_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE kick_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE kick_follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE kick_web_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE twitch_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE tiktok_analytics_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_authored_clips ENABLE ROW LEVEL SECURITY;
`;

async function ensureSchema() {
  const pool = getPool();
  if (!pool) return false;
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const existing = await pool.query(
        `SELECT to_regclass('public.social_accounts') AS social_accounts,
                to_regclass('public.twitch_sessions') AS twitch_sessions,
                to_regclass('public.tiktok_analytics_snapshots') AS tiktok_snapshots,
                to_regclass('public.user_authored_clips') AS user_authored_clips`
      );
      const row = existing.rows?.[0];
      if (
        row?.social_accounts &&
        row?.twitch_sessions &&
        row?.tiktok_snapshots &&
        row?.user_authored_clips
      ) {
        return true;
      }
      try {
        await pool.query(SCHEMA_SQL);
      } catch (ddlErr) {
        // Roles restritos (ex.: viralradar_app com least-privilege) não possuem CREATE em public.
        // Não deve bloquear SELECT/INSERT/UPDATE nas tabelas já provisionadas via migration.
        if (ddlErr && ddlErr.code === '42501') {
          console.warn(
            'Aviso: role PostgreSQL sem permissão DDL em public (42501); prosseguindo com tabelas existentes.'
          );
          return true;
        }
        throw ddlErr;
      }
      return true;
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

async function dbQuery(text, params = []) {
  const pool = getPool();
  if (!pool) {
    throw new Error('PostgreSQL não configurado (defina DATABASE_URL ou POSTGRES_URL).');
  }
  await ensureSchema();
  return pool.query(text, params);
}

module.exports = {
  getDatabaseUrl,
  isPostgresConfigured,
  getPool,
  ensureSchema,
  dbQuery
};
