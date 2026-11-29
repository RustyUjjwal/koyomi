import { useEffect, useState } from 'react';
import { Check, Copy, Download, RefreshCw } from 'lucide-react';
import type { UserProfile } from '../types.ts';
import { api } from '../lib/api.ts';

interface CalendarFeedViewProps {
  user: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
}

type ClientTab = 'google' | 'apple' | 'outlook';

export function CalendarFeedView({ user, onUserUpdated }: CalendarFeedViewProps) {
  const [preview, setPreview] = useState<{
    feedPath: string;
    eventCount: number;
    icsPreview: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingOption, setSavingOption] = useState<string | null>(null);
  const [rotating, setRotating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [clientTab, setClientTab] = useState<ClientTab>('google');
  const [error, setError] = useState<string | null>(null);

  const loadPreview = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getCalendarPreview(user.id);
      setPreview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load calendar feed preview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPreview();
  }, [
    user.id,
    user.calendarToken,
    user.includeCurrent,
    user.includePlanningFinales,
    user.includePlanningAll,
    user.lastSyncedAt,
  ]);

  const feedUrl = preview
    ? `${window.location.origin}${preview.feedPath}`
    : `${window.location.origin}/cal/${encodeURIComponent(user.username)}.ics?token=${encodeURIComponent(user.calendarToken)}`;

  const webcalUrl = feedUrl.replace(/^https?:\/\//, 'webcal://');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(feedUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Clipboard copy failed. Select and copy the URL manually.');
    }
  };

  const handleToggleOption = async (
    field: 'includeCurrent' | 'includePlanningFinales' | 'includePlanningAll',
    nextVal: boolean
  ) => {
    setSavingOption(field);
    setError(null);
    try {
      const { user: updated } = await api.updateSettings(user.id, { [field]: nextVal });
      onUserUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update feed settings.');
    } finally {
      setSavingOption(null);
    }
  };

  const handleRotateToken = async () => {
    setRotating(true);
    setError(null);
    try {
      const { user: updated } = await api.rotateToken(user.id);
      onUserUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rotate feed token.');
    } finally {
      setRotating(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Subscription URL Panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              iCalendar Subscription Feed (.ics)
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Subscribe once in Google Calendar, Apple Calendar, or Outlook. Calendar clients
              poll this endpoint automatically every few hours.
            </p>
          </div>
          <div className="flex sm:block items-baseline justify-between pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 sm:text-right shrink-0">
            <div className="text-xs text-slate-500">Published events</div>
            <div className="text-base sm:text-lg font-semibold text-slate-900 font-mono tabular-nums">
              {loading ? '—' : preview?.eventCount ?? 0}
            </div>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row gap-2.5">
          <input
            type="text"
            readOnly
            value={feedUrl}
            aria-label="iCalendar feed URL"
            onFocus={(e) => e.currentTarget.select()}
            className="flex-1 min-w-0 px-3.5 py-2.5 text-sm sm:text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
          />
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="col-span-2 sm:col-span-1 min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied URL' : 'Copy Feed URL'}
            </button>
            <a
              href={feedUrl}
              download={`${user.username}.ics`}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download .ics
            </a>
            <button
              type="button"
              disabled={rotating}
              onClick={handleRotateToken}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${rotating ? 'animate-spin' : ''}`} />
              Rotate Token
            </button>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 hover:bg-slate-50/70 transition-colors cursor-pointer">
            <input
              type="checkbox"
              checked={user.includeCurrent}
              disabled={savingOption !== null}
              onChange={(e) => handleToggleOption('includeCurrent', e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
            />
            <div>
              <div className="text-sm font-medium text-slate-900">Currently Watching episodes</div>
              <div className="text-xs text-slate-500 mt-0.5">
                Adds every scheduled episode from your CURRENT list as a 24-minute event.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 hover:bg-slate-50/70 transition-colors cursor-pointer">
            <input
              type="checkbox"
              checked={user.includePlanningFinales}
              disabled={savingOption !== null}
              onChange={(e) => handleToggleOption('includePlanningFinales', e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
            />
            <div>
              <div className="text-sm font-medium text-slate-900">Planning binge-ready finales</div>
              <div className="text-xs text-slate-500 mt-0.5">
                Creates a single [Binge Ready] event on the exact finale air date for PLANNING
                shows.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 hover:bg-slate-50/70 transition-colors cursor-pointer">
            <input
              type="checkbox"
              checked={user.includePlanningAll}
              disabled={savingOption !== null}
              onChange={(e) => handleToggleOption('includePlanningAll', e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
            />
            <div>
              <div className="text-sm font-medium text-slate-900">All Planning episodes</div>
              <div className="text-xs text-slate-500 mt-0.5">
                Also include every weekly episode for shows on your PLANNING list.
              </div>
            </div>
          </label>
        </div>
      </section>

      {/* Setup Guide + Live RFC 5545 Output */}
      <div className="grid grid-cols-1 xl:grid-cols-[380px_1fr] gap-5 sm:gap-6 items-start">
        <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4 min-w-0">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Calendar Setup</h3>
            <p className="text-xs text-slate-500 mt-0.5 break-all">
              Endpoint: <span className="font-mono">GET /cal/:username.ics?token=...</span>
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['google', 'Google'],
                ['apple', 'Apple'],
                ['outlook', 'Outlook'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setClientTab(key)}
                className={`flex-1 px-3 py-2 sm:py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  clientTab === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {clientTab === 'google' && (
            <ol className="space-y-2.5 text-sm text-slate-600 list-decimal list-inside">
              <li>Open Google Calendar on desktop.</li>
              <li>
                In the left sidebar, click <strong className="text-slate-900">+</strong> next to{' '}
                <strong className="text-slate-900">Other calendars</strong>.
              </li>
              <li>
                Select <strong className="text-slate-900">From URL</strong> and paste your feed
                URL above.
              </li>
              <li>
                Click <strong className="text-slate-900">Add calendar</strong>. Google polls for
                new episodes automatically.
              </li>
            </ol>
          )}

          {clientTab === 'apple' && (
            <div className="space-y-3">
              <ol className="space-y-2.5 text-sm text-slate-600 list-decimal list-inside">
                <li>Open Apple Calendar on macOS or iOS.</li>
                <li>
                  Choose <strong className="text-slate-900">File &rarr; New Calendar Subscription</strong>{' '}
                  (or Add Subscription Calendar on iOS).
                </li>
                <li>Paste the feed URL and set Auto-refresh to Every hour.</li>
              </ol>
              <a
                href={webcalUrl}
                className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center w-full px-4 py-2.5 sm:py-2 text-xs font-medium text-indigo-700 bg-indigo-50/70 border border-indigo-200 rounded-lg hover:bg-indigo-100/70 transition-colors whitespace-nowrap"
              >
                Open via webcal:// protocol
              </a>
            </div>
          )}

          {clientTab === 'outlook' && (
            <ol className="space-y-2.5 text-sm text-slate-600 list-decimal list-inside">
              <li>Open Outlook Calendar and select Add calendar.</li>
              <li>
                Choose <strong className="text-slate-900">Subscribe from web</strong>.
              </li>
              <li>Paste your Koyomi feed URL, name the calendar, and click Import.</li>
            </ol>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden min-w-0">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">RFC 5545 Feed Output</h3>
              <p className="text-xs text-slate-500">
                Generated live by <span className="font-mono">ical-generator</span>
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              text/calendar; charset=utf-8
            </span>
          </div>
          <div className="p-3.5 sm:p-4 bg-slate-950 text-slate-200 overflow-x-auto max-h-[360px] sm:max-h-[420px] overflow-y-auto">
            {loading ? (
              <div className="text-xs font-mono text-slate-400">Building iCalendar feed...</div>
            ) : (
              <pre className="text-xs font-mono leading-relaxed whitespace-pre">
                {preview?.icsPreview || 'BEGIN:VCALENDAR\nEND:VCALENDAR'}
              </pre>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
