import { useMemo, useState } from 'react';
import { ExternalLink, RefreshCw, Search, X } from 'lucide-react';
import type { BingeCandidate, ScheduleEpisodeItem, UserProfile } from '../types.ts';
import {
  dayKey,
  formatLocalDateTime,
  formatLocalDayHeading,
  formatLocalTime,
  formatRelativeTime,
} from '../lib/format.ts';
import { ShowCover } from './ShowCover.tsx';

interface ScheduleViewProps {
  user: UserProfile;
  items: ScheduleEpisodeItem[];
  bingeCandidates: BingeCandidate[];
  loading: boolean;
  syncing: boolean;
  onSync: (forceRefresh?: boolean) => void;
  onOpenWebhooks: () => void;
}

type ListFilter = 'all' | 'CURRENT' | 'PLANNING' | 'finales';
type TimeWindow = 'upcoming' | 'all';
type MobilePane = 'timeline' | 'finales';

function formatShortDayChip(unixSec: number): { top: string; bottom: string } {
  const d = new Date(unixSec * 1000);
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isToday) {
    return { top: 'Today', bottom: String(d.getDate()) };
  }
  return {
    top: d.toLocaleDateString(undefined, { weekday: 'short' }),
    bottom: String(d.getDate()),
  };
}

export function ScheduleView({
  user,
  items,
  bingeCandidates,
  loading,
  syncing,
  onSync,
  onOpenWebhooks,
}: ScheduleViewProps) {
  const [filter, setFilter] = useState<ListFilter>('all');
  const [timeWindow, setTimeWindow] = useState<TimeWindow>('upcoming');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDay, setSelectedDay] = useState<string>('all');
  const [mobilePane, setMobilePane] = useState<MobilePane>('timeline');

  const nowSec = Math.floor(Date.now() / 1000);

  const upcomingFourteenDaysCount = useMemo(() => {
    const horizon = nowSec + 14 * 24 * 60 * 60;
    return items.filter((item) => item.airingAt >= nowSec && item.airingAt <= horizon).length;
  }, [items, nowSec]);

  const bingeReadyCount = useMemo(
    () => bingeCandidates.filter((c) => c.hasAired).length,
    [bingeCandidates]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (timeWindow === 'upcoming' && item.airingAt < nowSec - 3600) {
        return false;
      }
      if (filter === 'CURRENT' && item.listStatus !== 'CURRENT') return false;
      if (filter === 'PLANNING' && item.listStatus !== 'PLANNING') return false;
      if (filter === 'finales' && !item.isFinale) return false;
      if (q) {
        const hay = `${item.title} ${item.titleRomaji} ${item.titleEnglish || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, filter, timeWindow, searchQuery, nowSec]);

  const groupedByDay = useMemo(() => {
    const map = new Map<string, { heading: string; firstTs: number; episodes: ScheduleEpisodeItem[] }>();
    for (const ep of filteredItems) {
      const key = dayKey(ep.airingAt);
      const existing = map.get(key);
      if (existing) {
        existing.episodes.push(ep);
      } else {
        map.set(key, {
          heading: formatLocalDayHeading(ep.airingAt),
          firstTs: ep.airingAt,
          episodes: [ep],
        });
      }
    }
    return Array.from(map.entries()).map(([key, val]) => ({ key, ...val }));
  }, [filteredItems]);

  const activeDayKey =
    selectedDay !== 'all' && groupedByDay.some((g) => g.key === selectedDay) ? selectedDay : 'all';

  const visibleGroups =
    activeDayKey === 'all' ? groupedByDay : groupedByDay.filter((g) => g.key === activeDayKey);

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Open Typographic Summary Row: 2x2 on phones, single 4-col row on tablet+ */}
      <section
        aria-label="Schedule summary"
        className="pb-5 sm:pb-6 border-b border-rule grid grid-cols-2 sm:grid-cols-4 gap-y-5 gap-x-5 sm:gap-x-6 lg:gap-x-10"
      >
        <div>
          <div className="text-xs text-ink-faint">Watching</div>
          <div className="mt-1 text-2xl sm:text-[1.75rem] font-display font-medium text-ink tabular-nums leading-none">
            {user.currentCount}
          </div>
          <div className="mt-1.5 text-xs text-ink-muted">Active shows</div>
        </div>
        <div>
          <div className="text-xs text-ink-faint">Planning</div>
          <div className="mt-1 text-2xl sm:text-[1.75rem] font-display font-medium text-ink tabular-nums leading-none">
            {user.planningCount}
          </div>
          <div className="mt-1.5 text-xs text-ink-muted">Tracked for finales</div>
        </div>
        <div>
          <div className="text-xs text-ink-faint">Next 14 days</div>
          <div className="mt-1 text-2xl sm:text-[1.75rem] font-display font-medium text-ink tabular-nums leading-none">
            {upcomingFourteenDaysCount}
          </div>
          <div className="mt-1.5 text-xs text-ink-muted">Upcoming episodes</div>
        </div>
        <div>
          <div className="text-xs text-ink-faint">Binge-ready</div>
          <div className="mt-1 text-2xl sm:text-[1.75rem] font-display font-medium text-accent tabular-nums leading-none">
            {bingeReadyCount}
          </div>
          <div className="mt-1.5 text-xs text-ink-muted tabular-nums">
            {bingeCandidates.length} with finale dates
          </div>
        </div>
      </section>

      {/* Mobile & Portrait-Tablet Pane Switcher (< 1280px) */}
      <div className="xl:hidden grid grid-cols-2 p-1 bg-sunken rounded-[5px]">
        <button
          type="button"
          onClick={() => setMobilePane('timeline')}
          className={`min-h-[44px] px-3 text-xs sm:text-sm font-medium rounded-[4px] transition-colors whitespace-nowrap cursor-pointer ${
            mobilePane === 'timeline' ? 'bg-surface text-ink' : 'text-ink-muted hover:text-ink'
          }`}
        >
          Timeline ({filteredItems.length})
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('finales')}
          className={`min-h-[44px] px-3 text-xs sm:text-sm font-medium rounded-[4px] transition-colors whitespace-nowrap cursor-pointer ${
            mobilePane === 'finales' ? 'bg-surface text-ink' : 'text-ink-muted hover:text-ink'
          }`}
        >
          Finale watch ({bingeCandidates.length})
        </button>
      </div>

      {/* Main Split Editorial Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-10 xl:gap-12 items-start">
        {/* Left: Airing Ledger */}
        <section
          className={`min-w-0 space-y-5 ${mobilePane === 'finales' ? 'hidden xl:block' : 'block'}`}
        >
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <h1 className="text-2xl font-display font-medium tracking-tight text-ink">
                  Airing schedule
                </h1>
                <p className="text-xs sm:text-sm text-ink-muted mt-1">
                  Broadcast times in your local timezone
                  {user.lastSyncedAt ? ` · Updated ${formatRelativeTime(user.lastSyncedAt)}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-5 border-b border-rule sm:border-b-0 self-start">
                {(
                  [
                    ['upcoming', 'Upcoming'],
                    ['all', 'Recent & upcoming'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setTimeWindow(key);
                      setSelectedDay('all');
                    }}
                    className={`min-h-[40px] sm:min-h-0 pb-1.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      timeWindow === key
                        ? 'border-ink text-ink'
                        : 'border-transparent text-ink-faint hover:text-ink'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-rule">
              <div className="flex items-center gap-1 p-1 bg-sunken rounded-[5px] overflow-x-auto no-scrollbar touch-scroll">
                {(
                  [
                    ['all', 'All'],
                    ['CURRENT', 'Watching'],
                    ['PLANNING', 'Planning'],
                    ['finales', 'Finales'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setFilter(key);
                      setSelectedDay('all');
                    }}
                    className={`flex-1 sm:flex-none min-h-[40px] lg:min-h-0 px-3 py-1.5 text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      filter === key ? 'bg-surface text-ink' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="relative flex-1 sm:max-w-[260px]">
                <Search className="w-4 h-4 text-ink-faint absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search titles..."
                  aria-label="Filter by anime title"
                  className="w-full min-h-[44px] lg:min-h-0 pl-9 pr-9 py-2 lg:py-1.5 text-base md:text-sm bg-surface border border-rule rounded-[5px] text-ink placeholder:text-ink-faint focus:outline-none focus:border-accent"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="min-h-[40px] min-w-[40px] absolute right-0.5 top-1/2 -translate-y-1/2 flex items-center justify-center text-ink-faint hover:text-ink cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Horizontal Touch Day Jump Scroller */}
            {groupedByDay.length > 1 && (
              <div
                aria-label="Jump to day"
                className="flex items-center gap-2 overflow-x-auto no-scrollbar touch-scroll snap-x snap-mandatory pb-1 -mx-4 px-4 sm:mx-0 sm:px-0"
              >
                <button
                  type="button"
                  onClick={() => setSelectedDay('all')}
                  className={`snap-start min-h-[44px] px-3.5 rounded-[5px] border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeDayKey === 'all'
                      ? 'bg-cta text-cta-fg border-cta'
                      : 'bg-surface text-ink-muted border-rule hover:text-ink'
                  }`}
                >
                  All days
                </button>
                {groupedByDay.slice(0, 21).map((group) => {
                  const chip = formatShortDayChip(group.firstTs);
                  const active = activeDayKey === group.key;
                  return (
                    <button
                      key={group.key}
                      type="button"
                      onClick={() => setSelectedDay(active ? 'all' : group.key)}
                      className={`snap-start min-h-[44px] min-w-[54px] px-2.5 py-1 rounded-[5px] border flex flex-col items-center justify-center leading-tight transition-colors shrink-0 cursor-pointer ${
                        active
                          ? 'bg-cta text-cta-fg border-cta'
                          : 'bg-surface text-ink-muted border-rule hover:text-ink'
                      }`}
                    >
                      <span className="text-[10px] font-medium opacity-80">{chip.top}</span>
                      <span className="text-xs font-mono tabular-nums font-medium mt-0.5">
                        {chip.bottom}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {loading ? (
            <div className="divide-y divide-rule-subtle">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="py-4 flex items-center gap-4 animate-pulse">
                  <div className="w-10 h-14 rounded-[3px] bg-sunken shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 bg-sunken rounded w-1/2" />
                    <div className="h-3 bg-sunken rounded w-1/3" />
                  </div>
                  <div className="h-4 bg-sunken rounded w-16" />
                </div>
              ))}
            </div>
          ) : visibleGroups.length === 0 ? (
            <div className="py-12 text-center border-b border-rule">
              <p className="text-base font-display font-medium text-ink">
                No episodes match this view
              </p>
              <p className="text-xs sm:text-sm text-ink-muted mt-1.5 max-w-md mx-auto leading-relaxed">
                {items.length === 0
                  ? `None of ${user.username}'s Watching or Planning shows have scheduled air times in the next 120 days.`
                  : 'Try showing recent episodes, clearing the search, or switching list filters.'}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                {items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilter('all');
                      setTimeWindow('all');
                      setSearchQuery('');
                      setSelectedDay('all');
                    }}
                    className="min-h-[44px] lg:min-h-0 px-4 py-2 text-xs font-medium text-ink bg-surface border border-rule rounded-[5px] hover:bg-sunken transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Reset filters
                  </button>
                )}
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => onSync(true)}
                  className="min-h-[44px] lg:min-h-0 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-cta text-cta-fg rounded-[5px] hover:bg-cta-hover disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  Refresh schedule
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-7">
              {visibleGroups.map((group) => (
                <div key={group.key}>
                  <div className="pb-2 border-b border-rule flex items-baseline justify-between gap-2">
                    <h2 className="text-base sm:text-lg font-display font-medium text-ink">
                      {group.heading}
                    </h2>
                    <span className="text-xs text-ink-faint tabular-nums shrink-0">
                      {group.episodes.length}{' '}
                      {group.episodes.length === 1 ? 'episode' : 'episodes'}
                    </span>
                  </div>
                  <div className="divide-y divide-rule-subtle">
                    {group.episodes.map((ep) => {
                      const aired = ep.airingAt <= nowSec;
                      return (
                        <div
                          key={`${ep.mediaId}-${ep.episode}`}
                          className="min-h-[68px] py-3.5 flex items-start sm:items-center gap-3.5 sm:gap-4 hover:bg-surface/70 active:bg-sunken/50 -mx-2 px-2 rounded-[4px] transition-colors"
                        >
                          <ShowCover
                            coverUrl={ep.coverUrl}
                            title={ep.title}
                            accentColor={ep.coverColor}
                            size="sm"
                          />

                          <div className="min-w-0 flex-1">
                            <div className="flex items-start sm:items-center gap-1.5 min-w-0">
                              {ep.siteUrl ? (
                                <a
                                  href={ep.siteUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-sm font-medium text-ink hover:text-accent line-clamp-2 sm:line-clamp-1 sm:truncate transition-colors leading-snug"
                                >
                                  {ep.title}
                                </a>
                              ) : (
                                <span className="text-sm font-medium text-ink line-clamp-2 sm:line-clamp-1 sm:truncate leading-snug">
                                  {ep.title}
                                </span>
                              )}
                              {ep.siteUrl && (
                                <ExternalLink className="w-3 h-3 text-ink-faint shrink-0 hidden sm:block" />
                              )}
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
                              <span className="font-mono tabular-nums text-ink">
                                Ep {ep.episode}
                                {ep.totalEpisodes ? `/${ep.totalEpisodes}` : ''}
                              </span>
                              <span aria-hidden="true" className="text-ink-faint">
                                ·
                              </span>
                              <span>
                                {ep.listStatus === 'CURRENT' ? 'Watching' : 'Planning'}
                              </span>
                              {ep.isFinale && (
                                <>
                                  <span aria-hidden="true" className="text-ink-faint">
                                    ·
                                  </span>
                                  <span className="text-accent font-medium">Finale</span>
                                </>
                              )}
                              {ep.format && (
                                <span className="hidden sm:inline-flex items-center gap-2 text-ink-faint">
                                  <span aria-hidden="true">·</span>
                                  <span>{ep.format.replace(/_/g, ' ')}</span>
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="text-right shrink-0 pt-0.5 sm:pt-0">
                            <div className="text-xs sm:text-sm font-mono tabular-nums text-ink whitespace-nowrap">
                              {formatLocalTime(ep.airingAt)}
                            </div>
                            <div
                              className={`text-[11px] sm:text-xs tabular-nums mt-0.5 whitespace-nowrap ${
                                aired ? 'text-ink-faint' : 'text-accent'
                              }`}
                            >
                              {formatRelativeTime(ep.airingAt)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right: Binge-Ready Rail (full tab pane on mobile/tablet; side column on xl+) */}
        <aside
          className={`xl:border-l xl:border-rule xl:pl-8 min-w-0 space-y-4 ${
            mobilePane === 'timeline' ? 'hidden xl:block' : 'block'
          }`}
        >
          <div className="pb-3 border-b border-rule">
            <h2 className="text-xl xl:text-lg font-display font-medium text-ink">Finale watch</h2>
            <p className="text-xs sm:text-sm xl:text-xs text-ink-muted mt-1 leading-relaxed">
              Shows on your Planning list tracked for their final episode.
            </p>
          </div>

          {!user.hasWebhook && (
            <div className="pb-4 border-b border-rule-subtle flex items-center justify-between gap-3">
              <p className="text-xs text-ink-muted leading-relaxed">
                Add a Discord webhook or ntfy topic to get notified automatically.
              </p>
              <button
                type="button"
                onClick={onOpenWebhooks}
                className="min-h-[44px] xl:min-h-0 px-1 text-xs font-medium text-accent hover:text-accent-hover underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Set up
              </button>
            </div>
          )}

          {loading ? (
            <div className="divide-y divide-rule-subtle">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="py-3.5 space-y-2 animate-pulse">
                  <div className="h-4 bg-sunken rounded w-3/4" />
                  <div className="h-3 bg-sunken rounded w-1/2" />
                </div>
              ))}
            </div>
          ) : bingeCandidates.length === 0 ? (
            <div className="py-8">
              <p className="text-sm font-medium text-ink">No finales queued yet</p>
              <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                Seasonal shows on {user.username}&apos;s Planning list appear here once AniList
                publishes a total episode count and finale date.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 md:gap-x-8 divide-y md:divide-y-0 xl:divide-y divide-rule-subtle xl:max-h-[700px] xl:overflow-y-auto xl:pr-1">
              {bingeCandidates.map((item) => {
                const statusLabel =
                  item.notificationStatus === 'sent'
                    ? 'Alert sent'
                    : item.notificationStatus === 'failed'
                      ? 'Delivery failed'
                      : item.notificationStatus === 'pending'
                        ? 'Ready to binge'
                        : 'Upcoming';

                const statusClass =
                  item.notificationStatus === 'sent'
                    ? 'text-positive'
                    : item.notificationStatus === 'failed'
                      ? 'text-danger'
                      : item.notificationStatus === 'pending'
                        ? 'text-accent'
                        : 'text-ink-muted';

                return (
                  <div
                    key={item.mediaId}
                    className="py-3.5 md:border-b md:border-rule-subtle xl:border-b-0 flex items-start gap-3"
                  >
                    <ShowCover coverUrl={item.coverUrl} title={item.title} size="sm" />
                    <div className="min-w-0 flex-1">
                      {item.siteUrl ? (
                        <a
                          href={item.siteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm font-medium text-ink hover:text-accent line-clamp-2 sm:truncate leading-snug transition-colors"
                        >
                          {item.title}
                        </a>
                      ) : (
                        <div className="text-sm font-medium text-ink line-clamp-2 sm:truncate leading-snug">
                          {item.title}
                        </div>
                      )}

                      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
                        <span className="font-mono tabular-nums text-ink">
                          Ep {item.totalEpisodes}/{item.totalEpisodes}
                        </span>
                        <span aria-hidden="true" className="text-ink-faint">
                          ·
                        </span>
                        <span className={`font-medium ${statusClass}`}>{statusLabel}</span>
                      </div>

                      <div className="mt-1 text-xs text-ink-faint tabular-nums">
                        {formatLocalDateTime(item.finaleAiringAt)} (
                        {formatRelativeTime(item.finaleAiringAt)})
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
