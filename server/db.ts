import { createClient as createWebClient, type Client, type InStatement, type InValue } from '@libsql/client/web';
import fs from 'node:fs';
import path from 'node:path';

export type SqlArgs = InValue[];

const remoteUrl = process.env.TURSO_DATABASE_URL?.trim();
const remoteAuthToken = process.env.TURSO_AUTH_TOKEN?.trim();

let dbClientInstance: Client | null = null;
let dbClientPromise: Promise<Client> | null = null;

async function getDbClient(): Promise<Client> {
  if (dbClientInstance) return dbClientInstance;
  if (!dbClientPromise) {
    dbClientPromise = (async () => {
      if (remoteUrl) {
        dbClientInstance = createWebClient({
          url: remoteUrl,
          authToken: remoteAuthToken || undefined,
        });
        return dbClientInstance;
      }

      const { createClient: createNodeClient } = await import('@libsql/client');
      const dataDir = path.resolve(process.cwd(), 'data');
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      const dbPath = path.resolve(dataDir, 'koyomi.db');
      dbClientInstance = createNodeClient({
        url: `file:${dbPath}`,
      });
      return dbClientInstance;
    })().catch((err) => {
      dbClientPromise = null;
      throw err;
    });
  }
  return dbClientPromise;
}

export function isRemoteTurso(): boolean {
  return Boolean(remoteUrl);
}

const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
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
  )`,
  `CREATE TABLE IF NOT EXISTS media_cache (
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
  )`,
  `CREATE TABLE IF NOT EXISTS airing_episodes (
    media_id INTEGER NOT NULL REFERENCES media_cache(media_id) ON DELETE CASCADE,
    episode INTEGER NOT NULL,
    airing_at INTEGER NOT NULL,
    PRIMARY KEY (media_id, episode)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_airing_episodes_airing_at ON airing_episodes(airing_at)`,
  `CREATE TABLE IF NOT EXISTS user_media (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    media_id INTEGER NOT NULL REFERENCES media_cache(media_id) ON DELETE CASCADE,
    list_status TEXT NOT NULL CHECK (list_status IN ('CURRENT', 'PLANNING')),
    progress INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, media_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_user_media_media_id ON user_media(media_id)`,
  `CREATE INDEX IF NOT EXISTS idx_user_media_user_status ON user_media(user_id, list_status)`,
  `CREATE TABLE IF NOT EXISTS sent_notifications (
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
  )`,
  `CREATE TABLE IF NOT EXISTS sync_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_hash TEXT NOT NULL DEFAULT '',
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    username TEXT NOT NULL,
    shows_total INTEGER NOT NULL,
    cache_hits INTEGER NOT NULL,
    shows_fetched INTEGER NOT NULL,
    api_calls INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  )`,
];

let initPromise: Promise<void> | null = null;

async function runSchemaInit(): Promise<void> {
  const dbClient = await getDbClient();
  if (!isRemoteTurso()) {
    await dbClient.execute('PRAGMA foreign_keys = ON');
  }

  await dbClient.batch(SCHEMA_STATEMENTS, 'write');

  // Legacy one-time migration check for pre-isolation SQLite files
  const userColsRes = await dbClient.execute('PRAGMA table_info(users)');
  const hasWorkspaceHash = userColsRes.rows.some((col) => String(col.name) === 'workspace_hash');
  if (!hasWorkspaceHash) {
    await dbClient.batch(
      [
        'DELETE FROM sent_notifications',
        'DELETE FROM user_media',
        'DELETE FROM sync_runs',
        'DROP TABLE users',
        SCHEMA_STATEMENTS[0],
      ],
      'write'
    );
  }

  const syncRunColsRes = await dbClient.execute('PRAGMA table_info(sync_runs)');
  const hasSyncWorkspaceHash = syncRunColsRes.rows.some(
    (col) => String(col.name) === 'workspace_hash'
  );
  if (!hasSyncWorkspaceHash) {
    await dbClient.execute(`ALTER TABLE sync_runs ADD COLUMN workspace_hash TEXT NOT NULL DEFAULT ''`);
  }

  await dbClient.batch(
    [
      'CREATE INDEX IF NOT EXISTS idx_users_workspace_hash ON users(workspace_hash)',
      'CREATE INDEX IF NOT EXISTS idx_sync_runs_workspace ON sync_runs(workspace_hash)',
    ],
    'write'
  );
}

export function initDb(): Promise<void> {
  if (!initPromise) {
    initPromise = runSchemaInit().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export async function dbQueryAll<T>(sql: string, args: SqlArgs = []): Promise<T[]> {
  await initDb();
  const dbClient = await getDbClient();
  const res = await dbClient.execute({ sql, args });
  return res.rows as unknown as T[];
}

export async function dbQueryOne<T>(sql: string, args: SqlArgs = []): Promise<T | undefined> {
  await initDb();
  const dbClient = await getDbClient();
  const res = await dbClient.execute({ sql, args });
  return (res.rows[0] as unknown as T) ?? undefined;
}

export async function dbExecute(
  sql: string,
  args: SqlArgs = []
): Promise<{ rowsAffected: number; lastInsertRowid: number }> {
  await initDb();
  const dbClient = await getDbClient();
  const res = await dbClient.execute({ sql, args });
  return {
    rowsAffected: res.rowsAffected,
    lastInsertRowid: res.lastInsertRowid !== undefined ? Number(res.lastInsertRowid) : 0,
  };
}

export async function dbBatch(statements: InStatement[], chunkSize = 200): Promise<void> {
  if (statements.length === 0) return;
  await initDb();
  const dbClient = await getDbClient();
  for (let i = 0; i < statements.length; i += chunkSize) {
    const chunk = statements.slice(i, i + chunkSize);
    await dbClient.batch(chunk, 'write');
  }
}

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
