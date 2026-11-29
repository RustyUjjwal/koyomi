import { useMemo, useState } from 'react';
import { ExternalLink, RefreshCw, Search } from 'lucide-react';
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

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <section className="bg-slate-200 border border-slate-200 rounded-xl overflow-hidden grid grid-cols-2 lg:grid-cols-4 gap-px">
        <div className="bg-white p-3.5 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Currently Watching</div>
          <div className="mt-1 sm:mt-1.5 text-xl sm:text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {user.currentCount}
          </div>
          <div className="mt-1 text-[11px] sm:text-xs text-slate-500">Shows tracked from AniList</div>
        </div>
        <div className="bg-white p-3.5 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Planning Queue</div>
          <div className="mt-1 sm:mt-1.5 text-xl sm:text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {user.planningCount}
          </div>
          <div className="mt-1 text-[11px] sm:text-xs text-slate-500">Monitored for finale alerts</div>
        </div>
        <div className="bg-white p-3.5 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Next 14 Days</div>
          <div className="mt-1 sm:mt-1.5 text-xl sm:text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {upcomingFourteenDaysCount}
          </div>
          <div className="mt-1 text-[11px] sm:text-xs text-slate-500">Scheduled episode drops</div>
        </div>
        <div className="bg-white p-3.5 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Binge-Ready Finales</div>
          <div className="mt-1 sm:mt-1.5 text-xl sm:text-2xl font-semibold text-indigo-700 font-mono tabular-nums">
            {bingeReadyCount}
          </div>
          <div className="mt-1 text-[11px] sm:text-xs text-slate-500">
            {bingeCandidates.length} planned with finale dates
          </div>
        </div>
      </section>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-5 sm:gap-6 items-start">
        {/* Left: Airing Timeline */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden min-w-0">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col gap-3.5 sm:gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Airing Timeline</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Cached episode broadcast times in your local timezone
                  {user.lastSyncedAt ? ` · Last synced ${formatRelativeTime(user.lastSyncedAt)}` : ''}
                </p>
              </div>
              <div className="grid grid-cols-2 sm:flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setTimeWindow('upcoming')}
                  className={`px-3 py-2 sm:py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    timeWindow === 'upcoming'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Upcoming
                </button>
                <button
                  type="button"
                  onClick={() => setTimeWindow('all')}
                  className={`px-3 py-2 sm:py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    timeWindow === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Recent &amp; Upcoming
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto no-scrollbar">
                {(
                  [
                    ['all', 'All Lists'],
                    ['CURRENT', 'Current'],
                    ['PLANNING', 'Planning'],
                    ['finales', 'Finales Only'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    className={`flex-1 sm:flex-none px-3 py-2 sm:py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      filter === key
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="relative flex-1 sm:max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by anime title..."
                  className="w-full pl-9 pr-3 py-2.5 sm:py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
                />
              </div>
            </div>
          </div>

          {loading ? (
            <div className="divide-y divide-slate-200">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="p-4 flex items-center gap-4 animate-pulse">
                  <div className="w-11 h-16 rounded-md bg-slate-200 shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 bg-slate-200 rounded w-1/2" />
                    <div className="h-3 bg-slate-100 rounded w-1/3" />
                  </div>
                  <div className="h-4 bg-slate-200 rounded w-20" />
                </div>
              ))}
            </div>
          ) : groupedByDay.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-medium text-slate-900">
                No airing episodes match this view
              </p>
              <p className="text-xs text-slate-500 mt-1.5 max-w-md mx-auto">
                {items.length === 0
                  ? `None of ${user.username}'s CURRENT or PLANNING titles have scheduled episode timestamps in the current 120-day window.`
                  : 'Try switching to "Recent & Upcoming", clearing your search query, or changing the list filter.'}
              </p>
              <div className="mt-5 flex items-center justify-center gap-3">
                {items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilter('all');
                      setTimeWindow('all');
                      setSearchQuery('');
                    }}
                    className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => onSync(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  Refresh from AniList
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {groupedByDay.map((group) => (
                <div key={group.key}>
                  <div className="px-4 sm:px-5 py-2.5 bg-slate-50/90 border-b border-slate-200/80 flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-slate-700">{group.heading}</h3>
                    <span className="text-xs text-slate-500 font-mono tabular-nums shrink-0">
                      {group.episodes.length}{' '}
                      {group.episodes.length === 1 ? 'episode' : 'episodes'}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {group.episodes.map((ep) => {
                      const aired = ep.airingAt <= nowSec;
                      return (
                        <div
                          key={`${ep.mediaId}-${ep.episode}`}
                          className="px-3.5 sm:px-5 py-3 sm:py-3.5 flex items-start sm:items-center gap-3 sm:gap-4 hover:bg-slate-50/70 transition-colors"
                        >
                          <ShowCover
                            coverUrl={ep.coverUrl}
                            title={ep.title}
                            accentColor={ep.coverColor}
                            size="sm"
                          />

                          <div className="min-w-0 flex-1">
                            <div className="flex items-start sm:items-center gap-1.5 sm:gap-2 min-w-0">
                              {ep.siteUrl ? (
                                <a
                                  href={ep.siteUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-sm font-medium text-slate-900 hover:text-indigo-700 line-clamp-2 sm:line-clamp-1 sm:truncate transition-colors leading-snug"
                                >
                                  {ep.title}
                                </a>
                              ) : (
                                <span className="text-sm font-medium text-slate-900 line-clamp-2 sm:line-clamp-1 sm:truncate leading-snug">
                                  {ep.title}
                                </span>
                              )}
                              {ep.siteUrl && (
                                <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5 sm:mt-0 hidden sm:block" />
                              )}
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-x-1.5 sm:gap-x-2 gap-y-0.5 text-xs text-slate-500">
                              <span className="font-mono tabular-nums text-slate-800 font-medium">
                                Ep {ep.episode}
                                {ep.totalEpisodes ? `/${ep.totalEpisodes}` : ''}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  ep.listStatus === 'CURRENT'
                                    ? 'text-slate-700 font-medium'
                                    : 'text-indigo-700 font-medium'
                                }
                              >
                                {ep.listStatus === 'CURRENT' ? 'Watching' : 'Planning'}
                              </span>
                              {ep.isFinale && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-emerald-700 font-medium">
                                    Finale
                                  </span>
                                </>
                              )}
                              {ep.format && (
                                <span className="hidden sm:inline-flex items-center gap-2">
                                  <span aria-hidden="true">·</span>
                                  <span>{ep.format.replace(/_/g, ' ')}</span>
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="text-right shrink-0 pt-0.5 sm:pt-0">
                            <div className="text-xs sm:text-sm font-medium text-slate-900 font-mono tabular-nums whitespace-nowrap">
                              {formatLocalTime(ep.airingAt)}
                            </div>
                            <div
                              className={`text-[11px] sm:text-xs font-mono tabular-nums mt-0.5 whitespace-nowrap ${
                                aired ? 'text-slate-400' : 'text-indigo-700'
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

        {/* Right: Binge-Ready Queue (PLANNING finales) */}
        <aside className="bg-white border border-slate-200 rounded-xl overflow-hidden min-w-0">
          <div className="p-4 sm:p-5 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">Binge-Ready Queue</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Planning list shows tracked for final episode completion (episode === total)
            </p>
          </div>

          {!user.hasWebhook && (
            <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <p className="text-xs text-slate-600">
                Add a Discord webhook or ntfy topic to get automatic finale pings.
              </p>
              <button
                type="button"
                onClick={onOpenWebhooks}
                className="min-h-[36px] px-2 text-xs font-medium text-indigo-700 hover:text-indigo-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Configure
              </button>
            </div>
          )}

          {loading ? (
            <div className="divide-y divide-slate-200">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="p-4 space-y-2 animate-pulse">
                  <div className="h-4 bg-slate-200 rounded w-3/4" />
                  <div className="h-3 bg-slate-100 rounded w-1/2" />
                </div>
              ))}
            </div>
          ) : bingeCandidates.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-900">No upcoming finales queued</p>
              <p className="text-xs text-slate-500 mt-1">
                When seasonal shows on {user.username}&apos;s Planning list have both a known
                episode count and finale air date on AniList, they appear here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[540px] xl:max-h-[680px] overflow-y-auto">
              {bingeCandidates.map((item) => {
                const statusLabel =
                  item.notificationStatus === 'sent'
                    ? 'Alert sent'
                    : item.notificationStatus === 'failed'
                      ? 'Delivery failed'
                      : item.notificationStatus === 'pending'
                        ? 'Ready to binge'
                        : 'Upcoming finale';

                const statusClass =
                  item.notificationStatus === 'sent'
                    ? 'text-emerald-700'
                    : item.notificationStatus === 'failed'
                      ? 'text-red-700'
                      : item.notificationStatus === 'pending'
                        ? 'text-amber-700'
                        : 'text-slate-600';

                return (
                  <div
                    key={item.mediaId}
                    className="p-3.5 sm:p-4 flex items-start gap-3 hover:bg-slate-50/70 transition-colors"
                  >
                    <ShowCover coverUrl={item.coverUrl} title={item.title} size="sm" />
                    <div className="min-w-0 flex-1">
                      {item.siteUrl ? (
                        <a
                          href={item.siteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm font-medium text-slate-900 hover:text-indigo-700 line-clamp-2 sm:truncate leading-snug"
                        >
                          {item.title}
                        </a>
                      ) : (
                        <div className="text-sm font-medium text-slate-900 line-clamp-2 sm:truncate leading-snug">
                          {item.title}
                        </div>
                      )}

                      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                        <span className="font-mono tabular-nums text-slate-700">
                          Ep {item.totalEpisodes}/{item.totalEpisodes}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-medium ${statusClass}`}>{statusLabel}</span>
                      </div>

                      <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                        {formatLocalDateTime(item.finaleAiringAt)} ({formatRelativeTime(item.finaleAiringAt)})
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
