import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, X } from 'lucide-react';
import type { CacheOverview } from '../types.ts';
import { api } from '../lib/api.ts';
import { formatLocalDateTime, formatRelativeTime } from '../lib/format.ts';

interface SharedCacheViewProps {
  refreshSignal: number;
  onAddProfile: () => void;
}

export function SharedCacheView({ refreshSignal, onAddProfile }: SharedCacheViewProps) {
  const [overview, setOverview] = useState<CacheOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyShared, setOnlyShared] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCache = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getCacheOverview();
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load shared schedule cache.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCache();
  }, [refreshSignal]);

  const filteredShows = useMemo(() => {
    if (!overview) return [];
    const q = searchQuery.trim().toLowerCase();
    return overview.shows.filter((s) => {
      if (onlyShared && s.watchersCount < 2) return false;
      if (q) {
        const hay = `${s.title} ${s.titleRomaji} ${s.watchers.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [overview, searchQuery, onlyShared]);

  const cacheHitRatio = useMemo(() => {
    if (!overview) return null;
    const totalLookups = overview.totalCacheHits + overview.totalShowsFetched;
    if (totalLookups === 0) return null;
    return Math.round((overview.totalCacheHits / totalLookups) * 100);
  }, [overview]);

  return (
    <div className="space-y-8">
      {error && (
        <div className="px-4 py-3 bg-danger-soft border border-danger/30 rounded-[5px] text-sm text-danger">
          {error}
        </div>
      )}

      {/* Open Typographic Summary Row */}
      <section
        aria-label="Cache summary"
        className="pb-5 sm:pb-6 border-b border-rule grid grid-cols-2 sm:grid-cols-4 gap-y-5 gap-x-5 sm:gap-x-6 lg:gap-x-10"
      >
        <div>
          <div className="text-xs text-ink-faint">Cached shows</div>
          <div className="mt-1 text-2xl sm:text-[1.75rem] font-display font-medium text-ink tabular-nums leading-none">
            {overview?.totalCachedShows ?? '—'}
          </div>
          <div className="mt-1.5 text-xs text-ink-muted tabular-nums">
            {overview?.totalCachedEpisodes ?? 0} episode dates
          </div>
        </div>
        <div>
          <div className="text-xs text-ink-faint">Shared shows</div>
          <div className="mt-1 text-2xl sm:text-[1.75rem] font-display font-medium text-accent tabular-nums leading-none">
            {overview?.sharedShowsCount ?? '—'}
          </div>
          <div className="mt-1.5 text-xs text-ink-muted">Tracked by 2+ profiles</div>
        </div>
        <div>
          <div className="text-xs text-ink-faint">Cache hits</div>
          <div className="mt-1 text-2xl sm:text-[1.75rem] font-display font-medium text-positive tabular-nums leading-none">
            {overview?.totalCacheHits ?? '—'}
          </div>
          <div className="mt-1.5 text-xs text-ink-muted tabular-nums">
            {cacheHitRatio !== null ? `${cacheHitRatio}% hit rate` : 'No syncs yet'}
          </div>
        </div>
        <div>
          <div className="text-xs text-ink-faint">AniList requests</div>
          <div className="mt-1 text-2xl sm:text-[1.75rem] font-display font-medium text-ink tabular-nums leading-none">
            {overview?.totalApiCalls ?? '—'}
          </div>
          <div className="mt-1.5 text-xs text-ink-muted tabular-nums">
            {overview?.ttlMinutes ?? 60}-minute freshness
          </div>
        </div>
      </section>

      {/* Cached Shows Table */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-display font-medium tracking-tight text-ink">
              Shared schedule cache
            </h1>
            <p className="text-xs sm:text-sm text-ink-muted mt-1 max-w-xl leading-relaxed">
              Broadcast schedules are stored once per anime so everyone following the same show
              reuses a single fetch.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setOnlyShared((v) => !v)}
              className={`min-h-[44px] lg:min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-[5px] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                onlyShared
                  ? 'bg-cta text-cta-fg border-cta'
                  : 'bg-surface text-ink border-rule hover:bg-sunken'
              }`}
            >
              Shared only ({overview?.sharedShowsCount ?? 0})
            </button>
            <button
              type="button"
              onClick={loadCache}
              className="min-h-[44px] lg:min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-surface border border-rule rounded-[5px] hover:bg-sunken transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Reload
            </button>
          </div>
        </div>

        <div className="pb-4 border-b border-rule flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 sm:max-w-[280px]">
            <Search className="w-4 h-4 text-ink-faint absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search show or profile..."
              aria-label="Search cached shows"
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
          <button
            type="button"
            onClick={onAddProfile}
            className="min-h-[40px] lg:min-h-0 text-left sm:text-right text-xs font-medium text-accent hover:text-accent-hover underline underline-offset-4 cursor-pointer"
          >
            Add another profile to share schedules
          </button>
        </div>

        {loading ? (
          <div className="py-6 space-y-3 animate-pulse">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-4 bg-sunken rounded w-full" />
            ))}
          </div>
        ) : filteredShows.length === 0 ? (
          <div className="py-10 text-center border-b border-rule">
            <p className="text-sm font-medium text-ink">No cached shows match this filter</p>
            <p className="text-xs text-ink-muted mt-1">
              Sync an AniList profile to populate broadcast schedules here.
            </p>
          </div>
        ) : (
          <>
            <div className="md:hidden divide-y divide-rule-subtle border-b border-rule">
              {filteredShows.slice(0, 80).map((show) => (
                <div key={`${show.mediaId}-m`} className="py-3.5 space-y-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="text-sm font-medium text-ink leading-snug">{show.title}</div>
                    <span
                      className={`text-xs font-medium shrink-0 ${
                        show.isFresh ? 'text-positive' : 'text-warn'
                      }`}
                    >
                      {show.isFresh ? 'Fresh' : 'Stale'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-faint">
                    <span className="font-mono tabular-nums">#{show.mediaId}</span>
                    <span aria-hidden="true">·</span>
                    <span>{show.status ? show.status.replace(/_/g, ' ') : 'Unknown'}</span>
                    {show.season && show.seasonYear && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {show.season} {show.seasonYear}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs text-ink-muted">
                    <span className="font-mono tabular-nums">
                      {show.episodeCountCached}
                      {show.episodes ? `/${show.episodes}` : ''} eps · {show.watchersCount}{' '}
                      {show.watchersCount === 1 ? 'tracker' : 'trackers'}
                    </span>
                    <span className="tabular-nums text-ink-faint">
                      {show.nextAiringAt
                        ? `Ep ${show.nextEpisode} · ${formatRelativeTime(show.nextAiringAt)}`
                        : formatRelativeTime(show.scheduleFetchedAt)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto border-b border-rule">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-rule text-xs font-medium text-ink-faint">
                    <th className="py-2.5 pr-4">Show</th>
                    <th className="py-2.5 px-4">Tracked by</th>
                    <th className="py-2.5 px-4 text-right">Episodes</th>
                    <th className="py-2.5 px-4">Next airing</th>
                    <th className="py-2.5 pl-4 text-right">Freshness</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule-subtle text-sm">
                  {filteredShows.slice(0, 80).map((show) => (
                    <tr key={show.mediaId}>
                      <td className="py-3 pr-4 max-w-md">
                        <div className="font-medium text-ink truncate">{show.title}</div>
                        <div className="text-xs text-ink-faint mt-0.5 flex items-center gap-2">
                          <span className="font-mono tabular-nums">#{show.mediaId}</span>
                          <span aria-hidden="true">·</span>
                          <span>{show.status ? show.status.replace(/_/g, ' ') : 'Unknown'}</span>
                          {show.season && show.seasonYear && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                {show.season} {show.seasonYear}
                              </span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-ink-muted">
                        <span className="font-mono tabular-nums font-medium text-ink">
                          {show.watchersCount}
                        </span>{' '}
                        <span>
                          ({show.watchers.slice(0, 3).join(', ')}
                          {show.watchersCount > show.watchers.length
                            ? `${show.watchers.length > 0 ? ' + ' : ''}${show.watchersCount - show.watchers.length} other`
                            : show.watchers.length > 3
                              ? ` +${show.watchers.length - 3}`
                              : ''}
                          )
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-ink-muted">
                        {show.episodeCountCached}
                        {show.episodes ? ` / ${show.episodes}` : ''}
                      </td>
                      <td className="py-3 px-4 text-xs tabular-nums text-ink-muted whitespace-nowrap">
                        {show.nextAiringAt
                          ? `Ep ${show.nextEpisode} · ${formatRelativeTime(show.nextAiringAt)}`
                          : '—'}
                      </td>
                      <td className="py-3 pl-4 text-right text-xs whitespace-nowrap">
                        <span
                          className={
                            show.isFresh ? 'font-medium text-positive' : 'font-medium text-warn'
                          }
                        >
                          {show.isFresh ? 'Fresh' : 'Stale'}
                        </span>
                        <span className="text-ink-faint"> · </span>
                        <span className="tabular-nums text-ink-faint">
                          {formatRelativeTime(show.scheduleFetchedAt)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Recent Sync Runs */}
      {overview && overview.recentSyncRuns.length > 0 && (
        <section className="space-y-3 pt-2">
          <h2 className="text-lg font-display font-medium text-ink">Recent syncs</h2>

          <div className="md:hidden divide-y divide-rule-subtle border-t border-b border-rule">
            {overview.recentSyncRuns.map((run) => (
              <div key={`${run.id}-m`} className="py-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-ink truncate">{run.username}</span>
                  <span className="text-[11px] font-mono tabular-nums text-ink-faint shrink-0">
                    {formatLocalDateTime(run.createdAt)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums text-ink-muted">
                  <span>{run.showsTotal} shows</span>
                  <span aria-hidden="true" className="text-ink-faint">·</span>
                  <span className="text-positive font-medium">{run.cacheHits} reused</span>
                  <span aria-hidden="true" className="text-ink-faint">·</span>
                  <span>
                    {run.apiCalls} {run.apiCalls === 1 ? 'request' : 'requests'}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block overflow-x-auto border-t border-b border-rule">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-rule text-xs font-medium text-ink-faint">
                  <th className="py-2.5 pr-4">Profile</th>
                  <th className="py-2.5 px-4 text-right">Shows</th>
                  <th className="py-2.5 px-4 text-right">Reused</th>
                  <th className="py-2.5 px-4 text-right">Refreshed</th>
                  <th className="py-2.5 px-4 text-right">Requests</th>
                  <th className="py-2.5 pl-4 text-right">Synced</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule-subtle text-xs">
                {overview.recentSyncRuns.map((run) => (
                  <tr key={run.id}>
                    <td className="py-2.5 pr-4 font-medium text-ink">{run.username}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-ink-muted">
                      {run.showsTotal}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-positive font-medium">
                      {run.cacheHits}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-ink-muted">
                      {run.showsFetched}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-ink font-medium">
                      {run.apiCalls}
                    </td>
                    <td className="py-2.5 pl-4 text-right font-mono tabular-nums text-ink-faint whitespace-nowrap">
                      {formatLocalDateTime(run.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
