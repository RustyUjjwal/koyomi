export type WebhookType = 'discord' | 'ntfy';
export type ListStatus = 'CURRENT' | 'PLANNING';

export interface UserProfile {
  id: number;
  username: string;
  anilistId: number | null;
  avatarUrl: string | null;
  calendarToken: string;
  webhookType: WebhookType | null;
  webhookMaskedUrl: string | null;
  hasWebhook: boolean;
  includeCurrent: boolean;
  includePlanningFinales: boolean;
  includePlanningAll: boolean;
  lastSyncedAt: number | null;
  createdAt: number;
  currentCount: number;
  planningCount: number;
}

export interface ScheduleEpisodeItem {
  mediaId: number;
  title: string;
  titleRomaji: string;
  titleEnglish: string | null;
  coverUrl: string | null;
  coverColor: string | null;
  siteUrl: string | null;
  format: string | null;
  mediaStatus: string | null;
  listStatus: ListStatus;
  progress: number;
  episode: number;
  totalEpisodes: number | null;
  airingAt: number;
  isFinale: boolean;
}

export interface BingeCandidate {
  userId: number;
  username: string;
  mediaId: number;
  title: string;
  coverUrl: string | null;
  siteUrl: string | null;
  totalEpisodes: number;
  finaleAiringAt: number;
  hasAired: boolean;
  notificationStatus: 'sent' | 'failed' | 'pending' | 'upcoming';
  sentAt: number | null;
}

export interface SentNotificationRecord {
  userId: number;
  username: string;
  mediaId: number;
  showTitle: string;
  eventType: string;
  episode: number;
  totalEpisodes: number;
  webhookType: string;
  deliveryStatus: 'sent' | 'failed';
  httpStatus: number | null;
  errorMessage: string | null;
  sentAt: number;
}

export interface CachedShowRecord {
  mediaId: number;
  title: string;
  titleRomaji: string;
  coverUrl: string | null;
  siteUrl: string | null;
  episodes: number | null;
  status: string | null;
  format: string | null;
  season: string | null;
  seasonYear: number | null;
  scheduleFetchedAt: number | null;
  episodeCountCached: number;
  nextAiringAt: number | null;
  nextEpisode: number | null;
  watchersCount: number;
  watchers: string[];
  isFresh: boolean;
}

export interface CacheOverview {
  ttlMinutes: number;
  totalCachedShows: number;
  totalCachedEpisodes: number;
  sharedShowsCount: number;
  totalSyncRuns: number;
  totalCacheHits: number;
  totalShowsFetched: number;
  totalApiCalls: number;
  shows: CachedShowRecord[];
  recentSyncRuns: {
    id: number;
    username: string;
    showsTotal: number;
    cacheHits: number;
    showsFetched: number;
    apiCalls: number;
    createdAt: number;
  }[];
}

export interface TriggerRunResult {
  checkedAt: number;
  evaluatedCount: number;
  sentCount: number;
  failedCount: number;
  skippedDuplicates: number;
  cronSchedule: string;
  nextCronRunDescription: string;
}
