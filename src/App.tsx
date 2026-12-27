import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Calendar,
  CalendarClock,
  ChevronDown,
  Database,
  ExternalLink,
  Info,
  Menu,
  Moon,
  Plus,
  RefreshCw,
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

const NAV_ITEMS: { id: NavTab; label: string; shortLabel: string; icon: typeof CalendarClock }[] = [
  { id: 'schedule', label: 'Schedule', shortLabel: 'Schedule', icon: CalendarClock },
  { id: 'calendar', label: 'Calendar Feed', shortLabel: 'Calendar', icon: Calendar },
  { id: 'webhooks', label: 'Webhooks', shortLabel: 'Alerts', icon: Bell },
  { id: 'cache', label: 'Schedule Cache', shortLabel: 'Cache', icon: Database },
];

function buildFaviconDataUri(theme: 'light' | 'dark'): string {
  const bg = theme === 'dark' ? '#e06d5c' : '#b3392b';
  const fg = theme === 'dark' ? '#151411' : '#faf8f3';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${bg}"/><g stroke="${fg}" stroke-linecap="round" stroke-linejoin="round"><path d="M11 14q21 6 42 0" fill="none" stroke-width="5"/><path d="M22 18v8m20-8v8m-27 0h34v19q0 7-7 7H22q-7 0-7-7Z" fill="none" stroke-width="4"/><path d="M28 33.5 38 39l-10 5.5Z" fill="${fg}" stroke-width="3"/></g></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function KoyomiMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={`${className} shrink-0`} aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="var(--logo-bg)" />
      <g stroke="var(--logo-fg)" strokeLinecap="round" strokeLinejoin="round">
        <path d="M11 14q21 6 42 0" fill="none" strokeWidth="5" />
        <path d="M22 18v8m20-8v8m-27 0h34v19q0 7-7 7H22q-7 0-7-7Z" fill="none" strokeWidth="4" />
        <path d="M28 33.5 38 39l-10 5.5Z" fill="var(--logo-fg)" strokeWidth="3" />
      </g>
    </svg>
  );
}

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
    const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (iconLink) {
      iconLink.href = buildFaviconDataUri(theme);
    }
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

  // Escape key handling for modal & drawer
  useEffect(() => {
    if (!showAddModal && !mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowAddModal(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAddModal, mobileMenuOpen]);

  // Prevent background scrolling when drawer or modal is open on touch devices
  useEffect(() => {
    if (!showAddModal && !mobileMenuOpen && !showInfoModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [showAddModal, mobileMenuOpen, showInfoModal]);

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
      text: `Synced ${res.sync.showsTotal} shows for ${res.user.username} (${res.sync.currentCount} watching, ${res.sync.planningCount} planning) · ${res.sync.cacheHits} reused from cache · ${res.sync.apiCalls} AniList ${res.sync.apiCalls === 1 ? 'request' : 'requests'}.`,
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
        text: `Synced ${res.sync.showsTotal} shows for ${res.user.username} · ${res.sync.cacheHits} served from cache · ${res.sync.showsFetched} refreshed in ${res.sync.apiCalls} AniList ${res.sync.apiCalls === 1 ? 'request' : 'requests'}.`,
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

  const renderSidebarContent = (mode: 'drawer' | 'desktop') => (
    <div className="flex flex-col h-full">
      <div className="h-14 px-5 border-b border-rule flex items-center justify-between">
        {mode === 'drawer' ? (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            className="inline-flex items-center gap-2.5 min-h-[44px] -ml-2 px-2 rounded-[5px] text-lg font-display font-semibold tracking-tight text-ink hover:bg-sunken transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <KoyomiMark />
            Koyomi
          </button>
        ) : (
          <span className="inline-flex items-center gap-2.5 text-lg font-display font-semibold tracking-tight text-ink whitespace-nowrap shrink-0">
            <KoyomiMark />
            Koyomi
          </span>
        )}
        {mode === 'drawer' && (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center text-ink-muted hover:text-ink rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <nav className="px-3 py-5 space-y-1" aria-label="Workspace">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                if (mode === 'drawer') setMobileMenuOpen(false);
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full min-h-[44px] lg:min-h-0 flex items-center gap-2.5 px-3 py-2 text-sm rounded-[5px] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-sunken text-ink font-medium'
                  : 'text-ink-muted hover:text-ink hover:bg-sunken/60 active:bg-sunken/80'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${isActive ? 'text-accent' : 'text-ink-faint'}`}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="mt-auto px-3 py-4 border-t border-rule-subtle space-y-2.5">
        <div className="px-2 flex items-center justify-between">
          <span className="text-xs font-medium text-ink-faint">Profiles</span>
          <button
            type="button"
            onClick={() => {
              setShowAddModal(true);
              if (mode === 'drawer') setMobileMenuOpen(false);
            }}
            className="min-h-[36px] lg:min-h-0 px-1.5 inline-flex items-center gap-1 text-xs font-medium text-ink hover:text-accent transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>

        {users.length === 0 ? (
          <p className="px-2 py-1.5 text-xs text-ink-faint leading-relaxed">
            No profiles yet. Profiles stay private to this browser.
          </p>
        ) : (
          <div className="space-y-1 max-h-64 overflow-y-auto pb-1">
            {users.map((u) => {
              const selected = activeUser?.id === u.id;
              return (
                <div
                  key={u.id}
                  className={`group flex items-center gap-1.5 px-2 py-1 rounded-[5px] transition-colors ${
                    selected ? 'bg-sunken text-ink' : 'text-ink-muted hover:bg-sunken/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveUserId(u.id);
                      if (mode === 'drawer') setMobileMenuOpen(false);
                    }}
                    className="flex-1 min-w-0 min-h-[44px] lg:min-h-[36px] flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    {u.avatarUrl ? (
                      <img
                        src={u.avatarUrl}
                        alt={u.username}
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 lg:w-6 lg:h-6 rounded-[3px] object-cover border border-rule shrink-0"
                      />
                    ) : (
                      <div className="w-7 h-7 lg:w-6 lg:h-6 rounded-[3px] bg-sunken border border-rule text-ink text-xs font-medium flex items-center justify-center shrink-0">
                        {u.username.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-ink truncate">{u.username}</div>
                      <div className="text-[11px] text-ink-faint font-mono tabular-nums">
                        {u.currentCount} watching · {u.planningCount} planning
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteUser(u)}
                    aria-label={`Remove ${u.username}`}
                    title={`Remove ${u.username}`}
                    className="min-h-[44px] min-w-[44px] lg:min-h-[32px] lg:min-w-[32px] flex items-center justify-center text-ink-faint hover:text-danger opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:focus:opacity-100 transition-opacity cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="min-h-13 shrink-0 border-t border-rule px-5 flex items-center pb-safe">
        <button
          type="button"
          onClick={() => {
            setShowInfoModal(true);
            if (mode === 'drawer') setMobileMenuOpen(false);
          }}
          className="min-h-[44px] lg:min-h-0 flex items-center gap-1.5 text-xs text-ink-faint hover:text-ink transition-colors cursor-pointer"
        >
          <Info className="w-3.5 h-3.5 shrink-0" />
          <span>How your data works</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas text-ink flex">
      {/* Tablet Compact Icon Rail (768px - 1023px) */}
      <aside
        aria-label="Tablet navigation"
        className="hidden md:flex lg:hidden w-[78px] shrink-0 bg-surface border-r border-rule sticky top-0 h-screen flex-col items-center"
      >
        <div className="h-14 w-full border-b border-rule flex items-center justify-center shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Expand sidebar"
            aria-expanded={mobileMenuOpen}
            title="Expand sidebar"
            className="min-h-[44px] min-w-[44px] rounded-[5px] flex items-center justify-center hover:bg-sunken transition-colors cursor-pointer"
          >
            <KoyomiMark className="w-6 h-6" />
          </button>
        </div>

        <nav className="flex-1 w-full px-1.5 py-3 space-y-1.5" aria-label="Workspace">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full min-h-[54px] flex flex-col items-center justify-center gap-1 px-1 rounded-[5px] transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-sunken text-ink'
                    : 'text-ink-faint hover:text-ink hover:bg-sunken/60 active:bg-sunken'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-accent' : ''}`} />
                <span className="text-[10px] font-medium leading-none whitespace-nowrap">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="w-full px-1.5 py-3 border-t border-rule-subtle flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label={activeUser ? `Switch profile (${activeUser.username})` : 'Manage profiles'}
            title={activeUser ? `${activeUser.username} — switch profile` : 'Manage profiles'}
            className="min-h-[44px] min-w-[44px] rounded-[5px] flex items-center justify-center hover:bg-sunken transition-colors cursor-pointer"
          >
            {activeUser?.avatarUrl ? (
              <img
                src={activeUser.avatarUrl}
                alt={activeUser.username}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-[4px] object-cover border border-rule"
              />
            ) : activeUser ? (
              <div className="w-8 h-8 rounded-[4px] bg-sunken border border-rule text-ink text-xs font-medium flex items-center justify-center">
                {activeUser.username.slice(0, 1).toUpperCase()}
              </div>
            ) : (
              <Plus className="w-4 h-4 text-ink-muted" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowInfoModal(true)}
            aria-label="How your data works"
            title="How your data works"
            className="min-h-[44px] min-w-[44px] rounded-[5px] flex items-center justify-center text-ink-faint hover:text-ink hover:bg-sunken transition-colors cursor-pointer"
          >
            <Info className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Desktop Full Editorial Rail (>= 1024px) */}
      <aside className="hidden lg:block w-60 shrink-0 bg-surface border-r border-rule sticky top-0 h-screen">
        {renderSidebarContent('desktop')}
      </aside>

      {/* Overlay Drawer with Blur Backdrop (Mobile & Tablet < 1024px) */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/35 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside
            aria-label="Profiles and navigation"
            className="relative z-10 w-72 md:w-64 max-w-[84vw] bg-surface border-r border-rule h-full shadow-xl"
          >
            {renderSidebarContent('drawer')}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar: natural scroll on mobile so only bottom nav is fixed; sticky on md+ */}
        <header className="min-h-14 bg-canvas/95 backdrop-blur-sm border-b border-rule px-3 sm:px-6 lg:px-10 flex items-center justify-between gap-2 sm:gap-3 md:sticky md:top-0 z-20">
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open profiles and menu"
              className="md:hidden min-h-[44px] min-w-[44px] -ml-1.5 flex items-center justify-center text-ink-muted hover:text-ink rounded-md cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="md:hidden inline-flex items-center gap-1.5 font-display font-semibold text-ink shrink-0">
                <KoyomiMark />
                <span className={activeUser ? 'hidden sm:inline' : ''}>Koyomi</span>
              </span>
              <span className="font-medium text-ink whitespace-nowrap hidden md:inline">
                {activeTabLabel}
              </span>
              {activeUser && (
                <>
                  <span className="text-ink-faint hidden md:inline" aria-hidden="true">
                    /
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(true)}
                    className="lg:pointer-events-none inline-flex items-center gap-1 min-h-[40px] lg:min-h-0 px-1.5 lg:px-0 -mx-1.5 lg:mx-0 rounded-[4px] text-xs sm:text-sm text-ink-muted hover:text-ink lg:hover:text-ink-muted truncate max-w-[140px] sm:max-w-[220px] cursor-pointer lg:cursor-default"
                    aria-label={`Active profile: ${activeUser.username}. Tap to switch.`}
                  >
                    <span className="truncate">{activeUser.username}</span>
                    <ChevronDown className="w-3.5 h-3.5 text-ink-faint shrink-0 lg:hidden" />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] lg:min-h-[34px] lg:min-w-[34px] text-ink-muted hover:text-ink hover:bg-sunken rounded-[5px] transition-colors shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setShowInfoModal(true)}
              aria-label="Data and privacy info"
              title="How your data is stored"
              className="hidden lg:inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink hover:bg-sunken rounded-[5px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Info className="w-3.5 h-3.5" />
              <span>Privacy</span>
            </button>
            {activeUser && (
              <button
                type="button"
                disabled={syncing}
                onClick={() => handleSyncActive(false)}
                aria-label="Sync AniList"
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-[34px] px-3 sm:px-3.5 py-1.5 text-xs font-medium bg-cta text-cta-fg rounded-[5px] hover:bg-cta-hover disabled:opacity-55 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{syncing ? 'Syncing...' : 'Sync'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              aria-label="Add Profile"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] lg:min-h-[34px] lg:min-w-0 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-ink bg-surface border border-rule rounded-[5px] hover:bg-sunken transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">Add profile</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:px-10 lg:py-8 pb-24 md:pb-10 lg:pb-12 max-w-[1240px] w-full mx-auto space-y-6 sm:space-y-8">
          {banner && (
            <div
              className={`px-4 py-3 rounded-[5px] border text-xs sm:text-sm flex items-start sm:items-center justify-between gap-3 ${
                banner.kind === 'error'
                  ? 'bg-danger-soft border-danger/30 text-danger'
                  : 'bg-surface border-rule text-ink-muted'
              }`}
            >
              <span className="leading-relaxed">{banner.text}</span>
              <button
                type="button"
                onClick={() => setBanner(null)}
                aria-label="Dismiss notice"
                className="min-h-[40px] min-w-[40px] -my-2 -mr-2 flex items-center justify-center text-ink-faint hover:text-ink shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {initialLoading ? (
            <div className="py-12 space-y-4 animate-pulse">
              <div className="h-7 bg-sunken rounded w-1/3" />
              <div className="h-4 bg-sunken rounded w-1/2" />
              <div className="h-40 bg-sunken rounded w-full mt-6" />
            </div>
          ) : activeTab === 'cache' ? (
            <SharedCacheView
              refreshSignal={cacheRefreshSignal}
              onAddProfile={() => setShowAddModal(true)}
            />
          ) : !activeUser ? (
            <div className="grid grid-cols-1 md:grid-cols-[1.05fr_0.95fr] lg:grid-cols-[1.2fr_0.95fr] gap-8 md:gap-10 lg:gap-16 items-start pt-1 md:pt-4 lg:pt-8">
              <div className="order-2 md:order-1 space-y-7">
                <div className="space-y-3.5">
                  <p className="text-xs font-medium text-accent">
                    AniList airing calendar &amp; finale alerts
                  </p>
                  <h1 className="text-3xl md:text-[2.15rem] lg:text-[2.75rem] font-display font-medium tracking-tight text-ink leading-[1.12] max-w-xl">
                    Know the exact hour a season ends.
                  </h1>
                  <p className="text-sm sm:text-base text-ink-muted leading-relaxed max-w-lg">
                    Koyomi turns your AniList Watching and Planning lists into a calm, private
                    calendar feed and sends a single ping when a show finishes airing and is ready
                    to binge.
                  </p>
                </div>

                <dl className="divide-y divide-rule border-t border-b border-rule max-w-lg">
                  <div className="py-4 sm:py-5">
                    <dt className="text-sm font-medium text-ink">
                      One private calendar subscription
                    </dt>
                    <dd className="mt-1 text-xs sm:text-sm text-ink-muted leading-relaxed">
                      Paste your unique <span className="font-mono text-xs text-ink">.ics</span>{' '}
                      address into Google Calendar, Apple Calendar, or Outlook and let episode
                      airings stay current automatically.
                    </dd>
                  </div>
                  <div className="py-4 sm:py-5">
                    <dt className="text-sm font-medium text-ink">
                      Quiet alerts when a series completes
                    </dt>
                    <dd className="mt-1 text-xs sm:text-sm text-ink-muted leading-relaxed">
                      Connect a Discord webhook or ntfy topic to hear once when the final episode of
                      a show on your Planning list airs, checked every{' '}
                      <span className="tabular-nums">15</span> minutes ({cronSchedule}).
                    </dd>
                  </div>
                  <div className="py-4 sm:py-5">
                    <dt className="text-sm font-medium text-ink">Shared broadcast schedules</dt>
                    <dd className="mt-1 text-xs sm:text-sm text-ink-muted leading-relaxed">
                      Air dates are cached once per anime for{' '}
                      <span className="tabular-nums">{cacheTtlMinutes}</span> minutes, keeping
                      syncs fast and gentle on AniList.
                    </dd>
                  </div>
                </dl>
              </div>

              <section className="order-1 md:order-2 bg-surface border border-rule rounded-md p-5 sm:p-6 lg:p-7">
                <h2 className="text-xl font-display font-medium text-ink">
                  Connect an AniList profile
                </h2>
                <p className="text-xs sm:text-sm text-ink-muted mt-1.5 mb-5 leading-relaxed">
                  No sign-in required. Works with any public username, numeric user ID, or profile
                  URL.
                </p>
                <AddProfileForm onSuccess={handleProfileAdded} submitLabel="Connect & sync" />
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

        <footer className="mt-auto border-t border-rule px-4 sm:px-6 lg:px-10 py-4 mb-16 md:mb-0">
          <div className="max-w-[1240px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-ink-faint">
            <span>Koyomi · Unofficial AniList airing calendar</span>
            <div className="flex items-center gap-5 shrink-0">
              <a
                href="https://github.com/RustyUjjwal/koyomi"
                target="_blank"
                rel="noreferrer"
                className="min-h-[36px] sm:min-h-0 hover:text-ink transition-colors inline-flex items-center gap-1"
              >
                GitHub <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href="https://github.com/RustyUjjwal/koyomi/blob/main/LICENSE"
                target="_blank"
                rel="noreferrer"
                className="min-h-[36px] sm:min-h-0 hover:text-ink transition-colors inline-flex items-center gap-1"
              >
                MIT License <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href="https://anilist.co"
                target="_blank"
                rel="noreferrer"
                className="min-h-[36px] sm:min-h-0 hover:text-ink transition-colors inline-flex items-center gap-1"
              >
                AniList <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </footer>

        {/* Mobile Bottom Tab Bar (< 768px only) */}
        <nav
          aria-label="Primary navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-surface/95 backdrop-blur-md border-t border-rule pb-safe"
        >
          <div className="grid grid-cols-4 h-[60px]">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors cursor-pointer ${
                    isActive ? 'text-accent' : 'text-ink-faint active:text-ink'
                  }`}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 inset-x-5 h-[2px] bg-accent"
                    />
                  )}
                  <Icon className="w-[18px] h-[18px] shrink-0" />
                  <span className="text-[11px] font-medium leading-none whitespace-nowrap">
                    {item.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Add Profile Modal (Bottom sheet on mobile, centered dialog on tablet/desktop) */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-6 bg-black/45 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-profile-title"
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="w-full md:max-w-lg bg-surface border-t md:border border-rule rounded-t-xl md:rounded-md p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] md:pb-6 max-h-[90dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-rule rounded-full mx-auto mb-4 md:hidden" />
            <div className="flex items-center justify-between gap-4 mb-5">
              <h2 id="add-profile-title" className="text-lg font-display font-medium text-ink">
                Add AniList profile
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close dialog"
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center text-ink-faint hover:text-ink rounded-md cursor-pointer"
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
