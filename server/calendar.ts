import ical, { ICalCalendarMethod } from 'ical-generator';
import { dbQueryAll, type DbUserRow } from './db.ts';

interface CalendarEpisodeRow {
  media_id: number;
  title_romaji: string;
  title_english: string | null;
  episodes: number | null;
  site_url: string | null;
  format: string | null;
  list_status: 'CURRENT' | 'PLANNING';
  progress: number;
  episode: number;
  airing_at: number;
}

export async function buildUserCalendarFeed(user: DbUserRow): Promise<{
  icsContent: string;
  eventCount: number;
}> {
  const nowSec = Math.floor(Date.now() / 1000);
  const windowStart = nowSec - 14 * 24 * 60 * 60; // 14 days back
  const windowEnd = nowSec + 120 * 24 * 60 * 60; // 120 days ahead

  const rows = await dbQueryAll<CalendarEpisodeRow>(
    `
      SELECT
        mc.media_id,
        mc.title_romaji,
        mc.title_english,
        mc.episodes,
        mc.site_url,
        mc.format,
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
    `,
    [user.id, windowStart, windowEnd]
  );

  const calendar = ical({
    name: `Koyomi — ${user.username} Anime Schedule`,
    description: `AniList airing episodes and binge-ready season finales for ${user.username}.`,
    prodId: {
      company: 'Koyomi',
      product: 'AniList Binge-Watcher Calendar',
      language: 'EN',
    },
    method: ICalCalendarMethod.PUBLISH,
    ttl: 60 * 60, // Suggest calendar clients refresh hourly
  });

  let eventCount = 0;

  for (const row of rows) {
    const title = row.title_english || row.title_romaji;
    const isFinale = row.episodes !== null && row.episodes > 0 && row.episode === row.episodes;
    const epLabel = row.episodes ? `Ep ${row.episode}/${row.episodes}` : `Ep ${row.episode}`;

    if (row.list_status === 'CURRENT') {
      if (!user.include_current) continue;

      const start = new Date(row.airing_at * 1000);
      const end = new Date((row.airing_at + 24 * 60) * 1000);

      calendar.createEvent({
        id: `koyomi-current-${row.media_id}-ep${row.episode}@anilist`,
        start,
        end,
        summary: isFinale ? `${epLabel} (Finale) — ${title}` : `${epLabel} — ${title}`,
        description: [
          `AniList Status: Currently Watching (Progress: ${row.progress}${row.episodes ? `/${row.episodes}` : ''})`,
          row.format ? `Format: ${row.format}` : null,
          row.site_url ? `AniList: ${row.site_url}` : null,
        ]
          .filter(Boolean)
          .join('\n'),
        url: row.site_url || undefined,
      });
      eventCount += 1;
      continue;
    }

    // PLANNING list
    if (isFinale && user.include_planning_finales) {
      const start = new Date(row.airing_at * 1000);
      const end = new Date((row.airing_at + 30 * 60) * 1000);

      calendar.createEvent({
        id: `koyomi-binge-${row.media_id}@anilist`,
        start,
        end,
        summary: `[Binge Ready] ${title} — All ${row.episodes} Episodes`,
        description: [
          `Final episode (${row.episode}/${row.episodes}) airs at this time.`,
          `Tracked from ${user.username}'s AniList Planning list.`,
          row.site_url ? `AniList: ${row.site_url}` : null,
        ]
          .filter(Boolean)
          .join('\n'),
        url: row.site_url || undefined,
      });
      eventCount += 1;
    } else if (user.include_planning_all) {
      const start = new Date(row.airing_at * 1000);
      const end = new Date((row.airing_at + 24 * 60) * 1000);

      calendar.createEvent({
        id: `koyomi-planning-${row.media_id}-ep${row.episode}@anilist`,
        start,
        end,
        summary: `[Planning] ${epLabel} — ${title}`,
        description: [
          `Tracked from ${user.username}'s AniList Planning list.`,
          row.site_url ? `AniList: ${row.site_url}` : null,
        ]
          .filter(Boolean)
          .join('\n'),
        url: row.site_url || undefined,
      });
      eventCount += 1;
    }
  }

  return {
    icsContent: calendar.toString(),
    eventCount,
  };
}
