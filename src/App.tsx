import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Calendar,
  CalendarClock,
  Database,
  Menu,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { BingeCandidate, ScheduleEpisodeItem, UserProfile } from './types.ts';
import { api, SyncResponse } from './lib/api.ts';
import { AddProfileForm } from './components/AddProfileForm.tsx';
import { CalendarFeedView } from './components/CalendarFeedView.tsx';
import { ScheduleView } from './components/ScheduleView.tsx';
import { SharedCacheView } from './components/SharedCacheView.tsx';
import { WebhooksView } from './components/WebhooksView.tsx';

type NavTab = 'schedule' | 'calendar' | 'webhooks' | 'cache';

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof CalendarClock }[] = [
  { id: 'schedule', label: 'Schedule', icon: CalendarClock },
  { id: 'calendar', label: 'Calendar Feed', icon: Calendar },
  { id: 'webhooks', label: 'Webhooks', icon: Bell },
  { id: 'cache', label: 'Shared Cache', icon: Database },
];

export default function App() {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [activeUserId, setActiveUserId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('schedule');
  const [cronSchedule, setCronSchedule] = useState('*/15 * * * *');
  const [cacheTtlMinutes, setCacheTtlMinutes] = useState(60);

  const [initialLoading, setInitialLoading] = useState(true);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [scheduleItems, setScheduleItems] = useState<ScheduleEpisodeItem[]>([]);
  const [bingeCandidates, setBingeCandidates] = useState<BingeCandidate[]>([]);

  const [syncing, setSyncing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cacheRefreshSignal, setCacheRefreshSignal] = useState(0);
  const [banner, setBanner] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  const activeUser = users.find((u) => u.id === activeUserId) || users[0] || null;

  const loadUsers = useCallback(async () => {
    try {
      const data = await api.getUsers();
      setUsers(data.users);
      setCronSchedule(data.cronSchedule);
      setCacheTtlMinutes(data.cacheTtlMinutes);
      setActiveUserId((prev) => {
        if (prev && data.users.some((u) => u.id === prev)) return prev;
        return data.users[0]?.id ?? null;
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load profiles.',
      });
    } finally {
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const loadScheduleForUser = useCallback(async (userId: number) => {
    setScheduleLoading(true);
    try {
      const data = await api.getSchedule(userId);
      setScheduleItems(data.items);
      setBingeCandidates(data.bingeCandidates);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load schedule.',
      });
    } finally {
      setScheduleLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeUser?.id) {
      void loadScheduleForUser(activeUser.id);
    } else {
      setScheduleItems([]);
      setBingeCandidates([]);
    }
  }, [activeUser?.id, loadScheduleForUser]);

  useEffect(() => {
    if (!showAddModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowAddModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAddModal]);

  const handleProfileAdded = async (res: SyncResponse) => {
    setShowAddModal(false);
    setUsers((prev) => {
      const exists = prev.some((u) => u.id === res.user.id);
      return exists ? prev.map((u) => (u.id === res.user.id ? res.user : u)) : [...prev, res.user];
    });
    setActiveUserId(res.user.id);
    setCacheRefreshSignal((n) => n + 1);
    setBanner({
      kind: 'info',
      text: `Synced ${res.sync.showsTotal} shows for ${res.user.username} (${res.sync.currentCount} Current, ${res.sync.planningCount} Planning) · ${res.sync.cacheHits} schedule cache hits · ${res.sync.apiCalls} AniList API ${res.sync.apiCalls === 1 ? 'call' : 'calls'}.`,
    });
    await loadScheduleForUser(res.user.id);
  };

  const handleSyncActive = async (forceRefresh = false) => {
    if (!activeUser) return;
    setSyncing(true);
    setBanner(null);
    try {
      const res = await api.syncUser(activeUser.id, forceRefresh);
      setUsers((prev) => prev.map((u) => (u.id === res.user.id ? res.user : u)));
      setCacheRefreshSignal((n) => n + 1);
      setBanner({
        kind: 'info',
        text: `Synced ${res.sync.showsTotal} shows for ${res.user.username} · ${res.sync.cacheHits} served from shared cache · ${res.sync.showsFetched} refreshed in ${res.sync.apiCalls} AniList API ${res.sync.apiCalls === 1 ? 'call' : 'calls'}.`,
      });
      await loadScheduleForUser(res.user.id);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'AniList sync failed.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleUserUpdated = (updated: UserProfile) => {
    setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
  };

  const handleDeleteUser = async (userToDelete: UserProfile) => {
    try {
      await api.deleteUser(userToDelete.id);
      setUsers((prev) => {
        const remaining = prev.filter((u) => u.id !== userToDelete.id);
        if (activeUserId === userToDelete.id) {
          setActiveUserId(remaining[0]?.id ?? null);
        }
        return remaining;
      });
      setCacheRefreshSignal((n) => n + 1);
      setBanner({
        kind: 'info',
        text: `Removed profile ${userToDelete.username}.`,
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to remove profile.',
      });
    }
  };

  const activeTabLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'Schedule';

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="h-14 px-5 border-b border-slate-200 flex items-center justify-between">
        <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          Koyomi
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="p-3 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="mt-auto border-t border-slate-200 p-3 space-y-2">
        <div className="px-2 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500">Tracked Profiles</span>
          <button
            type="button"
            onClick={() => {
              setShowAddModal(true);
              setMobileMenuOpen(false);
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>

        {users.length === 0 ? (
          <p className="px-2 py-2 text-xs text-slate-400">
            Profiles are private to this browser.
          </p>
        ) : (
          <>
            <div className="space-y-1 max-h-56 overflow-y-auto">
              {users.map((u) => {
                const selected = activeUser?.id === u.id;
                return (
                  <div
                    key={u.id}
                    className={`group flex items-center gap-2 px-2.5 py-2 rounded-lg transition-colors ${
                      selected ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveUserId(u.id);
                        setMobileMenuOpen(false);
                      }}
                      className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      {u.avatarUrl ? (
                        <img
                          src={u.avatarUrl}
                          alt={u.username}
                          referrerPolicy="no-referrer"
                          className="w-6 h-6 rounded-md object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-6 h-6 rounded-md bg-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center shrink-0">
                          {u.username.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-900 truncate">
                          {u.username}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {u.currentCount}C · {u.planningCount}P
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteUser(u)}
                      aria-label={`Remove ${u.username}`}
                      title={`Remove ${u.username}`}
                      className="p-1 text-slate-400 hover:text-red-700 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
            <p className="px-2 pt-1 text-[11px] text-slate-400">
              Private to this browser
            </p>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/30"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] bg-white border-r border-slate-200 h-full">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Contextual Top Bar */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-1.5 -ml-1 text-slate-600 hover:text-slate-900 rounded-md cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-400 hidden sm:inline">Koyomi</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 whitespace-nowrap">
                {activeTabLabel}
              </span>
              {activeUser && activeTab !== 'cache' && (
                <>
                  <span className="text-slate-300" aria-hidden="true">
                    /
                  </span>
                  <span className="text-slate-600 truncate">{activeUser.username}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeUser && (
              <button
                type="button"
                disabled={syncing}
                onClick={() => handleSyncActive(false)}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? 'Syncing...' : 'Sync AniList'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Profile
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1320px] w-full mx-auto space-y-6">
          {banner && (
            <div
              className={`px-4 py-3 rounded-xl border text-sm flex items-center justify-between gap-4 ${
                banner.kind === 'error'
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : 'bg-white border-slate-200 text-slate-800'
              }`}
            >
              <span>{banner.text}</span>
              <button
                type="button"
                onClick={() => setBanner(null)}
                aria-label="Dismiss notice"
                className="p-1 text-slate-400 hover:text-slate-700 shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {initialLoading ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4 animate-pulse">
              <div className="h-5 bg-slate-200 rounded w-1/3" />
              <div className="h-4 bg-slate-100 rounded w-1/2" />
              <div className="h-32 bg-slate-100 rounded w-full" />
            </div>
          ) : activeTab === 'cache' ? (
            <SharedCacheView
              refreshSignal={cacheRefreshSignal}
              onAddProfile={() => setShowAddModal(true)}
            />
          ) : !activeUser ? (
            <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-8 items-start pt-4">
              <div className="space-y-6">
                <div>
                  <h1 className="text-3xl font-bold tracking-tight text-slate-900">
                    Binge-watcher calendar and finale webhook feed for AniList
                  </h1>
                  <p className="mt-3 text-base text-slate-600 leading-relaxed max-w-xl">
                    Turn your AniList <span className="font-mono text-sm text-slate-800">CURRENT</span>{' '}
                    and <span className="font-mono text-sm text-slate-800">PLANNING</span> lists
                    into a live iCalendar subscription and automatic Discord or ntfy binge alerts.
                  </p>
                </div>

                <dl className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
                  <div className="p-5">
                    <dt className="text-sm font-semibold text-slate-900">
                      01. Shared Per-Show Schedule Cache
                    </dt>
                    <dd className="mt-1 text-sm text-slate-600">
                      Airing schedules are stored once per AniList media ID in SQLite (TTL{' '}
                      <span className="font-mono tabular-nums">{cacheTtlMinutes}m</span>), so dozens
                      of users watching the same seasonal anime share a single API call.
                    </dd>
                  </div>
                  <div className="p-5">
                    <dt className="text-sm font-semibold text-slate-900">
                      02. Standard RFC 5545 iCalendar Endpoint
                    </dt>
                    <dd className="mt-1 text-sm text-slate-600">
                      Each profile receives a private tokenized URL at{' '}
                      <span className="font-mono text-xs text-slate-800">
                        /cal/:username.ics?token=...
                      </span>{' '}
                      for Google Calendar, Apple Calendar, and Outlook polling.
                    </dd>
                  </div>
                  <div className="p-5">
                    <dt className="text-sm font-semibold text-slate-900">
                      03. Deduplicated Finale Webhooks
                    </dt>
                    <dd className="mt-1 text-sm text-slate-600">
                      A background cron (<span className="font-mono text-xs">{cronSchedule}</span>)
                      checks cached timestamps and fires a Discord or ntfy alert once{' '}
                      <span className="font-mono text-xs">episode === totalEpisodes</span> on your
                      Planning list, guarded by <span className="font-mono text-xs">sent_notifications</span>.
                    </dd>
                  </div>
                </dl>
              </div>

              <section className="bg-white border border-slate-200 rounded-xl p-6">
                <h2 className="text-lg font-semibold text-slate-900">
                  Connect an AniList Profile
                </h2>
                <p className="text-xs text-slate-500 mt-1 mb-5">
                  No OAuth login required — works with any public AniList username.
                </p>
                <AddProfileForm
                  onSuccess={handleProfileAdded}
                  submitLabel="Connect & Sync AniList"
                />
              </section>
            </div>
          ) : activeTab === 'schedule' ? (
            <ScheduleView
              user={activeUser}
              items={scheduleItems}
              bingeCandidates={bingeCandidates}
              loading={scheduleLoading}
              syncing={syncing}
              onSync={handleSyncActive}
              onOpenWebhooks={() => setActiveTab('webhooks')}
            />
          ) : activeTab === 'calendar' ? (
            <CalendarFeedView user={activeUser} onUserUpdated={handleUserUpdated} />
          ) : (
            <WebhooksView
              user={activeUser}
              cronSchedule={cronSchedule}
              onUserUpdated={handleUserUpdated}
            />
          )}
        </main>
      </div>

      {/* Add Profile Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/40"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-profile-title"
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 mb-4">
              <h2 id="add-profile-title" className="text-base font-semibold text-slate-900">
                Add AniList Profile
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close dialog"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <AddProfileForm
              onSuccess={handleProfileAdded}
              onCancel={() => setShowAddModal(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
