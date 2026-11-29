import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.resolve(dataDir, 'koyomi.db');
export const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_hash TEXT NOT NULL,
    username TEXT NOT NULL COLLATE NOCASE,
    anilist_id INTEGER,
    avatar_url TEXT,
    calendar_token TEXT NOT NULL,
    webhook_type TEXT CHECK (webhook_type IN ('discord', 'ntfy') OR webhook_type IS NULL),
    webhook_url TEXT,
    include_current INTEGER NOT NULL DEFAULT 1,
    include_planning_finales INTEGER NOT NULL DEFAULT 1,
    include_planning_all INTEGER NOT NULL DEFAULT 0,
    last_synced_at INTEGER,
    created_at INTEGER NOT NULL,
    UNIQUE (workspace_hash, username)
  );

  CREATE TABLE IF NOT EXISTS media_cache (
    media_id INTEGER PRIMARY KEY,
    id_mal INTEGER,
    title_romaji TEXT NOT NULL,
    title_english TEXT,
    cover_url TEXT,
    cover_color TEXT,
    episodes INTEGER,
    status TEXT,
    format TEXT,
    season TEXT,
    season_year INTEGER,
    site_url TEXT,
    schedule_fetched_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS airing_episodes (
    media_id INTEGER NOT NULL REFERENCES media_cache(media_id) ON DELETE CASCADE,
    episode INTEGER NOT NULL,
    airing_at INTEGER NOT NULL,
    PRIMARY KEY (media_id, episode)
  );

  CREATE INDEX IF NOT EXISTS idx_airing_episodes_airing_at ON airing_episodes(airing_at);

  CREATE TABLE IF NOT EXISTS user_media (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    media_id INTEGER NOT NULL REFERENCES media_cache(media_id) ON DELETE CASCADE,
    list_status TEXT NOT NULL CHECK (list_status IN ('CURRENT', 'PLANNING')),
    progress INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, media_id)
  );

  CREATE INDEX IF NOT EXISTS idx_user_media_media_id ON user_media(media_id);
  CREATE INDEX IF NOT EXISTS idx_user_media_user_status ON user_media(user_id, list_status);

  CREATE TABLE IF NOT EXISTS sent_notifications (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    media_id INTEGER NOT NULL REFERENCES media_cache(media_id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,
    episode INTEGER NOT NULL,
    total_episodes INTEGER NOT NULL,
    webhook_type TEXT NOT NULL,
    delivery_status TEXT NOT NULL CHECK (delivery_status IN ('sent', 'failed')),
    http_status INTEGER,
    error_message TEXT,
    sent_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, media_id, event_type)
  );

  CREATE TABLE IF NOT EXISTS sync_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_hash TEXT NOT NULL DEFAULT '',
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    username TEXT NOT NULL,
    shows_total INTEGER NOT NULL,
    cache_hits INTEGER NOT NULL,
    shows_fetched INTEGER NOT NULL,
    api_calls INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
`);

// One-time schema migration for pre-isolation databases:
// Upgrades `users` to include `workspace_hash` + composite UNIQUE(workspace_hash, username)
// and clears pre-isolation unowned user rows while keeping `media_cache` and `airing_episodes` warm.
const userColumns = db.prepare(`PRAGMA table_info(users)`).all() as { name: string }[];
if (!userColumns.some((col) => col.name === 'workspace_hash')) {
  db.pragma('foreign_keys = OFF');
  const migrateTx = db.transaction(() => {
    db.exec(`
      DELETE FROM sent_notifications;
      DELETE FROM user_media;
      DELETE FROM sync_runs;
      DROP TABLE users;

      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        workspace_hash TEXT NOT NULL,
        username TEXT NOT NULL COLLATE NOCASE,
        anilist_id INTEGER,
        avatar_url TEXT,
        calendar_token TEXT NOT NULL,
        webhook_type TEXT CHECK (webhook_type IN ('discord', 'ntfy') OR webhook_type IS NULL),
        webhook_url TEXT,
        include_current INTEGER NOT NULL DEFAULT 1,
        include_planning_finales INTEGER NOT NULL DEFAULT 1,
        include_planning_all INTEGER NOT NULL DEFAULT 0,
        last_synced_at INTEGER,
        created_at INTEGER NOT NULL,
        UNIQUE (workspace_hash, username)
      );
    `);
  });
  migrateTx();
  db.pragma('foreign_keys = ON');
}

const syncRunColumns = db.prepare(`PRAGMA table_info(sync_runs)`).all() as { name: string }[];
if (!syncRunColumns.some((col) => col.name === 'workspace_hash')) {
  db.exec(`ALTER TABLE sync_runs ADD COLUMN workspace_hash TEXT NOT NULL DEFAULT ''`);
}

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_users_workspace_hash ON users(workspace_hash);
  CREATE INDEX IF NOT EXISTS idx_sync_runs_workspace ON sync_runs(workspace_hash);
`);

export interface DbUserRow {
  id: number;
  workspace_hash: string;
  username: string;
  anilist_id: number | null;
  avatar_url: string | null;
  calendar_token: string;
  webhook_type: 'discord' | 'ntfy' | null;
  webhook_url: string | null;
  include_current: number;
  include_planning_finales: number;
  include_planning_all: number;
  last_synced_at: number | null;
  created_at: number;
}

export function getShowCacheTtlMinutes(): number {
  const parsed = Number.parseInt(process.env.SHOW_CACHE_TTL_MINUTES || '60', 10);
  if (!Number.isFinite(parsed) || parsed < 5 || parsed > 1440) {
    return 60;
  }
  return parsed;
}
