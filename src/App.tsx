import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Calendar,
  CalendarClock,
  Database,
  ExternalLink,
  Info,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { BingeCandidate, ScheduleEpisodeItem, UserProfile } from './types.ts';
import { api, SyncResponse } from './lib/api.ts';
import { AddProfileForm } from './components/AddProfileForm.tsx';
import { CalendarFeedView } from './components/CalendarFeedView.tsx';
import { PrivacyInfoModal } from './components/PrivacyInfoModal.tsx';
import { ScheduleView } from './components/ScheduleView.tsx';
import { SharedCacheView } from './components/SharedCacheView.tsx';
import { WebhooksView } from './components/WebhooksView.tsx';

type NavTab = 'schedule' | 'calendar' | 'webhooks' | 'cache';

const NAV_ITEMS: { id: NavTab; label: string; mobileLabel: string; icon: typeof CalendarClock }[] = [
  { id: 'schedule', label: 'Schedule', mobileLabel: 'Schedule', icon: CalendarClock },
  { id: 'calendar', label: 'Calendar Feed', mobileLabel: 'Calendar', icon: Calendar },
  { id: 'webhooks', label: 'Webhooks', mobileLabel: 'Webhooks', icon: Bell },
  { id: 'cache', label: 'Shared Cache', mobileLabel: 'Cache', icon: Database },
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
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cacheRefreshSignal, setCacheRefreshSignal] = useState(0);
  const [banner, setBanner] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('koyomi-theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      /* storage unavailable */
    }
    return 'light';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('koyomi-theme', theme);
    } catch {
      /* storage unavailable */
    }
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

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
          className="lg:hidden min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
        >
          <X className="w-5 h-5" />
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
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-red-700 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:focus:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => {
                setShowInfoModal(true);
                setMobileMenuOpen(false);
              }}
              className="w-full px-2 pt-1 flex items-center gap-1.5 text-[11px] text-slate-500 hover:text-indigo-700 transition-colors cursor-pointer"
            >
              <Info className="w-3.5 h-3.5 shrink-0" />
              <span>Private to this browser · How data works</span>
            </button>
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
        {/* Contextual Top Bar (scrolls naturally on mobile so fixed bottom nav stays well under 15% sticky cap) */}
        <header className="h-14 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 lg:sticky lg:top-0 z-20">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open profiles and menu"
              className="lg:hidden min-h-[44px] min-w-[44px] -ml-1.5 flex items-center justify-center text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-1.5 sm:gap-2 text-sm min-w-0 truncate">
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
                  <span className="text-slate-600 truncate max-w-[110px] sm:max-w-[200px]">
                    {activeUser.username}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:text-slate-900 hover:bg-slate-50 transition-colors shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setShowInfoModal(true)}
              aria-label="Data and privacy info"
              title="How your data is stored"
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 px-2 sm:px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:text-slate-900 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Info className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden md:inline">Info</span>
            </button>
            {activeUser && (
              <button
                type="button"
                disabled={syncing}
                onClick={() => handleSyncActive(false)}
                aria-label="Sync AniList"
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 sm:px-3.5 py-2 text-xs font-medium text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{syncing ? 'Syncing...' : 'Sync AniList'}</span>
                <span className="sm:hidden">{syncing ? 'Sync...' : 'Sync'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              aria-label="Add Profile"
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 px-2.5 sm:px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">Add Profile</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 px-3.5 py-4 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-[1320px] w-full mx-auto space-y-5 sm:space-y-6">
          {banner && (
            <div
              className={`px-3.5 sm:px-4 py-3 rounded-xl border text-xs sm:text-sm flex items-start sm:items-center justify-between gap-3 ${
                banner.kind === 'error'
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : 'bg-white border-slate-200 text-slate-800'
              }`}
            >
              <span className="leading-relaxed">{banner.text}</span>
              <button
                type="button"
                onClick={() => setBanner(null)}
                aria-label="Dismiss notice"
                className="p-1.5 -mr-1 text-slate-400 hover:text-slate-700 shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {initialLoading ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-4 animate-pulse">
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
            <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-6 lg:gap-8 items-start pt-1 sm:pt-4">
              <div className="order-2 lg:order-1 space-y-5 sm:space-y-6">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                    Binge-watcher calendar and finale webhook feed for AniList
                  </h1>
                  <p className="mt-2.5 sm:mt-3 text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
                    Turn your AniList <span className="font-mono text-xs sm:text-sm text-slate-800">CURRENT</span>{' '}
                    and <span className="font-mono text-xs sm:text-sm text-slate-800">PLANNING</span> lists
                    into a live iCalendar subscription and automatic Discord or ntfy binge alerts.
                  </p>
                </div>

                <dl className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
                  <div className="p-4 sm:p-5">
                    <dt className="text-sm font-semibold text-slate-900">
                      01. Shared Per-Show Schedule Cache
                    </dt>
                    <dd className="mt-1 text-xs sm:text-sm text-slate-600 leading-relaxed">
                      Airing schedules are stored once per AniList media ID in SQLite (TTL{' '}
                      <span className="font-mono tabular-nums">{cacheTtlMinutes}m</span>), so dozens
                      of users watching the same seasonal anime share a single API call.
                    </dd>
                  </div>
                  <div className="p-4 sm:p-5">
                    <dt className="text-sm font-semibold text-slate-900">
                      02. Standard RFC 5545 iCalendar Endpoint
                    </dt>
                    <dd className="mt-1 text-xs sm:text-sm text-slate-600 leading-relaxed">
                      Each profile receives a private tokenized URL at{' '}
                      <span className="font-mono text-xs text-slate-800 break-all">
                        /cal/:username.ics?token=...
                      </span>{' '}
                      for Google Calendar, Apple Calendar, and Outlook polling.
                    </dd>
                  </div>
                  <div className="p-4 sm:p-5">
                    <dt className="text-sm font-semibold text-slate-900">
                      03. Deduplicated Finale Webhooks
                    </dt>
                    <dd className="mt-1 text-xs sm:text-sm text-slate-600 leading-relaxed">
                      A background cron (<span className="font-mono text-xs">{cronSchedule}</span>)
                      checks cached timestamps and fires a Discord or ntfy alert once{' '}
                      <span className="font-mono text-xs">episode === totalEpisodes</span> on your
                      Planning list, guarded by <span className="font-mono text-xs">sent_notifications</span>.
                    </dd>
                  </div>
                </dl>
              </div>

              <section className="order-1 lg:order-2 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
                <h2 className="text-lg font-semibold text-slate-900">
                  Connect an AniList Profile
                </h2>
                <p className="text-xs text-slate-500 mt-1 mb-5">
                  No OAuth login required — works with any public AniList username, user ID, or URL.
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

        <footer className="border-t border-slate-200 bg-slate-50 py-8 px-6 mb-16 lg:mb-0">
          <div className="max-w-[1320px] mx-auto flex flex-col items-center justify-between gap-6 text-xs font-mono text-slate-400 text-center">
            <div className="flex flex-col items-center gap-4">
              <div className="flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-3">
                <ShieldCheck className="w-5 h-5 text-slate-400 shrink-0 mb-1 sm:mb-0" />
                <span className="leading-relaxed">
                  Koyomi © 2026. Profiles stay private to this browser.
                </span>
              </div>
              <div className="flex flex-col sm:flex-row justify-center items-center gap-1.5 sm:gap-4 text-center">
                <span className="leading-relaxed px-4 sm:px-0">UNOFFICIAL ANILIST CALENDAR &amp; WEBHOOK FEED</span>
                <span className="hidden sm:inline opacity-50">●</span>
                <span className="leading-relaxed px-4 sm:px-0">POWERED BY ANILIST GRAPHQL</span>
              </div>
            </div>

            <div className="flex flex-row items-center justify-center gap-6 mt-2">
              <a
                href="https://anilist.co"
                target="_blank"
                rel="noreferrer"
                className="text-slate-500 hover:text-slate-700 transition-colors flex items-center gap-1.5"
              >
                AniList.co <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </footer>
        {/* Mobile Bottom Tab Bar */}
        <nav
          aria-label="Primary navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
        >
          <div className="grid grid-cols-4 h-15">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors cursor-pointer ${
                    isActive
                      ? 'text-indigo-700'
                      : 'text-slate-500 active:text-slate-900'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span className="text-[11px] font-medium leading-none whitespace-nowrap">
                    {item.mobileLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Add Profile Modal (Bottom Sheet on mobile, centered dialog on sm+) */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/40"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-profile-title"
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white border-t sm:border border-slate-200 rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:pb-6 max-h-[90dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-center justify-between gap-4 mb-4">
              <h2 id="add-profile-title" className="text-base font-semibold text-slate-900">
                Add AniList Profile
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close dialog"
                className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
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
      <PrivacyInfoModal open={showInfoModal} onClose={() => setShowInfoModal(false)} />
    </div>
  );
}
