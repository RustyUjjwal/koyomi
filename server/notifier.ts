import cron from 'node-cron';
import { refreshStaleSharedShows } from './anilist.ts';
import { db, DbUserRow } from './db.ts';
import { validateWebhookConfig } from './security.ts';
import type { TriggerRunResult } from '../src/types.ts';

export const EVENT_PLANNING_FINALE = 'PLANNING_FINALE_READY';
export const RECENT_FINALE_LOOKBACK_SECONDS = 7 * 24 * 60 * 60; // 7 days

function toSafeAsciiHeader(value: string, fallback: string): string {
  const normalized = value
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201C\u201D\u2033]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return normalized || fallback;
}

interface TriggerCandidateRow {
  user_id: number;
  username: string;
  webhook_type: 'discord' | 'ntfy';
  webhook_url: string;
  media_id: number;
  title_romaji: string;
  title_english: string | null;
  cover_url: string | null;
  site_url: string | null;
  episodes: number;
  episode: number;
  airing_at: number;
}

const insertSentNotificationStmt = db.prepare(`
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
`);

async function dispatchWebhookPayload(params: {
  webhookType: 'discord' | 'ntfy';
  webhookUrl: string;
  title: string;
  episode: number;
  totalEpisodes: number;
  username: string;
  coverUrl: string | null;
  siteUrl: string | null;
  isTest?: boolean;
}): Promise<{ ok: boolean; status: number | null; error: string | null }> {
  // Re-validate stored webhook URL against strict allowlist + public DNS before every outbound POST
  const validated = await validateWebhookConfig(params.webhookType, params.webhookUrl);
  if (!validated.webhookType || !validated.webhookUrl) {
    return { ok: false, status: null, error: 'Webhook configuration is invalid or empty.' };
  }

  try {
    let response: Response;

    if (validated.webhookType === 'discord') {
      const description = params.isTest
        ? `Test alert for **${params.username}**. Koyomi will ping this channel whenever a show on your AniList Planning list airs its final episode.`
        : `Episode **${params.episode} of ${params.totalEpisodes}** has aired. This show from **${params.username}**'s AniList Planning list is now complete and ready to binge.`;

      const embed: Record<string, unknown> = {
        title: params.isTest ? `Koyomi Webhook Connected` : `Binge Ready: ${params.title}`,
        description,
        color: 0x4338ca,
        timestamp: new Date().toISOString(),
        footer: {
          text: 'Koyomi · AniList Binge-Watcher Feed',
        },
      };

      if (params.siteUrl) {
        embed.url = params.siteUrl;
      }
      if (params.coverUrl) {
        embed.thumbnail = { url: params.coverUrl };
      }

      response = await fetch(validated.webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: 'Koyomi Alerts',
          embeds: [embed],
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
    } else {
      const message = params.isTest
        ? `Test alert for ${params.username}. Koyomi will notify this topic when a Planning show airs its final episode.`
        : `Episode ${params.episode}/${params.totalEpisodes} has aired. ${params.title} from ${params.username}'s AniList Planning list is ready to binge.`;

      const safeTitleHeader = params.isTest
        ? 'Koyomi Webhook Connected'
        : toSafeAsciiHeader(`Binge Ready: ${params.title}`, 'Binge Ready: Anime Finale');

      const headers: Record<string, string> = {
        Title: safeTitleHeader,
        Tags: 'tv',
        Priority: 'default',
      };
      if (params.siteUrl) {
        const safeClick = toSafeAsciiHeader(params.siteUrl, '');
        if (safeClick) {
          headers.Click = safeClick;
        }
      }

      response = await fetch(validated.webhookUrl, {
        method: 'POST',
        headers,
        body: message,
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
    }

    if (!response.ok) {
      let detail = '';
      try {
        const text = (await response.text()).slice(0, 200).trim();
        if (text) {
          try {
            const parsed = JSON.parse(text) as { error?: string; message?: string };
            detail = parsed.error || parsed.message || '';
          } catch {
            detail = text;
          }
        }
      } catch {
        // Ignore body read error
      }

      if (response.status === 429) {
        const retryAfter = response.headers.get('Retry-After');
        const retryHint = retryAfter ? ` Retry after ${retryAfter}s.` : '';
        return {
          ok: false,
          status: 429,
          error: `Rate limited by ${validated.webhookType === 'ntfy' ? 'ntfy.sh' : 'Discord'} (HTTP 429).${retryHint}${detail ? ` ${detail}` : ''}`,
        };
      }

      return {
        ok: false,
        status: response.status,
        error: `Webhook endpoint returned HTTP ${response.status}${detail ? `: ${detail}` : '.'}`,
      };
    }

    return { ok: true, status: response.status, error: null };
  } catch (err) {
    return {
      ok: false,
      status: null,
      error: err instanceof Error ? err.message : 'Failed to deliver webhook request.',
    };
  }
}

export function getCronSchedule(): string {
  const expr = (process.env.CRON_SCHEDULE || '*/15 * * * *').trim();
  return cron.validate(expr) ? expr : '*/15 * * * *';
}

export async function runSmartTriggers(
  options: { userId?: number; workspaceHash?: string } = {}
): Promise<TriggerRunResult> {
  const nowSec = Math.floor(Date.now() / 1000);
  const lookbackStart = nowSec - RECENT_FINALE_LOOKBACK_SECONDS;
  const cronSchedule = getCronSchedule();

  const filters: string[] = [];
  const queryParams: unknown[] = [nowSec, lookbackStart];
  if (options.userId) {
    filters.push('AND u.id = ?');
    queryParams.push(options.userId);
  }
  if (options.workspaceHash) {
    filters.push('AND u.workspace_hash = ?');
    queryParams.push(options.workspaceHash);
  }
  const extraFiltersSql = filters.join('\n        ');

  // PLANNING shows whose final episode (episode === episodes) aired within the last 7 days
  const allEligible = db
    .prepare(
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
    `
    )
    .all(...queryParams) as TriggerCandidateRow[];

  const checkSentStmt = db.prepare(`
    SELECT delivery_status
    FROM sent_notifications
    WHERE user_id = ? AND media_id = ? AND event_type = ?
  `);

  let sentCount = 0;
  let failedCount = 0;
  let skippedDuplicates = 0;
  let dispatchedInRun = 0;
  const rateLimitedUsers = new Set<number>();

  for (const row of allEligible) {
    if (rateLimitedUsers.has(row.user_id)) {
      continue;
    }

    const existing = checkSentStmt.get(row.user_id, row.media_id, EVENT_PLANNING_FINALE) as
      | { delivery_status: string }
      | undefined;

    if (existing?.delivery_status === 'sent') {
      skippedDuplicates += 1;
      continue;
    }

    // Pace outbound webhook calls gently to respect Discord / ntfy burst limits
    if (dispatchedInRun > 0) {
      await new Promise((resolve) => setTimeout(resolve, 450));
    }
    dispatchedInRun += 1;

    const title = row.title_english || row.title_romaji;
    const delivery = await dispatchWebhookPayload({
      webhookType: row.webhook_type,
      webhookUrl: row.webhook_url,
      title,
      episode: row.episode,
      totalEpisodes: row.episodes,
      username: row.username,
      coverUrl: row.cover_url,
      siteUrl: row.site_url,
    });

    insertSentNotificationStmt.run(
      row.user_id,
      row.media_id,
      EVENT_PLANNING_FINALE,
      row.episode,
      row.episodes,
      row.webhook_type,
      delivery.ok ? 'sent' : 'failed',
      delivery.status,
      delivery.error,
      nowSec
    );

    if (delivery.ok) {
      sentCount += 1;
    } else {
      failedCount += 1;
      if (delivery.status === 429) {
        rateLimitedUsers.add(row.user_id);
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
    nextCronRunDescription: 'Runs automatically every 15 minutes',
  };
}

export async function sendTestWebhookForUser(userId: number): Promise<{
  ok: boolean;
  status: number | null;
  error: string | null;
}> {
  const user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as DbUserRow | undefined;
  if (!user) {
    throw new Error('User profile not found.');
  }
  if (!user.webhook_type || !user.webhook_url) {
    throw new Error('Configure a Discord webhook URL or ntfy topic first.');
  }

  return dispatchWebhookPayload({
    webhookType: user.webhook_type,
    webhookUrl: user.webhook_url,
    title: 'Koyomi Test Notification',
    episode: 12,
    totalEpisodes: 12,
    username: user.username,
    coverUrl: null,
    siteUrl: 'https://anilist.co',
    isTest: true,
  });
}

let cronStarted = false;

export function startCronScheduler(): void {
  if (cronStarted) return;
  cronStarted = true;

  const schedule = getCronSchedule();
  cron.schedule(schedule, async () => {
    try {
      await refreshStaleSharedShows(50);
    } catch (err) {
      console.error('[koyomi-cron] Shared show cache refresh failed:', err);
    }

    try {
      const result = await runSmartTriggers();
      if (result.sentCount > 0 || result.failedCount > 0) {
        console.log(
          `[koyomi-cron] Triggers checked: sent=${result.sentCount}, failed=${result.failedCount}, duplicates_skipped=${result.skippedDuplicates}`
        );
      }
    } catch (err) {
      console.error('[koyomi-cron] Trigger run failed:', err);
    }
  });
}
