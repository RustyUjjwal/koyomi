import type {
  BingeCandidate,
  CacheOverview,
  ScheduleEpisodeItem,
  SentNotificationRecord,
  TriggerRunResult,
  UserProfile,
  WebhookType,
} from '../types.ts';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'Koyomi',
      ...(init?.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (HTTP ${res.status}).`;
    throw new Error(message);
  }
  return data as T;
}

export interface UsersResponse {
  users: UserProfile[];
  cronSchedule: string;
  cacheTtlMinutes: number;
}

export interface SyncResponse {
  user: UserProfile;
  sync: {
    userId: number;
    username: string;
    showsTotal: number;
    currentCount: number;
    planningCount: number;
    cacheHits: number;
    showsFetched: number;
    apiCalls: number;
    syncedAt: number;
  };
  alreadyExisted?: boolean;
}

export const api = {
  getUsers(): Promise<UsersResponse> {
    return requestJson<UsersResponse>('/api/users');
  },

  addUser(payload: {
    username: string;
    webhookType?: WebhookType | null;
    webhookUrl?: string | null;
  }): Promise<SyncResponse> {
    return requestJson<SyncResponse>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  syncUser(userId: number, forceRefreshShows = false): Promise<SyncResponse> {
    return requestJson<SyncResponse>(`/api/users/${userId}/sync`, {
      method: 'POST',
      body: JSON.stringify({ forceRefreshShows }),
    });
  },

  updateSettings(
    userId: number,
    payload: {
      includeCurrent?: boolean;
      includePlanningFinales?: boolean;
      includePlanningAll?: boolean;
      webhookType?: WebhookType | null;
      webhookUrl?: string | null;
      clearWebhook?: boolean;
    }
  ): Promise<{ user: UserProfile }> {
    return requestJson<{ user: UserProfile }>(`/api/users/${userId}/settings`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  rotateToken(userId: number): Promise<{ user: UserProfile }> {
    return requestJson<{ user: UserProfile }>(`/api/users/${userId}/rotate-token`, {
      method: 'POST',
    });
  },

  deleteUser(userId: number): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(`/api/users/${userId}`, {
      method: 'DELETE',
    });
  },

  getSchedule(userId: number): Promise<{
    items: ScheduleEpisodeItem[];
    bingeCandidates: BingeCandidate[];
  }> {
    return requestJson(`/api/users/${userId}/schedule`);
  },

  getCalendarPreview(userId: number): Promise<{
    feedPath: string;
    eventCount: number;
    icsPreview: string;
  }> {
    return requestJson(`/api/users/${userId}/calendar-preview`);
  },

  sendTestWebhook(userId: number): Promise<{ ok: boolean; status: number | null }> {
    return requestJson(`/api/users/${userId}/test-webhook`, {
      method: 'POST',
    });
  },

  runTriggers(userId?: number): Promise<TriggerRunResult> {
    return requestJson<TriggerRunResult>('/api/triggers/run', {
      method: 'POST',
      body: JSON.stringify(userId ? { userId } : {}),
    });
  },

  getNotifications(userId?: number): Promise<{
    notifications: SentNotificationRecord[];
    cronSchedule: string;
  }> {
    const query = userId ? `?userId=${userId}` : '';
    return requestJson(`/api/notifications${query}`);
  },

  getCacheOverview(): Promise<CacheOverview> {
    return requestJson<CacheOverview>('/api/cache/overview');
  },
};
