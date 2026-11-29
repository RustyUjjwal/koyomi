import type {
  BingeCandidate,
  CacheOverview,
  ScheduleEpisodeItem,
  SentNotificationRecord,
  TriggerRunResult,
  UserProfile,
  WebhookType,
} from '../types.ts';

const WORKSPACE_STORAGE_KEY = 'koyomi_workspace_key';
const WORKSPACE_KEY_REGEX = /^[a-f0-9]{64}$/;
let memoryWorkspaceKey: string | null = null;

function generateHexKey(): string {
  const bytes = new Uint8Array(32);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function getOrCreateWorkspaceKey(): string {
  if (memoryWorkspaceKey && WORKSPACE_KEY_REGEX.test(memoryWorkspaceKey)) {
    return memoryWorkspaceKey;
  }

  try {
    const stored = window.localStorage.getItem(WORKSPACE_STORAGE_KEY)?.trim().toLowerCase();
    if (stored && WORKSPACE_KEY_REGEX.test(stored)) {
      memoryWorkspaceKey = stored;
      return stored;
    }
  } catch {
    // localStorage may be restricted in strict sandboxed frames
  }

  try {
    const sessionStored = window.sessionStorage.getItem(WORKSPACE_STORAGE_KEY)?.trim().toLowerCase();
    if (sessionStored && WORKSPACE_KEY_REGEX.test(sessionStored)) {
      memoryWorkspaceKey = sessionStored;
      return sessionStored;
    }
  } catch {
    // sessionStorage may be restricted in strict sandboxed frames
  }

  const fresh = generateHexKey();
  memoryWorkspaceKey = fresh;

  try {
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, fresh);
  } catch {
    // Ignore storage quota / restriction errors; in-memory key still works for session
  }

  try {
    window.sessionStorage.setItem(WORKSPACE_STORAGE_KEY, fresh);
  } catch {
    // Ignore storage quota / restriction errors
  }

  return fresh;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const workspaceKey = getOrCreateWorkspaceKey();
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'Koyomi',
      'X-Koyomi-Workspace': workspaceKey,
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
