import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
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
      setError(err instanceof Error ? err.message : 'Failed to load shared cache.');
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
    <div className="space-y-6">
      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Cache Architecture Metrics */}
      <section className="bg-slate-200 border border-slate-200 rounded-xl overflow-hidden grid grid-cols-2 lg:grid-cols-4 gap-px">
        <div className="bg-white p-3.5 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Cached Shows</div>
          <div className="mt-1 sm:mt-1.5 text-xl sm:text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {overview?.totalCachedShows ?? '—'}
          </div>
          <div className="mt-1 text-[11px] sm:text-xs text-slate-500 font-mono tabular-nums">
            {overview?.totalCachedEpisodes ?? 0} episode timestamps
          </div>
        </div>
        <div className="bg-white p-3.5 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Shared Shows</div>
          <div className="mt-1 sm:mt-1.5 text-xl sm:text-2xl font-semibold text-indigo-700 font-mono tabular-nums">
            {overview?.sharedShowsCount ?? '—'}
          </div>
          <div className="mt-1 text-[11px] sm:text-xs text-slate-500">
            Watched by 2+ profiles
          </div>
        </div>
        <div className="bg-white p-3.5 sm:p-5">
          <div className="text-xs font-medium text-slate-500">Schedule Cache Hits</div>
          <div className="mt-1 sm:mt-1.5 text-xl sm:text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
            {overview?.totalCacheHits ?? '—'}
          </div>
          <div className="mt-1 text-[11px] sm:text-xs text-slate-500 font-mono tabular-nums">
            {cacheHitRatio !== null ? `${cacheHitRatio}% hit rate` : 'No syncs recorded yet'}
          </div>
        </div>
        <div className="bg-white p-3.5 sm:p-5">
          <div className="text-xs font-medium text-slate-500">AniList GraphQL Calls</div>
          <div className="mt-1 sm:mt-1.5 text-xl sm:text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {overview?.totalApiCalls ?? '—'}
          </div>
          <div className="mt-1 text-[11px] sm:text-xs text-slate-500 font-mono tabular-nums">
            TTL {overview?.ttlMinutes ?? 60}m per active show
          </div>
        </div>
      </section>

      {/* Shared Per-Show Cache Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Per-Show Schedule Cache (<span className="font-mono text-sm">media_cache</span>)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Schedules are cached once per AniList media ID so multiple users watching the same
              seasonal anime share a single API fetch.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setOnlyShared((v) => !v)}
              className={`min-h-[40px] sm:min-h-0 px-3 py-2 sm:py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                onlyShared
                  ? 'bg-indigo-700 text-white border-indigo-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Shared Only ({overview?.sharedShowsCount ?? 0})
            </button>
            <button
              type="button"
              onClick={loadCache}
              className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Reload
            </button>
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search cached show or watcher..."
              className="w-full pl-9 pr-3 py-2 sm:py-1.5 text-base sm:text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
            />
          </div>
          <button
            type="button"
            onClick={onAddProfile}
            className="text-left sm:text-right text-xs font-medium text-indigo-700 hover:text-indigo-800 cursor-pointer"
          >
            Add another AniList user to test shared deduplication &rarr;
          </button>
        </div>

        {loading ? (
          <div className="p-5 sm:p-6 space-y-3 animate-pulse">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-4 bg-slate-200 rounded w-full" />
            ))}
          </div>
        ) : filteredShows.length === 0 ? (
          <div className="p-8 sm:p-10 text-center">
            <p className="text-sm font-medium text-slate-900">No cached shows match your filter</p>
            <p className="text-xs text-slate-500 mt-1">
              Sync an AniList profile to populate the shared per-show schedule cache.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Stacked Cache List */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredShows.slice(0, 80).map((show) => (
                <div key={`${show.mediaId}-m`} className="p-4 space-y-1.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="text-sm font-medium text-slate-900 leading-snug">
                      {show.title}
                    </div>
                    <span
                      className={`text-xs font-medium shrink-0 ${
                        show.isFresh ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {show.isFresh ? 'Fresh' : 'Stale'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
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
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-600">
                    <span className="font-mono tabular-nums">
                      {show.episodeCountCached}
                      {show.episodes ? `/${show.episodes}` : ''} eps · {show.watchersCount}{' '}
                      {show.watchersCount === 1 ? 'tracker' : 'trackers'}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {show.nextAiringAt
                        ? `Ep ${show.nextEpisode} · ${formatRelativeTime(show.nextAiringAt)}`
                        : formatRelativeTime(show.scheduleFetchedAt)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Cache Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-5">Media ID &amp; Show</th>
                    <th className="py-2.5 px-4">Tracked By</th>
                    <th className="py-2.5 px-4 text-right">Cached Eps</th>
                    <th className="py-2.5 px-4">Next Airing</th>
                    <th className="py-2.5 px-5 text-right">Cache State</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredShows.slice(0, 80).map((show) => (
                    <tr key={show.mediaId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5 max-w-md">
                        <div className="font-medium text-slate-900 truncate">{show.title}</div>
                        <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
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
                      <td className="py-3 px-4 text-xs text-slate-700">
                        <span className="font-mono tabular-nums font-medium text-slate-900">
                          {show.watchersCount}
                        </span>{' '}
                        <span className="text-slate-500">
                          ({show.watchers.slice(0, 3).join(', ')}
                          {show.watchersCount > show.watchers.length
                            ? `${show.watchers.length > 0 ? ' + ' : ''}${show.watchersCount - show.watchers.length} other`
                            : show.watchers.length > 3
                              ? ` +${show.watchers.length - 3}`
                              : ''}
                          )
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                        {show.episodeCountCached}
                        {show.episodes ? ` / ${show.episodes}` : ''}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {show.nextAiringAt
                          ? `Ep ${show.nextEpisode} · ${formatRelativeTime(show.nextAiringAt)}`
                          : '—'}
                      </td>
                      <td className="py-3 px-5 text-right text-xs whitespace-nowrap">
                        <span
                          className={
                            show.isFresh
                              ? 'font-medium text-emerald-700'
                              : 'font-medium text-amber-700'
                          }
                        >
                          {show.isFresh ? 'Fresh' : 'Stale'}
                        </span>
                        <span className="text-slate-400"> · </span>
                        <span className="font-mono tabular-nums text-slate-500">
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

      {/* Recent Sync Audit */}
      {overview && overview.recentSyncRuns.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Recent Sync Runs</h3>
          </div>

          {/* Mobile Stacked Sync Runs */}
          <div className="md:hidden divide-y divide-slate-100">
            {overview.recentSyncRuns.map((run) => (
              <div key={`${run.id}-m`} className="p-4 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-900 truncate">
                    {run.username}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                    {formatLocalDateTime(run.createdAt)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-slate-600">
                  <span>{run.showsTotal} shows</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-700 font-medium">{run.cacheHits} cache hits</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {run.apiCalls} API {run.apiCalls === 1 ? 'call' : 'calls'}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Sync Runs Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-5">AniList User</th>
                  <th className="py-2.5 px-4 text-right">Shows in Lists</th>
                  <th className="py-2.5 px-4 text-right">Cache Hits</th>
                  <th className="py-2.5 px-4 text-right">Fetched from API</th>
                  <th className="py-2.5 px-4 text-right">GraphQL Calls</th>
                  <th className="py-2.5 px-5 text-right">Synced At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {overview.recentSyncRuns.map((run) => (
                  <tr key={run.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-5 font-medium text-slate-900">{run.username}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {run.showsTotal}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 font-medium">
                      {run.cacheHits}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {run.showsFetched}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900 font-medium">
                      {run.apiCalls}
                    </td>
                    <td className="py-2.5 px-5 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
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
