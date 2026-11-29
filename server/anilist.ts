import { db, DbUserRow, getShowCacheTtlMinutes } from './db.ts';
import { sanitizeExternalUrl } from './security.ts';

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';

const RESOLVE_USER_BY_ID_QUERY = `
  query ResolveUserById($id: Int!) {
    User(id: $id) {
      id
      name
      avatar {
        medium
        large
      }
    }
  }
`;

const RESOLVE_USER_BY_NAME_QUERY = `
  query ResolveUserByName($name: String!) {
    User(name: $name) {
      id
      name
      avatar {
        medium
        large
      }
    }
  }
`;

const USER_LISTS_QUERY = `
  query UserAnimeLists($userId: Int, $username: String) {
    User(id: $userId, name: $username) {
      id
      name
      avatar {
        medium
        large
      }
    }
    MediaListCollection(userId: $userId, userName: $username, type: ANIME, status_in: [CURRENT, PLANNING]) {
      lists {
        status
        entries {
          status
          progress
          media {
            id
            idMal
            title {
              romaji
              english
            }
            coverImage {
              large
              color
            }
            episodes
            status
            format
            season
            seasonYear
            siteUrl
          }
        }
      }
    }
  }
`;

const BATCH_SCHEDULES_QUERY = `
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

interface AniListError {
  message?: string;
  status?: number;
}

interface AniListResponse<T> {
  data?: T;
  errors?: AniListError[];
}

interface UserListsPayload {
  User: {
    id: number;
    name: string;
    avatar: {
      medium: string | null;
      large: string | null;
    } | null;
  } | null;
  MediaListCollection: {
    lists: {
      status: string | null;
      entries: {
        status: 'CURRENT' | 'PLANNING' | string;
        progress: number | null;
        media: {
          id: number;
          idMal: number | null;
          title: {
            romaji: string;
            english: string | null;
          };
          coverImage: {
            large: string | null;
            color: string | null;
          } | null;
          episodes: number | null;
          status: string | null;
          format: string | null;
          season: string | null;
          seasonYear: number | null;
          siteUrl: string | null;
        };
      }[];
    }[];
  } | null;
}

interface BatchSchedulesPayload {
  Page: {
    pageInfo: {
      hasNextPage: boolean;
    };
    media: {
      id: number;
      episodes: number | null;
      status: string | null;
      nextAiringEpisode: {
        episode: number;
        airingAt: number;
      } | null;
      upcomingSchedule: {
        nodes: {
          episode: number;
          airingAt: number;
        }[];
      } | null;
      airedSchedule: {
        nodes: {
          episode: number;
          airingAt: number;
        }[];
      } | null;
    }[];
  };
}

async function queryAniList<T>(
  query: string,
  variables: Record<string, unknown>,
  attempt = 0
): Promise<T> {
  const response = await fetch(ANILIST_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(15000),
  });

  if (response.status === 429 && attempt < 1) {
    const retryAfter = Number.parseInt(response.headers.get('Retry-After') || '2', 10);
    if (retryAfter > 0 && retryAfter <= 5) {
      await new Promise((resolve) => setTimeout(resolve, retryAfter * 1000));
      return queryAniList<T>(query, variables, attempt + 1);
    }
    throw new Error('AniList rate limit reached. Please retry in a minute.');
  }

  let json: AniListResponse<T>;
  try {
    json = (await response.json()) as AniListResponse<T>;
  } catch {
    throw new Error(`AniList returned an unexpected response (HTTP ${response.status}).`);
  }

  if (!response.ok || (json.errors && json.errors.length > 0)) {
    const firstErr = json.errors?.[0];
    if (response.status === 403 || firstErr?.status === 403) {
      throw new Error("This AniList user's profile or anime list is private.");
    }
    if (response.status === 404 || firstErr?.status === 404) {
      throw new Error('AniList user not found or their anime list is set to private.');
    }
    throw new Error(firstErr?.message || `AniList API error (HTTP ${response.status}).`);
  }

  if (!json.data) {
    throw new Error('AniList returned an empty response payload.');
  }

  return json.data;
}

export interface SyncSummary {
  userId: number;
  username: string;
  showsTotal: number;
  currentCount: number;
  planningCount: number;
  cacheHits: number;
  showsFetched: number;
  apiCalls: number;
  syncedAt: number;
}

const upsertMediaMetaStmt = db.prepare(`
  INSERT INTO media_cache (
    media_id, id_mal, title_romaji, title_english, cover_url, cover_color,
    episodes, status, format, season, season_year, site_url, schedule_fetched_at
  ) VALUES (
    @media_id, @id_mal, @title_romaji, @title_english, @cover_url, @cover_color,
    @episodes, @status, @format, @season, @season_year, @site_url, NULL
  )
  ON CONFLICT(media_id) DO UPDATE SET
    id_mal = excluded.id_mal,
    title_romaji = excluded.title_romaji,
    title_english = excluded.title_english,
    cover_url = excluded.cover_url,
    cover_color = excluded.cover_color,
    episodes = COALESCE(excluded.episodes, media_cache.episodes),
    status = excluded.status,
    format = excluded.format,
    season = excluded.season,
    season_year = excluded.season_year,
    site_url = excluded.site_url
`);

const deleteUserMediaStmt = db.prepare(`DELETE FROM user_media WHERE user_id = ?`);

const upsertUserMediaStmt = db.prepare(`
  INSERT INTO user_media (user_id, media_id, list_status, progress, updated_at)
  VALUES (?, ?, ?, ?, ?)
  ON CONFLICT(user_id, media_id) DO UPDATE SET
    list_status = excluded.list_status,
    progress = excluded.progress,
    updated_at = excluded.updated_at
`);

const updateUserProfileStmt = db.prepare(`
  UPDATE users
  SET username = ?, anilist_id = ?, avatar_url = ?, last_synced_at = ?
  WHERE id = ?
`);

const selectCacheRowStmt = db.prepare(`
  SELECT media_id, status, schedule_fetched_at
  FROM media_cache
  WHERE media_id = ?
`);

const deleteShowEpisodesStmt = db.prepare(`DELETE FROM airing_episodes WHERE media_id = ?`);

const insertShowEpisodeStmt = db.prepare(`
  INSERT OR REPLACE INTO airing_episodes (media_id, episode, airing_at)
  VALUES (?, ?, ?)
`);

const markScheduleFetchedStmt = db.prepare(`
  UPDATE media_cache
  SET episodes = COALESCE(?, episodes),
      status = COALESCE(?, status),
      schedule_fetched_at = ?
  WHERE media_id = ?
`);

const insertSyncRunStmt = db.prepare(`
  INSERT INTO sync_runs (workspace_hash, user_id, username, shows_total, cache_hits, shows_fetched, api_calls, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`);

export async function resolveAniListUser(identifier: {
  username?: string;
  anilistId?: number;
}): Promise<{ id: number; name: string; avatarUrl: string | null }> {
  interface SingleUserPayload {
    User: {
      id: number;
      name: string;
      avatar: { medium: string | null; large: string | null } | null;
    } | null;
  }

  if (identifier.anilistId) {
    try {
      const byId = await queryAniList<SingleUserPayload>(RESOLVE_USER_BY_ID_QUERY, {
        id: identifier.anilistId,
      });
      if (byId.User) {
        return {
          id: byId.User.id,
          name: byId.User.name,
          avatarUrl: sanitizeExternalUrl(byId.User.avatar?.large || byId.User.avatar?.medium),
        };
      }
    } catch (err) {
      // If numeric ID lookup returned 404, fall through to try as a literal username
      const msg = err instanceof Error ? err.message : '';
      if (!msg.toLowerCase().includes('not found') && !identifier.username) {
        throw err;
      }
    }
  }

  if (identifier.username) {
    const byName = await queryAniList<SingleUserPayload>(RESOLVE_USER_BY_NAME_QUERY, {
      name: identifier.username,
    });
    if (byName.User) {
      return {
        id: byName.User.id,
        name: byName.User.name,
        avatarUrl: sanitizeExternalUrl(byName.User.avatar?.large || byName.User.avatar?.medium),
      };
    }
  }

  throw new Error(
    `AniList user "${identifier.username ?? identifier.anilistId}" was not found.`
  );
}

export async function syncUserFromAniList(
  userId: number,
  options: { forceRefreshShows?: boolean } = {}
): Promise<SyncSummary> {
  const user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as DbUserRow | undefined;
  if (!user) {
    throw new Error('User profile not found.');
  }

  let apiCalls = 0;
  const nowSec = Math.floor(Date.now() / 1000);
  const ttlSeconds = getShowCacheTtlMinutes() * 60;
  const finishedTtlSeconds = 24 * 60 * 60;

  // 1. Fetch user's CURRENT and PLANNING lists (1 lightweight AniList GraphQL call)
  const variables = user.anilist_id
    ? { userId: user.anilist_id }
    : { username: user.username };
  const payload = await queryAniList<UserListsPayload>(USER_LISTS_QUERY, variables);
  apiCalls += 1;

  if (!payload.User) {
    throw new Error(`AniList user "${user.username}" was not found.`);
  }

  const canonicalUsername = payload.User.name || user.username;
  const avatarUrl = sanitizeExternalUrl(payload.User.avatar?.large || payload.User.avatar?.medium);

  // Deduplicate entries by media_id (prefer CURRENT if present in both custom lists)
  const dedupedEntries = new Map<
    number,
    {
      listStatus: 'CURRENT' | 'PLANNING';
      progress: number;
      media: UserListsPayload['MediaListCollection'] extends infer C
        ? C extends { lists: (infer L)[] }
          ? L extends { entries: (infer E)[] }
            ? E extends { media: infer M }
              ? M
              : never
            : never
          : never
        : never;
    }
  >();

  for (const list of payload.MediaListCollection?.lists || []) {
    for (const entry of list.entries || []) {
      const normalizedStatus =
        entry.status === 'CURRENT' || list.status === 'CURRENT'
          ? 'CURRENT'
          : entry.status === 'PLANNING' || list.status === 'PLANNING'
            ? 'PLANNING'
            : null;
      if (!normalizedStatus || !entry.media?.id) continue;

      const existing = dedupedEntries.get(entry.media.id);
      if (!existing || normalizedStatus === 'CURRENT') {
        dedupedEntries.set(entry.media.id, {
          listStatus: normalizedStatus,
          progress: Math.max(0, Number(entry.progress || 0)),
          media: entry.media,
        });
      }
    }
  }

  // Persist user profile + basic show metadata + user_media links atomically
  const saveUserListsTx = db.transaction(() => {
    updateUserProfileStmt.run(canonicalUsername, payload.User!.id, avatarUrl, nowSec, userId);
    deleteUserMediaStmt.run(userId);

    for (const [mediaId, item] of dedupedEntries.entries()) {
      upsertMediaMetaStmt.run({
        media_id: mediaId,
        id_mal: item.media.idMal ?? null,
        title_romaji: item.media.title?.romaji || `AniList #${mediaId}`,
        title_english: item.media.title?.english || null,
        cover_url: sanitizeExternalUrl(item.media.coverImage?.large),
        cover_color:
          item.media.coverImage?.color && /^#[0-9a-fA-F]{6}$/.test(item.media.coverImage.color)
            ? item.media.coverImage.color
            : null,
        episodes: item.media.episodes ?? null,
        status: item.media.status || null,
        format: item.media.format || null,
        season: item.media.season || null,
        season_year: item.media.seasonYear ?? null,
        site_url: sanitizeExternalUrl(item.media.siteUrl),
      });

      upsertUserMediaStmt.run(userId, mediaId, item.listStatus, item.progress, nowSec);
    }
  });
  saveUserListsTx();

  // 2. Per-show schedule cache check: only fetch schedules for uncached or stale shows!
  const staleMediaIds: number[] = [];
  let cacheHits = 0;

  for (const [mediaId, item] of dedupedEntries.entries()) {
    const cached = selectCacheRowStmt.get(mediaId) as
      | { media_id: number; status: string | null; schedule_fetched_at: number | null }
      | undefined;

    if (!options.forceRefreshShows && cached?.schedule_fetched_at) {
      const ageSec = nowSec - cached.schedule_fetched_at;
      const effectiveTtl =
        item.media.status === 'FINISHED' ? finishedTtlSeconds : ttlSeconds;
      if (ageSec < effectiveTtl) {
        cacheHits += 1;
        continue;
      }
    }
    staleMediaIds.push(mediaId);
  }

  // 3. Batch-fetch airing schedules ONLY for stale/uncached media IDs (50 per AniList call)
  let showsFetched = 0;
  const BATCH_SIZE = 50;

  for (let i = 0; i < staleMediaIds.length; i += BATCH_SIZE) {
    const batch = staleMediaIds.slice(i, i + BATCH_SIZE);
    const schedulePayload = await queryAniList<BatchSchedulesPayload>(BATCH_SCHEDULES_QUERY, {
      ids: batch,
      page: 1,
    });
    apiCalls += 1;

    const returnedIds = new Set<number>();
    const saveSchedulesTx = db.transaction(() => {
      for (const media of schedulePayload.Page?.media || []) {
        returnedIds.add(media.id);
        showsFetched += 1;

        const episodeMap = new Map<number, number>();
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
        if (
          media.nextAiringEpisode &&
          Number.isInteger(media.nextAiringEpisode.episode) &&
          Number.isInteger(media.nextAiringEpisode.airingAt)
        ) {
          episodeMap.set(media.nextAiringEpisode.episode, media.nextAiringEpisode.airingAt);
        }

        deleteShowEpisodesStmt.run(media.id);
        for (const [ep, airingAt] of episodeMap.entries()) {
          insertShowEpisodeStmt.run(media.id, ep, airingAt);
        }

        markScheduleFetchedStmt.run(media.episodes ?? null, media.status ?? null, nowSec, media.id);
      }

      // Mark any IDs not returned as checked so we don't spin on missing entries
      for (const id of batch) {
        if (!returnedIds.has(id)) {
          markScheduleFetchedStmt.run(null, null, nowSec, id);
        }
      }
    });
    saveSchedulesTx();
  }

  let currentCount = 0;
  let planningCount = 0;
  for (const item of dedupedEntries.values()) {
    if (item.listStatus === 'CURRENT') currentCount += 1;
    else planningCount += 1;
  }

  insertSyncRunStmt.run(
    user.workspace_hash,
    userId,
    canonicalUsername,
    dedupedEntries.size,
    cacheHits,
    showsFetched,
    apiCalls,
    nowSec
  );

  return {
    userId,
    username: canonicalUsername,
    showsTotal: dedupedEntries.size,
    currentCount,
    planningCount,
    cacheHits,
    showsFetched,
    apiCalls,
    syncedAt: nowSec,
  };
}

export async function refreshStaleSharedShows(limit = 50): Promise<{
  refreshedShows: number;
  apiCalls: number;
}> {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttlSeconds = getShowCacheTtlMinutes() * 60;
  const staleBefore = nowSec - ttlSeconds;

  // Only refresh shows actively tracked by at least 1 user that are RELEASING or NOT_YET_RELEASED
  const rows = db
    .prepare(
      `
      SELECT DISTINCT mc.media_id
      FROM media_cache mc
      INNER JOIN user_media um ON um.media_id = mc.media_id
      WHERE (mc.status IN ('RELEASING', 'NOT_YET_RELEASED') OR mc.status IS NULL)
        AND (mc.schedule_fetched_at IS NULL OR mc.schedule_fetched_at < ?)
      ORDER BY COALESCE(mc.schedule_fetched_at, 0) ASC
      LIMIT ?
    `
    )
    .all(staleBefore, limit) as { media_id: number }[];

  if (rows.length === 0) {
    return { refreshedShows: 0, apiCalls: 0 };
  }

  const ids = rows.map((r) => r.media_id);
  const schedulePayload = await queryAniList<BatchSchedulesPayload>(BATCH_SCHEDULES_QUERY, {
    ids,
    page: 1,
  });

  let refreshedShows = 0;
  const tx = db.transaction(() => {
    for (const media of schedulePayload.Page?.media || []) {
      refreshedShows += 1;
      const episodeMap = new Map<number, number>();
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

      deleteShowEpisodesStmt.run(media.id);
      for (const [ep, airingAt] of episodeMap.entries()) {
        insertShowEpisodeStmt.run(media.id, ep, airingAt);
      }
      markScheduleFetchedStmt.run(media.episodes ?? null, media.status ?? null, nowSec, media.id);
    }
  });
  tx();

  return { refreshedShows, apiCalls: 1 };
}
