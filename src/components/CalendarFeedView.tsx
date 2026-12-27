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
    <div className="space-y-8">
      {error && (
        <div className="px-4 py-3 bg-danger-soft border border-danger/30 rounded-[5px] text-sm text-danger">
          {error}
        </div>
      )}

      {/* Subscription URL Section */}
      <section className="pb-8 border-b border-rule space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-display font-medium tracking-tight text-ink">
              Calendar subscription
            </h1>
            <p className="text-xs sm:text-sm text-ink-muted mt-1 max-w-xl leading-relaxed">
              Add this private link once in Google Calendar, Apple Calendar, or Outlook. Your
              calendar app refreshes it automatically.
            </p>
          </div>
          <div className="flex sm:block items-baseline justify-between pt-2 sm:pt-0 border-t sm:border-t-0 border-rule-subtle sm:text-right shrink-0">
            <div className="text-xs text-ink-faint">Events in feed</div>
            <div className="text-xl font-display font-medium text-ink tabular-nums">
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
            className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2.5 text-base md:text-xs font-mono text-ink bg-surface border border-rule rounded-[5px] focus:outline-none focus:border-accent"
          />
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="col-span-2 sm:col-span-1 min-h-[44px] lg:min-h-[38px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium bg-cta text-cta-fg rounded-[5px] hover:bg-cta-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied link' : 'Copy link'}
            </button>
            <a
              href={feedUrl}
              download={`${user.username}.ics`}
              className="min-h-[44px] lg:min-h-[38px] inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 text-xs font-medium text-ink bg-surface border border-rule rounded-[5px] hover:bg-sunken transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download .ics
            </a>
            <button
              type="button"
              disabled={rotating}
              onClick={handleRotateToken}
              className="min-h-[44px] lg:min-h-[38px] inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 text-xs font-medium text-ink bg-surface border border-rule rounded-[5px] hover:bg-sunken disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${rotating ? 'animate-spin' : ''}`} />
              Rotate link
            </button>
          </div>
        </div>

        <div className="pt-2 md:pt-4 divide-y md:divide-y-0 divide-rule-subtle grid grid-cols-1 md:grid-cols-3 md:gap-6">
          <label className="min-h-[52px] py-3 md:py-0 flex items-start gap-3 cursor-pointer active:bg-sunken/40 rounded-[4px]">
            <input
              type="checkbox"
              checked={user.includeCurrent}
              disabled={savingOption !== null}
              onChange={(e) => handleToggleOption('includeCurrent', e.target.checked)}
              className="mt-0.5 h-5 w-5 md:h-4 md:w-4 rounded-[3px] border-rule accent-accent shrink-0"
            />
            <div>
              <div className="text-sm font-medium text-ink">Watching episodes</div>
              <div className="text-xs text-ink-muted mt-0.5 leading-relaxed">
                Include every scheduled episode on your Watching list as a 24-minute event.
              </div>
            </div>
          </label>

          <label className="min-h-[52px] py-3 md:py-0 flex items-start gap-3 cursor-pointer active:bg-sunken/40 rounded-[4px]">
            <input
              type="checkbox"
              checked={user.includePlanningFinales}
              disabled={savingOption !== null}
              onChange={(e) => handleToggleOption('includePlanningFinales', e.target.checked)}
              className="mt-0.5 h-5 w-5 md:h-4 md:w-4 rounded-[3px] border-rule accent-accent shrink-0"
            />
            <div>
              <div className="text-sm font-medium text-ink">Planning finales</div>
              <div className="text-xs text-ink-muted mt-0.5 leading-relaxed">
                Place one binge-ready marker on the final episode date for Planning shows.
              </div>
            </div>
          </label>

          <label className="min-h-[52px] py-3 md:py-0 flex items-start gap-3 cursor-pointer active:bg-sunken/40 rounded-[4px]">
            <input
              type="checkbox"
              checked={user.includePlanningAll}
              disabled={savingOption !== null}
              onChange={(e) => handleToggleOption('includePlanningAll', e.target.checked)}
              className="mt-0.5 h-5 w-5 md:h-4 md:w-4 rounded-[3px] border-rule accent-accent shrink-0"
            />
            <div>
              <div className="text-sm font-medium text-ink">All Planning episodes</div>
              <div className="text-xs text-ink-muted mt-0.5 leading-relaxed">
                Also add every weekly broadcast for shows on your Planning list.
              </div>
            </div>
          </label>
        </div>
      </section>

      {/* Setup Instructions + Live RFC Output (side by side on tablet md+) */}
      <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] xl:grid-cols-[340px_1fr] gap-8 xl:gap-12 items-start">
        <section className="space-y-4 min-w-0">
          <h2 className="text-lg font-display font-medium text-ink">How to subscribe</h2>

          <div className="flex items-center gap-5 border-b border-rule">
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
                className={`min-h-[44px] lg:min-h-[36px] pb-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-end ${
                  clientTab === key
                    ? 'border-ink text-ink'
                    : 'border-transparent text-ink-faint hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {clientTab === 'google' && (
            <ol className="space-y-2.5 text-sm text-ink-muted list-decimal list-inside leading-relaxed">
              <li>Open Google Calendar on desktop.</li>
              <li>
                In the sidebar, click <strong className="text-ink font-medium">+</strong> next to{' '}
                <strong className="text-ink font-medium">Other calendars</strong>.
              </li>
              <li>
                Choose <strong className="text-ink font-medium">From URL</strong> and paste your
                feed link.
              </li>
              <li>
                Select <strong className="text-ink font-medium">Add calendar</strong>. Updates
                arrive automatically.
              </li>
            </ol>
          )}

          {clientTab === 'apple' && (
            <div className="space-y-4">
              <ol className="space-y-2.5 text-sm text-ink-muted list-decimal list-inside leading-relaxed">
                <li>Open Apple Calendar on macOS or iOS.</li>
                <li>
                  Select{' '}
                  <strong className="text-ink font-medium">File &rarr; New Calendar Subscription</strong>{' '}
                  (or Add Subscription Calendar on iOS).
                </li>
                <li>Paste the link and set auto-refresh to every hour.</li>
              </ol>
              <a
                href={webcalUrl}
                className="min-h-[44px] lg:min-h-[38px] inline-flex items-center justify-center w-full px-4 py-2 text-xs font-medium text-ink bg-surface border border-rule rounded-[5px] hover:bg-sunken transition-colors whitespace-nowrap"
              >
                Open in Apple Calendar
              </a>
            </div>
          )}

          {clientTab === 'outlook' && (
            <ol className="space-y-2.5 text-sm text-ink-muted list-decimal list-inside leading-relaxed">
              <li>Open Outlook Calendar and choose Add calendar.</li>
              <li>
                Select <strong className="text-ink font-medium">Subscribe from web</strong>.
              </li>
              <li>Paste your feed link, name the calendar, and select Import.</li>
            </ol>
          )}
        </section>

        <section className="min-w-0 space-y-2.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-display font-medium text-ink">Feed preview</h2>
            <span className="text-xs font-mono text-ink-faint">RFC 5545 (.ics)</span>
          </div>
          <div className="rounded-[5px] p-3.5 sm:p-4 bg-code-bg text-code-fg overflow-x-auto touch-scroll max-h-[300px] sm:max-h-[400px] overflow-y-auto border border-rule">
            {loading ? (
              <div className="text-xs font-mono opacity-65">Building calendar feed...</div>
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
