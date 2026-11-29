var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// netlify/functions/cron.ts
var cron_exports = {};
__export(cron_exports, {
  config: () => config,
  default: () => handler
});
module.exports = __toCommonJS(cron_exports);

// server/db.ts
var import_web = require("@libsql/client/web");
var import_node_fs = __toESM(require("node:fs"), 1);
var import_node_path = __toESM(require("node:path"), 1);
var remoteUrl = process.env.TURSO_DATABASE_URL?.trim();
var remoteAuthToken = process.env.TURSO_AUTH_TOKEN?.trim();
var dbClientInstance = null;
var dbClientPromise = null;
async function getDbClient() {
  if (dbClientInstance) return dbClientInstance;
  if (!dbClientPromise) {
    dbClientPromise = (async () => {
      if (remoteUrl) {
        dbClientInstance = (0, import_web.createClient)({
          url: remoteUrl,
          authToken: remoteAuthToken || void 0
        });
        return dbClientInstance;
      }
      const { createClient: createNodeClient } = await import("@libsql/client");
      const dataDir = import_node_path.default.resolve(process.cwd(), "data");
      if (!import_node_fs.default.existsSync(dataDir)) {
        import_node_fs.default.mkdirSync(dataDir, { recursive: true });
      }
      const dbPath = import_node_path.default.resolve(dataDir, "koyomi.db");
      dbClientInstance = createNodeClient({
        url: `file:${dbPath}`
      });
      return dbClientInstance;
    })().catch((err) => {
      dbClientPromise = null;
      throw err;
    });
  }
  return dbClientPromise;
}
function isRemoteTurso() {
  return Boolean(remoteUrl);
}
var SCHEMA_STATEMENTS = [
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
  )`
];
var initPromise = null;
async function runSchemaInit() {
  const dbClient = await getDbClient();
  if (!isRemoteTurso()) {
    await dbClient.execute("PRAGMA foreign_keys = ON");
  }
  await dbClient.batch(SCHEMA_STATEMENTS, "write");
  const userColsRes = await dbClient.execute("PRAGMA table_info(users)");
  const hasWorkspaceHash = userColsRes.rows.some((col) => String(col.name) === "workspace_hash");
  if (!hasWorkspaceHash) {
    await dbClient.batch(
      [
        "DELETE FROM sent_notifications",
        "DELETE FROM user_media",
        "DELETE FROM sync_runs",
        "DROP TABLE users",
        SCHEMA_STATEMENTS[0]
      ],
      "write"
    );
  }
  const syncRunColsRes = await dbClient.execute("PRAGMA table_info(sync_runs)");
  const hasSyncWorkspaceHash = syncRunColsRes.rows.some(
    (col) => String(col.name) === "workspace_hash"
  );
  if (!hasSyncWorkspaceHash) {
    await dbClient.execute(`ALTER TABLE sync_runs ADD COLUMN workspace_hash TEXT NOT NULL DEFAULT ''`);
  }
  await dbClient.batch(
    [
      "CREATE INDEX IF NOT EXISTS idx_users_workspace_hash ON users(workspace_hash)",
      "CREATE INDEX IF NOT EXISTS idx_sync_runs_workspace ON sync_runs(workspace_hash)"
    ],
    "write"
  );
}
function initDb() {
  if (!initPromise) {
    initPromise = runSchemaInit().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}
async function dbQueryAll(sql, args = []) {
  await initDb();
  const dbClient = await getDbClient();
  const res = await dbClient.execute({ sql, args });
  return res.rows;
}
async function dbExecute(sql, args = []) {
  await initDb();
  const dbClient = await getDbClient();
  const res = await dbClient.execute({ sql, args });
  return {
    rowsAffected: res.rowsAffected,
    lastInsertRowid: res.lastInsertRowid !== void 0 ? Number(res.lastInsertRowid) : 0
  };
}
async function dbBatch(statements, chunkSize = 200) {
  if (statements.length === 0) return;
  await initDb();
  const dbClient = await getDbClient();
  for (let i = 0; i < statements.length; i += chunkSize) {
    const chunk = statements.slice(i, i + chunkSize);
    await dbClient.batch(chunk, "write");
  }
}
function getShowCacheTtlMinutes() {
  const parsed = Number.parseInt(process.env.SHOW_CACHE_TTL_MINUTES || "60", 10);
  if (!Number.isFinite(parsed) || parsed < 5 || parsed > 1440) {
    return 60;
  }
  return parsed;
}

// server/security.ts
var import_promises = __toESM(require("node:dns/promises"), 1);
var import_node_net = __toESM(require("node:net"), 1);
var DISCORD_ALLOWED_HOSTS = /* @__PURE__ */ new Set([
  "discord.com",
  "discordapp.com",
  "ptb.discord.com",
  "canary.discord.com"
]);
var DISCORD_WEBHOOK_PATH_REGEX = /^\/api\/webhooks\/\d{17,22}\/[a-zA-Z0-9_-]{30,120}$/;
var NTFY_TOPIC_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
function isPrivateOrReservedIp(ip) {
  const ipVersion = import_node_net.default.isIP(ip);
  if (ipVersion === 4) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (ipVersion === 6) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80") || lower.startsWith("::ffff:")) {
      return true;
    }
    return false;
  }
  return true;
}
async function assertPublicDnsHost(hostname) {
  const lower = hostname.toLowerCase();
  if (lower === "localhost" || lower.endsWith(".local") || lower.endsWith(".internal") || import_node_net.default.isIP(lower) !== 0) {
    throw new Error("Webhook host must be a public domain name.");
  }
  let records;
  try {
    records = await import_promises.default.lookup(hostname, { all: true });
  } catch {
    throw new Error(`Could not resolve webhook host "${hostname}".`);
  }
  if (!records.length) {
    throw new Error(`No DNS records found for webhook host "${hostname}".`);
  }
  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error("Webhook target resolves to a restricted network address.");
    }
  }
}
async function validateWebhookConfig(rawType, rawUrl) {
  if (rawType === null || rawType === void 0 || rawType === "") {
    return { webhookType: null, webhookUrl: null };
  }
  if (rawType !== "discord" && rawType !== "ntfy") {
    throw new Error('Webhook type must be either "discord" or "ntfy".');
  }
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return { webhookType: null, webhookUrl: null };
  }
  const trimmed = rawUrl.trim();
  if (rawType === "discord") {
    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error("Discord webhook must be a valid https://discord.com/api/webhooks/... URL.");
    }
    if (parsed.protocol !== "https:") {
      throw new Error("Discord webhook must use HTTPS.");
    }
    const host = parsed.hostname.toLowerCase();
    if (!DISCORD_ALLOWED_HOSTS.has(host)) {
      throw new Error(
        "Discord webhook host must be discord.com, discordapp.com, ptb.discord.com, or canary.discord.com."
      );
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, "");
    if (!DISCORD_WEBHOOK_PATH_REGEX.test(cleanPath)) {
      throw new Error("Discord webhook path does not match /api/webhooks/<id>/<token>.");
    }
    await assertPublicDnsHost(host);
    return {
      webhookType: "discord",
      webhookUrl: `https://${host}${cleanPath}`
    };
  }
  let topic = "";
  if (NTFY_TOPIC_REGEX.test(trimmed)) {
    topic = trimmed;
  } else {
    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error("Enter an ntfy topic name (e.g. my-anime-alerts) or https://ntfy.sh/<topic>.");
    }
    if (parsed.protocol !== "https:" || parsed.hostname.toLowerCase() !== "ntfy.sh") {
      throw new Error("ntfy endpoints must use https://ntfy.sh/<topic>.");
    }
    const cleanPath = parsed.pathname.replace(/^\/+|\/+$/g, "");
    if (!NTFY_TOPIC_REGEX.test(cleanPath)) {
      throw new Error("ntfy topic may only contain letters, numbers, underscores, and hyphens.");
    }
    topic = cleanPath;
  }
  await assertPublicDnsHost("ntfy.sh");
  return {
    webhookType: "ntfy",
    webhookUrl: `https://ntfy.sh/${topic}`
  };
}

// server/anilist.ts
var ANILIST_ENDPOINT = "https://graphql.anilist.co";
var BATCH_SCHEDULES_QUERY = `
  query BatchAiringSchedules($ids: [Int!], $page: Int!) {
    Page(page: $page, perPage: 50) {
      pageInfo {
        hasNextPage
      }
      media(id_in: $ids, type: ANIME) {
        id
        episodes
        status
        nextAiringEpisode {
          episode
          airingAt
        }
        upcomingSchedule: airingSchedule(notYetAired: true, perPage: 50) {
          nodes {
            episode
            airingAt
          }
        }
        airedSchedule: airingSchedule(notYetAired: false, perPage: 50) {
          nodes {
            episode
            airingAt
          }
        }
      }
    }
  }
`;
async function queryAniList(query, variables, attempt = 0) {
  const response = await fetch(ANILIST_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(15e3)
  });
  if (response.status === 429 && attempt < 1) {
    const retryAfter = Number.parseInt(response.headers.get("Retry-After") || "2", 10);
    if (retryAfter > 0 && retryAfter <= 5) {
      await new Promise((resolve) => setTimeout(resolve, retryAfter * 1e3));
      return queryAniList(query, variables, attempt + 1);
    }
    throw new Error("AniList rate limit reached. Please retry in a minute.");
  }
  let json;
  try {
    json = await response.json();
  } catch {
    throw new Error(`AniList returned an unexpected response (HTTP ${response.status}).`);
  }
  if (!response.ok || json.errors && json.errors.length > 0) {
    const firstErr = json.errors?.[0];
    if (response.status === 403 || firstErr?.status === 403) {
      throw new Error("This AniList user's profile or anime list is private.");
    }
    if (response.status === 404 || firstErr?.status === 404) {
      throw new Error("AniList user not found or their anime list is set to private.");
    }
    throw new Error(firstErr?.message || `AniList API error (HTTP ${response.status}).`);
  }
  if (!json.data) {
    throw new Error("AniList returned an empty response payload.");
  }
  return json.data;
}
var INSERT_SHOW_EPISODE_SQL = `
  INSERT OR REPLACE INTO airing_episodes (media_id, episode, airing_at)
  VALUES (?, ?, ?)
`;
var MARK_SCHEDULE_FETCHED_SQL = `
  UPDATE media_cache
  SET episodes = COALESCE(?, episodes),
      status = COALESCE(?, status),
      schedule_fetched_at = ?
  WHERE media_id = ?
`;
async function refreshStaleSharedShows(limit = 50) {
  const nowSec = Math.floor(Date.now() / 1e3);
  const ttlSeconds = getShowCacheTtlMinutes() * 60;
  const staleBefore = nowSec - ttlSeconds;
  const rows = await dbQueryAll(
    `
      SELECT DISTINCT mc.media_id
      FROM media_cache mc
      INNER JOIN user_media um ON um.media_id = mc.media_id
      WHERE (mc.status IN ('RELEASING', 'NOT_YET_RELEASED') OR mc.status IS NULL)
        AND (mc.schedule_fetched_at IS NULL OR mc.schedule_fetched_at < ?)
      ORDER BY COALESCE(mc.schedule_fetched_at, 0) ASC
      LIMIT ?
    `,
    [staleBefore, limit]
  );
  if (rows.length === 0) {
    return { refreshedShows: 0, apiCalls: 0 };
  }
  const ids = rows.map((r) => Number(r.media_id));
  const schedulePayload = await queryAniList(BATCH_SCHEDULES_QUERY, {
    ids,
    page: 1
  });
  let refreshedShows = 0;
  const statements = [];
  for (const media of schedulePayload.Page?.media || []) {
    refreshedShows += 1;
    const episodeMap = /* @__PURE__ */ new Map();
    for (const node of media.airedSchedule?.nodes || []) {
      if (Number.isInteger(node.episode) && Number.isInteger(node.airingAt)) {
        episodeMap.set(node.episode, node.airingAt);
      }
    }
    for (const node of media.upcomingSchedule?.nodes || []) {
      if (Number.isInteger(node.episode) && Number.isInteger(node.airingAt)) {
        episodeMap.set(node.episode, node.airingAt);
      }
    }
    if (media.nextAiringEpisode) {
      episodeMap.set(media.nextAiringEpisode.episode, media.nextAiringEpisode.airingAt);
    }
    statements.push({
      sql: `DELETE FROM airing_episodes WHERE media_id = ?`,
      args: [media.id]
    });
    for (const [ep, airingAt] of episodeMap.entries()) {
      statements.push({
        sql: INSERT_SHOW_EPISODE_SQL,
        args: [media.id, ep, airingAt]
      });
    }
    statements.push({
      sql: MARK_SCHEDULE_FETCHED_SQL,
      args: [media.episodes ?? null, media.status ?? null, nowSec, media.id]
    });
  }
  await dbBatch(statements);
  return { refreshedShows, apiCalls: 1 };
}

// server/notifier.ts
var EVENT_PLANNING_FINALE = "PLANNING_FINALE_READY";
var RECENT_FINALE_LOOKBACK_SECONDS = 7 * 24 * 60 * 60;
function toSafeAsciiHeader(value, fallback) {
  const normalized = value.replace(/[\u2018\u2019\u2032]/g, "'").replace(/[\u201C\u201D\u2033]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...").normalize("NFKD").replace(/[^\x20-\x7E]/g, "").replace(/\s+/g, " ").trim();
  return normalized || fallback;
}
var UPSERT_SENT_NOTIFICATION_SQL = `
  INSERT INTO sent_notifications (
    user_id, media_id, event_type, episode, total_episodes,
    webhook_type, delivery_status, http_status, error_message, sent_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(user_id, media_id, event_type) DO UPDATE SET
    episode = excluded.episode,
    total_episodes = excluded.total_episodes,
    webhook_type = excluded.webhook_type,
    delivery_status = excluded.delivery_status,
    http_status = excluded.http_status,
    error_message = excluded.error_message,
    sent_at = excluded.sent_at
`;
async function dispatchWebhookPayload(params) {
  const validated = await validateWebhookConfig(params.webhookType, params.webhookUrl);
  if (!validated.webhookType || !validated.webhookUrl) {
    return { ok: false, status: null, error: "Webhook configuration is invalid or empty." };
  }
  try {
    let response;
    if (validated.webhookType === "discord") {
      const description = params.isTest ? `Test alert for **${params.username}**. Koyomi will ping this channel whenever a show on your AniList Planning list airs its final episode.` : `Episode **${params.episode} of ${params.totalEpisodes}** has aired. This show from **${params.username}**'s AniList Planning list is now complete and ready to binge.`;
      const embed = {
        title: params.isTest ? `Koyomi Webhook Connected` : `Binge Ready: ${params.title}`,
        description,
        color: 4405450,
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        footer: {
          text: "Koyomi \xB7 AniList Binge-Watcher Feed"
        }
      };
      if (params.siteUrl) {
        embed.url = params.siteUrl;
      }
      if (params.coverUrl) {
        embed.thumbnail = { url: params.coverUrl };
      }
      response = await fetch(validated.webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          username: "Koyomi Alerts",
          embeds: [embed]
        }),
        redirect: "error",
        signal: AbortSignal.timeout(8e3)
      });
    } else {
      const message = params.isTest ? `Test alert for ${params.username}. Koyomi will notify this topic when a Planning show airs its final episode.` : `Episode ${params.episode}/${params.totalEpisodes} has aired. ${params.title} from ${params.username}'s AniList Planning list is ready to binge.`;
      const safeTitleHeader = params.isTest ? "Koyomi Webhook Connected" : toSafeAsciiHeader(`Binge Ready: ${params.title}`, "Binge Ready: Anime Finale");
      const headers = {
        Title: safeTitleHeader,
        Tags: "tv",
        Priority: "default"
      };
      if (params.siteUrl) {
        const safeClick = toSafeAsciiHeader(params.siteUrl, "");
        if (safeClick) {
          headers.Click = safeClick;
        }
      }
      response = await fetch(validated.webhookUrl, {
        method: "POST",
        headers,
        body: message,
        redirect: "error",
        signal: AbortSignal.timeout(8e3)
      });
    }
    if (!response.ok) {
      let detail = "";
      try {
        const text = (await response.text()).slice(0, 200).trim();
        if (text) {
          try {
            const parsed = JSON.parse(text);
            detail = parsed.error || parsed.message || "";
          } catch {
            detail = text;
          }
        }
      } catch {
      }
      if (response.status === 429) {
        const retryAfter = response.headers.get("Retry-After");
        const retryHint = retryAfter ? ` Retry after ${retryAfter}s.` : "";
        return {
          ok: false,
          status: 429,
          error: `Rate limited by ${validated.webhookType === "ntfy" ? "ntfy.sh" : "Discord"} (HTTP 429).${retryHint}${detail ? ` ${detail}` : ""}`
        };
      }
      return {
        ok: false,
        status: response.status,
        error: `Webhook endpoint returned HTTP ${response.status}${detail ? `: ${detail}` : "."}`
      };
    }
    return { ok: true, status: response.status, error: null };
  } catch (err) {
    return {
      ok: false,
      status: null,
      error: err instanceof Error ? err.message : "Failed to deliver webhook request."
    };
  }
}
var CRON_FIELD_REGEX = /^(\*|[0-9,-/]+)$/;
function getCronSchedule() {
  const expr = (process.env.CRON_SCHEDULE || "*/15 * * * *").trim();
  const parts = expr.split(/\s+/);
  if (parts.length === 5 && parts.every((part) => CRON_FIELD_REGEX.test(part))) {
    return expr;
  }
  return "*/15 * * * *";
}
async function runSmartTriggers(options = {}) {
  const nowSec = Math.floor(Date.now() / 1e3);
  const lookbackStart = nowSec - RECENT_FINALE_LOOKBACK_SECONDS;
  const cronSchedule = getCronSchedule();
  const filters = [];
  const queryParams = [nowSec, lookbackStart];
  if (options.userId) {
    filters.push("AND u.id = ?");
    queryParams.push(options.userId);
  }
  if (options.workspaceHash) {
    filters.push("AND u.workspace_hash = ?");
    queryParams.push(options.workspaceHash);
  }
  const extraFiltersSql = filters.join("\n        ");
  const allEligible = await dbQueryAll(
    `
      SELECT
        u.id AS user_id,
        u.username,
        u.webhook_type,
        u.webhook_url,
        mc.media_id,
        mc.title_romaji,
        mc.title_english,
        mc.cover_url,
        mc.site_url,
        mc.episodes,
        ae.episode,
        ae.airing_at
      FROM user_media um
      INNER JOIN users u ON u.id = um.user_id
      INNER JOIN media_cache mc ON mc.media_id = um.media_id
      INNER JOIN airing_episodes ae ON ae.media_id = mc.media_id AND ae.episode = mc.episodes
      WHERE um.list_status = 'PLANNING'
        AND u.webhook_type IS NOT NULL
        AND u.webhook_url IS NOT NULL
        AND mc.episodes IS NOT NULL
        AND mc.episodes > 0
        AND ae.airing_at <= ?
        AND ae.airing_at >= ?
        ${extraFiltersSql}
      ORDER BY ae.airing_at DESC
    `,
    queryParams
  );
  const alreadySentKeys = /* @__PURE__ */ new Set();
  if (allEligible.length > 0) {
    const distinctUserIds = Array.from(new Set(allEligible.map((r) => Number(r.user_id))));
    const placeholders = distinctUserIds.map(() => "?").join(", ");
    const sentRows = await dbQueryAll(
      `
        SELECT user_id, media_id
        FROM sent_notifications
        WHERE event_type = ?
          AND delivery_status = 'sent'
          AND user_id IN (${placeholders})
      `,
      [EVENT_PLANNING_FINALE, ...distinctUserIds]
    );
    for (const s of sentRows) {
      alreadySentKeys.add(`${Number(s.user_id)}:${Number(s.media_id)}`);
    }
  }
  let sentCount = 0;
  let failedCount = 0;
  let skippedDuplicates = 0;
  let dispatchedInRun = 0;
  const rateLimitedUsers = /* @__PURE__ */ new Set();
  for (const row of allEligible) {
    const rowUserId = Number(row.user_id);
    const rowMediaId = Number(row.media_id);
    if (rateLimitedUsers.has(rowUserId)) {
      continue;
    }
    if (alreadySentKeys.has(`${rowUserId}:${rowMediaId}`)) {
      skippedDuplicates += 1;
      continue;
    }
    if (dispatchedInRun > 0) {
      await new Promise((resolve) => setTimeout(resolve, 450));
    }
    dispatchedInRun += 1;
    const title = row.title_english || row.title_romaji;
    const delivery = await dispatchWebhookPayload({
      webhookType: row.webhook_type,
      webhookUrl: row.webhook_url,
      title,
      episode: Number(row.episode),
      totalEpisodes: Number(row.episodes),
      username: row.username,
      coverUrl: row.cover_url,
      siteUrl: row.site_url
    });
    await dbExecute(UPSERT_SENT_NOTIFICATION_SQL, [
      rowUserId,
      rowMediaId,
      EVENT_PLANNING_FINALE,
      Number(row.episode),
      Number(row.episodes),
      row.webhook_type,
      delivery.ok ? "sent" : "failed",
      delivery.status,
      delivery.error,
      nowSec
    ]);
    if (delivery.ok) {
      sentCount += 1;
      alreadySentKeys.add(`${rowUserId}:${rowMediaId}`);
    } else {
      failedCount += 1;
      if (delivery.status === 429) {
        rateLimitedUsers.add(rowUserId);
      }
    }
  }
  return {
    checkedAt: nowSec,
    evaluatedCount: allEligible.length,
    sentCount,
    failedCount,
    skippedDuplicates,
    cronSchedule,
    nextCronRunDescription: "Runs automatically every 15 minutes"
  };
}

// netlify/functions/cron.ts
async function handler() {
  try {
    const refresh = await refreshStaleSharedShows(50);
    console.log(
      `[koyomi-cron] Refreshed ${refresh.refreshedShows} stale shows (${refresh.apiCalls} API calls)`
    );
  } catch (err) {
    console.error("[koyomi-cron] Shared show cache refresh failed:", err);
  }
  try {
    const result = await runSmartTriggers();
    console.log(
      `[koyomi-cron] Triggers checked: evaluated=${result.evaluatedCount}, sent=${result.sentCount}, failed=${result.failedCount}, duplicates_skipped=${result.skippedDuplicates}`
    );
  } catch (err) {
    console.error("[koyomi-cron] Trigger run failed:", err);
  }
}
var config = {
  schedule: "*/15 * * * *"
};
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  config
});
