import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { syncUserFromAniList } from './server/anilist.ts';
import { buildUserCalendarFeed } from './server/calendar.ts';
import { db, DbUserRow, getShowCacheTtlMinutes } from './server/db.ts';
import {
  EVENT_PLANNING_FINALE,
  getCronSchedule,
  runSmartTriggers,
  sendTestWebhookForUser,
  startCronScheduler,
} from './server/notifier.ts';
import {
  generateCalendarToken,
  maskWebhookUrl,
  parsePositiveInt,
  validateAniListUsername,
  validateWebhookConfig,
  verifyCalendarToken,
} from './server/security.ts';
import type {
  BingeCandidate,
  CacheOverview,
  CachedShowRecord,
  ScheduleEpisodeItem,
  SentNotificationRecord,
  UserProfile,
} from './src/types.ts';

function serializeUser(row: DbUserRow): UserProfile {
  const counts = db
    .prepare(
      `
      SELECT
        SUM(CASE WHEN list_status = 'CURRENT' THEN 1 ELSE 0 END) AS current_count,
        SUM(CASE WHEN list_status = 'PLANNING' THEN 1 ELSE 0 END) AS planning_count
      FROM user_media
      WHERE user_id = ?
    `
    )
    .get(row.id) as { current_count: number | null; planning_count: number | null };

  return {
    id: row.id,
    username: row.username,
    anilistId: row.anilist_id,
    avatarUrl: row.avatar_url,
    calendarToken: row.calendar_token,
    webhookType: row.webhook_type,
    webhookMaskedUrl: maskWebhookUrl(row.webhook_type, row.webhook_url),
    hasWebhook: Boolean(row.webhook_type && row.webhook_url),
    includeCurrent: Boolean(row.include_current),
    includePlanningFinales: Boolean(row.include_planning_finales),
    includePlanningAll: Boolean(row.include_planning_all),
    lastSyncedAt: row.last_synced_at,
    createdAt: row.created_at,
    currentCount: counts?.current_count ?? 0,
    planningCount: counts?.planning_count ?? 0,
  };
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '100kb' }));

  // Start background 15-minute cron scheduler for smart finale triggers
  startCronScheduler();

  // ---------------------------------------------------------------------------
  // Public iCalendar (.ics) subscription endpoint
  // GET /cal/:username.ics?token=...
  // ---------------------------------------------------------------------------
  app.get('/cal/:filename', (req: Request, res: Response) => {
    const rawFilename = String(req.params.filename || '');
    if (!rawFilename.toLowerCase().endsWith('.ics')) {
      res.status(404).type('text/plain').send('Calendar feed not found.');
      return;
    }

    const rawUsername = rawFilename.slice(0, -4);
    let username: string;
    try {
      username = validateAniListUsername(rawUsername);
    } catch {
      res.status(400).type('text/plain').send('Invalid username in calendar feed URL.');
      return;
    }

    const user = db
      .prepare(`SELECT * FROM users WHERE username = ? COLLATE NOCASE`)
      .get(username) as DbUserRow | undefined;

    if (!user) {
      res.status(404).type('text/plain').send('Calendar feed not found.');
      return;
    }

    const providedToken = typeof req.query.token === 'string' ? req.query.token : '';
    if (!verifyCalendarToken(providedToken, user.calendar_token)) {
      res.status(401).type('text/plain').send('Invalid or missing calendar feed token.');
      return;
    }

    const { icsContent } = buildUserCalendarFeed(user);
    const safeFileName = `${user.username.replace(/[^a-zA-Z0-9_-]/g, '_')}.ics`;

    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `inline; filename="${safeFileName}"`);
    res.setHeader('Cache-Control', 'private, max-age=900');
    res.status(200).send(icsContent);
  });

  // ---------------------------------------------------------------------------
  // API Routes
  // ---------------------------------------------------------------------------
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      cronSchedule: getCronSchedule(),
      cacheTtlMinutes: getShowCacheTtlMinutes(),
    });
  });

  // List all tracked AniList users
  app.get('/api/users', (_req: Request, res: Response) => {
    const rows = db
      .prepare(`SELECT * FROM users ORDER BY created_at ASC`)
      .all() as DbUserRow[];
    res.json({
      users: rows.map(serializeUser),
      cronSchedule: getCronSchedule(),
      cacheTtlMinutes: getShowCacheTtlMinutes(),
    });
  });

  // Add a tracked AniList user & perform immediate live sync
  app.post('/api/users', async (req: Request, res: Response) => {
    try {
      const username = validateAniListUsername(req.body?.username);
      const { webhookType, webhookUrl } = await validateWebhookConfig(
        req.body?.webhookType ?? null,
        req.body?.webhookUrl ?? null
      );

      const existing = db
        .prepare(`SELECT * FROM users WHERE username = ? COLLATE NOCASE`)
        .get(username) as DbUserRow | undefined;

      if (existing) {
        const sync = await syncUserFromAniList(existing.id);
        const updated = db
          .prepare(`SELECT * FROM users WHERE id = ?`)
          .get(existing.id) as DbUserRow;
        res.status(200).json({ user: serializeUser(updated), sync, alreadyExisted: true });
        return;
      }

      const nowSec = Math.floor(Date.now() / 1000);
      const token = generateCalendarToken();
      const insert = db
        .prepare(
          `
          INSERT INTO users (username, calendar_token, webhook_type, webhook_url, created_at)
          VALUES (?, ?, ?, ?, ?)
        `
        )
        .run(username, token, webhookType, webhookUrl, nowSec);

      const userId = Number(insert.lastInsertRowid);

      try {
        const sync = await syncUserFromAniList(userId);
        const created = db
          .prepare(`SELECT * FROM users WHERE id = ?`)
          .get(userId) as DbUserRow;
        res.status(201).json({ user: serializeUser(created), sync, alreadyExisted: false });
      } catch (syncErr) {
        // Roll back newly inserted user if AniList lookup fails (e.g., invalid username)
        db.prepare(`DELETE FROM users WHERE id = ?`).run(userId);
        throw syncErr;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to add AniList profile.';
      res.status(400).json({ error: message });
    }
  });

  // Sync a user's CURRENT & PLANNING lists (reusing per-show schedule cache)
  app.post('/api/users/:id/sync', async (req: Request, res: Response) => {
    try {
      const userId = parsePositiveInt(req.params.id, 'user ID');
      const forceRefreshShows = Boolean(req.body?.forceRefreshShows);
      const sync = await syncUserFromAniList(userId, { forceRefreshShows });
      const user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as DbUserRow;
      res.json({ user: serializeUser(user), sync });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to sync AniList profile.';
      res.status(400).json({ error: message });
    }
  });

  // Update calendar feed options & webhook configuration
  app.patch('/api/users/:id/settings', async (req: Request, res: Response) => {
    try {
      const userId = parsePositiveInt(req.params.id, 'user ID');
      const existing = db
        .prepare(`SELECT * FROM users WHERE id = ?`)
        .get(userId) as DbUserRow | undefined;
      if (!existing) {
        res.status(404).json({ error: 'User profile not found.' });
        return;
      }

      const includeCurrent =
        typeof req.body?.includeCurrent === 'boolean'
          ? Number(req.body.includeCurrent)
          : existing.include_current;
      const includePlanningFinales =
        typeof req.body?.includePlanningFinales === 'boolean'
          ? Number(req.body.includePlanningFinales)
          : existing.include_planning_finales;
      const includePlanningAll =
        typeof req.body?.includePlanningAll === 'boolean'
          ? Number(req.body.includePlanningAll)
          : existing.include_planning_all;

      let nextWebhookType = existing.webhook_type;
      let nextWebhookUrl = existing.webhook_url;

      if (req.body?.clearWebhook === true) {
        nextWebhookType = null;
        nextWebhookUrl = null;
      } else if (
        req.body?.webhookType !== undefined ||
        req.body?.webhookUrl !== undefined
      ) {
        const validated = await validateWebhookConfig(
          req.body.webhookType,
          req.body.webhookUrl
        );
        nextWebhookType = validated.webhookType;
        nextWebhookUrl = validated.webhookUrl;
      }

      db.prepare(
        `
        UPDATE users
        SET include_current = ?,
            include_planning_finales = ?,
            include_planning_all = ?,
            webhook_type = ?,
            webhook_url = ?
        WHERE id = ?
      `
      ).run(
        includeCurrent,
        includePlanningFinales,
        includePlanningAll,
        nextWebhookType,
        nextWebhookUrl,
        userId
      );

      const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as DbUserRow;
      res.json({ user: serializeUser(updated) });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save settings.';
      res.status(400).json({ error: message });
    }
  });

  // Rotate secret calendar token
  app.post('/api/users/:id/rotate-token', (req: Request, res: Response) => {
    try {
      const userId = parsePositiveInt(req.params.id, 'user ID');
      const existing = db
        .prepare(`SELECT * FROM users WHERE id = ?`)
        .get(userId) as DbUserRow | undefined;
      if (!existing) {
        res.status(404).json({ error: 'User profile not found.' });
        return;
      }

      const newToken = generateCalendarToken();
      db.prepare(`UPDATE users SET calendar_token = ? WHERE id = ?`).run(newToken, userId);
      const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as DbUserRow;
      res.json({ user: serializeUser(updated) });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to rotate calendar token.';
      res.status(400).json({ error: message });
    }
  });

  // Remove a tracked profile
  app.delete('/api/users/:id', (req: Request, res: Response) => {
    try {
      const userId = parsePositiveInt(req.params.id, 'user ID');
      db.prepare(`DELETE FROM users WHERE id = ?`).run(userId);
      res.json({ ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to delete profile.';
      res.status(400).json({ error: message });
    }
  });

  // User schedule view (upcoming & recent episodes across CURRENT & PLANNING)
  app.get('/api/users/:id/schedule', (req: Request, res: Response) => {
    try {
      const userId = parsePositiveInt(req.params.id, 'user ID');
      const user = db
        .prepare(`SELECT * FROM users WHERE id = ?`)
        .get(userId) as DbUserRow | undefined;
      if (!user) {
        res.status(404).json({ error: 'User profile not found.' });
        return;
      }

      const nowSec = Math.floor(Date.now() / 1000);
      const windowStart = nowSec - 14 * 24 * 60 * 60;
      const windowEnd = nowSec + 120 * 24 * 60 * 60;

      const rows = db
        .prepare(
          `
          SELECT
            mc.media_id,
            mc.title_romaji,
            mc.title_english,
            mc.cover_url,
            mc.cover_color,
            mc.site_url,
            mc.format,
            mc.status AS media_status,
            mc.episodes AS total_episodes,
            um.list_status,
            um.progress,
            ae.episode,
            ae.airing_at
          FROM user_media um
          INNER JOIN media_cache mc ON mc.media_id = um.media_id
          INNER JOIN airing_episodes ae ON ae.media_id = mc.media_id
          WHERE um.user_id = ?
            AND ae.airing_at >= ?
            AND ae.airing_at <= ?
          ORDER BY ae.airing_at ASC, mc.media_id ASC
        `
        )
        .all(userId, windowStart, windowEnd) as {
        media_id: number;
        title_romaji: string;
        title_english: string | null;
        cover_url: string | null;
        cover_color: string | null;
        site_url: string | null;
        format: string | null;
        media_status: string | null;
        total_episodes: number | null;
        list_status: 'CURRENT' | 'PLANNING';
        progress: number;
        episode: number;
        airing_at: number;
      }[];

      const items: ScheduleEpisodeItem[] = rows.map((r) => ({
        mediaId: r.media_id,
        title: r.title_english || r.title_romaji,
        titleRomaji: r.title_romaji,
        titleEnglish: r.title_english,
        coverUrl: r.cover_url,
        coverColor: r.cover_color,
        siteUrl: r.site_url,
        format: r.format,
        mediaStatus: r.media_status,
        listStatus: r.list_status,
        progress: r.progress,
        episode: r.episode,
        totalEpisodes: r.total_episodes,
        airingAt: r.airing_at,
        isFinale: Boolean(r.total_episodes && r.episode === r.total_episodes),
      }));

      // Binge-ready finale candidates for this user's PLANNING list
      const bingeRows = db
        .prepare(
          `
          SELECT
            u.id AS user_id,
            u.username,
            mc.media_id,
            mc.title_romaji,
            mc.title_english,
            mc.cover_url,
            mc.site_url,
            mc.episodes AS total_episodes,
            ae.airing_at AS finale_airing_at,
            sn.delivery_status,
            sn.sent_at
          FROM user_media um
          INNER JOIN users u ON u.id = um.user_id
          INNER JOIN media_cache mc ON mc.media_id = um.media_id
          INNER JOIN airing_episodes ae ON ae.media_id = mc.media_id AND ae.episode = mc.episodes
          LEFT JOIN sent_notifications sn
            ON sn.user_id = u.id
            AND sn.media_id = mc.media_id
            AND sn.event_type = ?
          WHERE um.user_id = ?
            AND um.list_status = 'PLANNING'
            AND mc.episodes IS NOT NULL
            AND mc.episodes > 0
          ORDER BY ae.airing_at ASC
        `
        )
        .all(EVENT_PLANNING_FINALE, userId) as {
        user_id: number;
        username: string;
        media_id: number;
        title_romaji: string;
        title_english: string | null;
        cover_url: string | null;
        site_url: string | null;
        total_episodes: number;
        finale_airing_at: number;
        delivery_status: 'sent' | 'failed' | null;
        sent_at: number | null;
      }[];

      const bingeCandidates: BingeCandidate[] = bingeRows.map((b) => {
        const hasAired = b.finale_airing_at <= nowSec;
        let notificationStatus: BingeCandidate['notificationStatus'] = 'upcoming';
        if (b.delivery_status === 'sent') notificationStatus = 'sent';
        else if (b.delivery_status === 'failed') notificationStatus = 'failed';
        else if (hasAired) notificationStatus = 'pending';

        return {
          userId: b.user_id,
          username: b.username,
          mediaId: b.media_id,
          title: b.title_english || b.title_romaji,
          coverUrl: b.cover_url,
          siteUrl: b.site_url,
          totalEpisodes: b.total_episodes,
          finaleAiringAt: b.finale_airing_at,
          hasAired,
          notificationStatus,
          sentAt: b.sent_at,
        };
      });

      res.json({
        items,
        bingeCandidates,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load schedule.';
      res.status(400).json({ error: message });
    }
  });

  // Preview raw RFC 5545 .ics calendar feed inside the dashboard
  app.get('/api/users/:id/calendar-preview', (req: Request, res: Response) => {
    try {
      const userId = parsePositiveInt(req.params.id, 'user ID');
      const user = db
        .prepare(`SELECT * FROM users WHERE id = ?`)
        .get(userId) as DbUserRow | undefined;
      if (!user) {
        res.status(404).json({ error: 'User profile not found.' });
        return;
      }

      const { icsContent, eventCount } = buildUserCalendarFeed(user);
      const feedPath = `/cal/${encodeURIComponent(user.username)}.ics?token=${encodeURIComponent(user.calendar_token)}`;
      res.json({
        feedPath,
        eventCount,
        icsPreview: icsContent,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to build calendar preview.';
      res.status(400).json({ error: message });
    }
  });

  // Send a test webhook ping for a user
  app.post('/api/users/:id/test-webhook', async (req: Request, res: Response) => {
    try {
      const userId = parsePositiveInt(req.params.id, 'user ID');
      const result = await sendTestWebhookForUser(userId);
      if (!result.ok) {
        res.status(502).json({ ok: false, error: result.error, status: result.status });
        return;
      }
      res.json({ ok: true, status: result.status });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to send test webhook.';
      res.status(400).json({ error: message });
    }
  });

  // Trigger check (runs smart finale detection across users or a single user)
  app.post('/api/triggers/run', async (req: Request, res: Response) => {
    try {
      const userId =
        req.body?.userId !== undefined ? parsePositiveInt(req.body.userId, 'user ID') : undefined;
      const result = await runSmartTriggers({ userId });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to run trigger check.';
      res.status(500).json({ error: message });
    }
  });

  // Sent notifications deduplication ledger
  app.get('/api/notifications', (req: Request, res: Response) => {
    try {
      const userId =
        typeof req.query.userId === 'string' && req.query.userId
          ? parsePositiveInt(req.query.userId, 'user ID')
          : null;

      const rows = (
        userId
          ? db
              .prepare(
                `
                SELECT
                  sn.user_id,
                  u.username,
                  sn.media_id,
                  COALESCE(mc.title_english, mc.title_romaji) AS show_title,
                  sn.event_type,
                  sn.episode,
                  sn.total_episodes,
                  sn.webhook_type,
                  sn.delivery_status,
                  sn.http_status,
                  sn.error_message,
                  sn.sent_at
                FROM sent_notifications sn
                INNER JOIN users u ON u.id = sn.user_id
                INNER JOIN media_cache mc ON mc.media_id = sn.media_id
                WHERE sn.user_id = ?
                ORDER BY sn.sent_at DESC
                LIMIT 100
              `
              )
              .all(userId)
          : db
              .prepare(
                `
                SELECT
                  sn.user_id,
                  u.username,
                  sn.media_id,
                  COALESCE(mc.title_english, mc.title_romaji) AS show_title,
                  sn.event_type,
                  sn.episode,
                  sn.total_episodes,
                  sn.webhook_type,
                  sn.delivery_status,
                  sn.http_status,
                  sn.error_message,
                  sn.sent_at
                FROM sent_notifications sn
                INNER JOIN users u ON u.id = sn.user_id
                INNER JOIN media_cache mc ON mc.media_id = sn.media_id
                ORDER BY sn.sent_at DESC
                LIMIT 100
              `
              )
              .all()
      ) as {
        user_id: number;
        username: string;
        media_id: number;
        show_title: string;
        event_type: string;
        episode: number;
        total_episodes: number;
        webhook_type: string;
        delivery_status: 'sent' | 'failed';
        http_status: number | null;
        error_message: string | null;
        sent_at: number;
      }[];

      const notifications: SentNotificationRecord[] = rows.map((r) => ({
        userId: r.user_id,
        username: r.username,
        mediaId: r.media_id,
        showTitle: r.show_title,
        eventType: r.event_type,
        episode: r.episode,
        totalEpisodes: r.total_episodes,
        webhookType: r.webhook_type,
        deliveryStatus: r.delivery_status,
        httpStatus: r.http_status,
        errorMessage: r.error_message,
        sentAt: r.sent_at,
      }));

      res.json({ notifications, cronSchedule: getCronSchedule() });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load notification log.';
      res.status(400).json({ error: message });
    }
  });

  // Shared per-show cache inspection
  app.get('/api/cache/overview', (_req: Request, res: Response) => {
    const nowSec = Math.floor(Date.now() / 1000);
    const ttlMinutes = getShowCacheTtlMinutes();
    const ttlSeconds = ttlMinutes * 60;

    const showRows = db
      .prepare(
        `
        SELECT
          mc.media_id,
          mc.title_romaji,
          mc.title_english,
          mc.cover_url,
          mc.site_url,
          mc.episodes,
          mc.status,
          mc.format,
          mc.season,
          mc.season_year,
          mc.schedule_fetched_at,
          (SELECT COUNT(*) FROM airing_episodes ae WHERE ae.media_id = mc.media_id) AS episode_count_cached,
          (SELECT MIN(ae.airing_at) FROM airing_episodes ae WHERE ae.media_id = mc.media_id AND ae.airing_at >= ?) AS next_airing_at,
          (SELECT ae.episode FROM airing_episodes ae WHERE ae.media_id = mc.media_id AND ae.airing_at >= ? ORDER BY ae.airing_at ASC LIMIT 1) AS next_episode,
          COUNT(DISTINCT um.user_id) AS watchers_count,
          GROUP_CONCAT(DISTINCT u.username) AS watchers_csv
        FROM media_cache mc
        LEFT JOIN user_media um ON um.media_id = mc.media_id
        LEFT JOIN users u ON u.id = um.user_id
        GROUP BY mc.media_id
        ORDER BY watchers_count DESC, next_airing_at IS NULL ASC, next_airing_at ASC
      `
      )
      .all(nowSec, nowSec) as {
      media_id: number;
      title_romaji: string;
      title_english: string | null;
      cover_url: string | null;
      site_url: string | null;
      episodes: number | null;
      status: string | null;
      format: string | null;
      season: string | null;
      season_year: number | null;
      schedule_fetched_at: number | null;
      episode_count_cached: number;
      next_airing_at: number | null;
      next_episode: number | null;
      watchers_count: number;
      watchers_csv: string | null;
    }[];

    const shows: CachedShowRecord[] = showRows.map((r) => {
      const effectiveTtl = r.status === 'FINISHED' ? 24 * 60 * 60 : ttlSeconds;
      const isFresh = Boolean(r.schedule_fetched_at && nowSec - r.schedule_fetched_at < effectiveTtl);
      return {
        mediaId: r.media_id,
        title: r.title_english || r.title_romaji,
        titleRomaji: r.title_romaji,
        coverUrl: r.cover_url,
        siteUrl: r.site_url,
        episodes: r.episodes,
        status: r.status,
        format: r.format,
        season: r.season,
        seasonYear: r.season_year,
        scheduleFetchedAt: r.schedule_fetched_at,
        episodeCountCached: r.episode_count_cached,
        nextAiringAt: r.next_airing_at,
        nextEpisode: r.next_episode,
        watchersCount: r.watchers_count,
        watchers: r.watchers_csv ? r.watchers_csv.split(',') : [],
        isFresh,
      };
    });

    const totals = db
      .prepare(
        `
        SELECT
          COUNT(*) AS total_sync_runs,
          COALESCE(SUM(cache_hits), 0) AS total_cache_hits,
          COALESCE(SUM(shows_fetched), 0) AS total_shows_fetched,
          COALESCE(SUM(api_calls), 0) AS total_api_calls
        FROM sync_runs
      `
      )
      .get() as {
      total_sync_runs: number;
      total_cache_hits: number;
      total_shows_fetched: number;
      total_api_calls: number;
    };

    const episodeTotal = db
      .prepare(`SELECT COUNT(*) AS cnt FROM airing_episodes`)
      .get() as { cnt: number };

    const recentRuns = db
      .prepare(
        `
        SELECT id, username, shows_total, cache_hits, shows_fetched, api_calls, created_at
        FROM sync_runs
        ORDER BY created_at DESC, id DESC
        LIMIT 12
      `
      )
      .all() as {
      id: number;
      username: string;
      shows_total: number;
      cache_hits: number;
      shows_fetched: number;
      api_calls: number;
      created_at: number;
    }[];

    const overview: CacheOverview = {
      ttlMinutes,
      totalCachedShows: shows.length,
      totalCachedEpisodes: episodeTotal.cnt,
      sharedShowsCount: shows.filter((s) => s.watchersCount > 1).length,
      totalSyncRuns: totals.total_sync_runs,
      totalCacheHits: totals.total_cache_hits,
      totalShowsFetched: totals.total_shows_fetched,
      totalApiCalls: totals.total_api_calls,
      shows,
      recentSyncRuns: recentRuns.map((r) => ({
        id: r.id,
        username: r.username,
        showsTotal: r.shows_total,
        cacheHits: r.cache_hits,
        showsFetched: r.shows_fetched,
        apiCalls: r.api_calls,
        createdAt: r.created_at,
      })),
    };

    res.json(overview);
  });

  // Error handler for malformed JSON or unexpected API errors
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api/')) {
      const message = err instanceof Error ? err.message : 'Internal server error.';
      res.status(400).json({ error: message });
      return;
    }
    next(err);
  });

  // ---------------------------------------------------------------------------
  // Frontend Serving (Vite middleware in dev, dist/ static in production)
  // ---------------------------------------------------------------------------
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Koyomi server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Koyomi server:', err);
  process.exit(1);
});
