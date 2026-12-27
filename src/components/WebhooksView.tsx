import { useEffect, useState } from 'react';
import { Bell, Play, Send, Trash2 } from 'lucide-react';
import type {
  SentNotificationRecord,
  TriggerRunResult,
  UserProfile,
  WebhookType,
} from '../types.ts';
import { api } from '../lib/api.ts';
import { formatLocalDateTime, formatRelativeTime } from '../lib/format.ts';

interface WebhooksViewProps {
  user: UserProfile;
  cronSchedule: string;
  onUserUpdated: (user: UserProfile) => void;
}

export function WebhooksView({ user, cronSchedule, onUserUpdated }: WebhooksViewProps) {
  const [webhookType, setWebhookType] = useState<WebhookType>(user.webhookType || 'discord');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [runningCron, setRunningCron] = useState(false);
  const [notifications, setNotifications] = useState<SentNotificationRecord[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [lastRunResult, setLastRunResult] = useState<TriggerRunResult | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    setWebhookType(user.webhookType || 'discord');
    setWebhookUrl('');
    setFeedback(null);
  }, [user.id, user.webhookType]);

  const loadNotifications = async () => {
    setLoadingLogs(true);
    try {
      const data = await api.getNotifications(user.id);
      setNotifications(data.notifications);
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load alert history.',
      });
    } finally {
      setLoadingLogs(false);
    }
  };

  useEffect(() => {
    void loadNotifications();
  }, [user.id]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!webhookUrl.trim()) {
      setFeedback({
        kind: 'error',
        text:
          webhookType === 'discord'
            ? 'Paste a Discord webhook URL (https://discord.com/api/webhooks/...).'
            : 'Enter an ntfy topic name (e.g. koyomi-alerts) or https://ntfy.sh/<topic>.',
      });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const { user: updated } = await api.updateSettings(user.id, {
        webhookType,
        webhookUrl: webhookUrl.trim(),
      });
      onUserUpdated(updated);
      setWebhookUrl('');
      setFeedback({
        kind: 'success',
        text: `Saved ${webhookType === 'discord' ? 'Discord webhook' : 'ntfy topic'} for ${user.username}.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not save webhook.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const { user: updated } = await api.updateSettings(user.id, { clearWebhook: true });
      onUserUpdated(updated);
      setWebhookUrl('');
      setFeedback({ kind: 'success', text: 'Webhook destination removed.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not remove webhook.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const res = await api.sendTestWebhook(user.id);
      setFeedback({
        kind: 'success',
        text: `Test notification delivered (HTTP ${res.status ?? 200}).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Test notification failed.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleRunTriggerCheck = async () => {
    setRunningCron(true);
    setFeedback(null);
    try {
      const result = await api.runTriggers(user.id);
      setLastRunResult(result);
      await loadNotifications();
      setFeedback({
        kind: 'success',
        text: `Checked ${result.evaluatedCount} completed shows · ${result.sentCount} sent · ${result.skippedDuplicates} already notified${result.failedCount ? ` · ${result.failedCount} failed` : ''}.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Alert check failed.',
      });
    } finally {
      setRunningCron(false);
    }
  };

  return (
    <div className="space-y-8">
      {feedback && (
        <div
          className={`px-4 py-3 rounded-[5px] border text-sm ${
            feedback.kind === 'success'
              ? 'bg-positive-soft border-positive/30 text-positive'
              : 'bg-danger-soft border-danger/30 text-danger'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-[1.2fr_0.85fr] xl:grid-cols-[1fr_320px] gap-8 md:gap-9 xl:gap-12 items-start">
        {/* Destination Form */}
        <section className="space-y-5 min-w-0">
          <div>
            <h1 className="text-2xl font-display font-medium tracking-tight text-ink">
              Finale alerts
            </h1>
            <p className="text-xs sm:text-sm text-ink-muted mt-1 leading-relaxed max-w-xl">
              Send a message to Discord or ntfy once a show on {user.username}&apos;s Planning list
              airs its final episode.
            </p>
          </div>

          {user.hasWebhook && (
            <div className="py-4 border-t border-b border-rule flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs text-ink-faint">
                  Active · {user.webhookType === 'discord' ? 'Discord webhook' : 'ntfy topic'}
                </div>
                <div className="text-xs font-mono text-ink truncate mt-1">
                  {user.webhookMaskedUrl}
                </div>
              </div>
              <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={testing}
                  onClick={handleTest}
                  className="min-h-[44px] lg:min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-surface border border-rule rounded-[5px] hover:bg-sunken disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  {testing ? 'Sending...' : 'Send test'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleClear}
                  className="min-h-[44px] lg:min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-danger bg-surface border border-rule rounded-[5px] hover:bg-danger-soft disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove
                </button>
              </div>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-4 max-w-xl">
            <div>
              <span className="block text-xs font-medium text-ink-muted mb-2">Provider</span>
              <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-sunken rounded-[5px]">
                <button
                  type="button"
                  onClick={() => setWebhookType('discord')}
                  className={`min-h-[40px] lg:min-h-0 px-3.5 py-1.5 text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    webhookType === 'discord'
                      ? 'bg-surface text-ink'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Discord
                </button>
                <button
                  type="button"
                  onClick={() => setWebhookType('ntfy')}
                  className={`min-h-[40px] lg:min-h-0 px-3.5 py-1.5 text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    webhookType === 'ntfy'
                      ? 'bg-surface text-ink'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  ntfy.sh
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="webhook-url-input"
                className="block text-xs font-medium text-ink-muted mb-1.5"
              >
                {webhookType === 'discord' ? 'Discord webhook URL' : 'ntfy topic name or URL'}
              </label>
              <input
                id="webhook-url-input"
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder={
                  webhookType === 'discord'
                    ? 'https://discord.com/api/webhooks/...'
                    : 'my-anime-alerts'
                }
                className="w-full min-h-[44px] px-3.5 py-2.5 text-base md:text-sm font-mono bg-surface border border-rule rounded-[5px] text-ink placeholder:text-ink-faint focus:outline-none focus:border-accent"
              />
              <p className="text-xs text-ink-faint mt-1.5 leading-relaxed">
                {webhookType === 'discord'
                  ? 'Only HTTPS Discord webhook URLs are accepted. Tokens are masked after saving.'
                  : 'Delivered over HTTPS via ntfy.sh. Choose a unique, hard-to-guess topic name.'}
              </p>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full sm:w-auto min-h-[44px] lg:min-h-[38px] px-4 py-2 text-xs font-medium bg-cta text-cta-fg rounded-[5px] hover:bg-cta-hover disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {saving
                ? 'Saving...'
                : user.hasWebhook
                  ? 'Update destination'
                  : 'Save destination'}
            </button>
          </form>
        </section>

        {/* Check Schedule Rail */}
        <aside className="md:border-l md:border-rule md:pl-7 xl:pl-8 space-y-4 min-w-0">
          <div>
            <h2 className="text-lg font-display font-medium text-ink">Check schedule</h2>
            <p className="text-xs text-ink-muted mt-1 leading-relaxed">
              Each completed show triggers one alert and is never sent twice.
            </p>
          </div>

          <dl className="divide-y divide-rule-subtle border-t border-b border-rule text-xs">
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-ink-faint">Cadence</dt>
              <dd className="font-mono text-ink tabular-nums">{cronSchedule}</dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-ink-faint">Rule</dt>
              <dd className="text-ink text-right">Planning · finale aired</dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-ink-faint">Duplicates</dt>
              <dd className="text-ink">Sent once per show</dd>
            </div>
            {lastRunResult && (
              <div className="py-2.5 flex items-center justify-between gap-2">
                <dt className="text-ink-faint">Last manual check</dt>
                <dd className="text-ink tabular-nums">
                  {formatRelativeTime(lastRunResult.checkedAt)}
                </dd>
              </div>
            )}
          </dl>

          <button
            type="button"
            disabled={runningCron || !user.hasWebhook}
            onClick={handleRunTriggerCheck}
            className="w-full min-h-[44px] lg:min-h-[38px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-ink bg-surface border border-rule rounded-[5px] hover:bg-sunken disabled:opacity-45 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            {runningCron ? 'Checking schedules...' : 'Run check now'}
          </button>
          {!user.hasWebhook && (
            <p className="text-xs text-ink-faint">
              Save a destination first to run checks manually.
            </p>
          )}
        </aside>
      </div>

      {/* Alert History */}
      <section className="space-y-3 pt-4 border-t border-rule">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-lg font-display font-medium text-ink">Alert history</h2>
          <span className="text-xs text-ink-faint tabular-nums shrink-0">
            {notifications.length} {notifications.length === 1 ? 'record' : 'records'}
          </span>
        </div>

        {loadingLogs ? (
          <div className="py-6 space-y-3 animate-pulse">
            <div className="h-4 bg-sunken rounded w-full" />
            <div className="h-4 bg-sunken rounded w-5/6" />
          </div>
        ) : notifications.length === 0 ? (
          <div className="py-10 text-center border-t border-b border-rule-subtle">
            <Bell className="w-4 h-4 text-ink-faint mx-auto" />
            <p className="text-sm font-medium text-ink mt-2">No finale alerts sent yet</p>
            <p className="text-xs text-ink-muted mt-1 max-w-md mx-auto leading-relaxed">
              When a show on {user.username}&apos;s Planning list finishes airing and sends a
              notification, it will be recorded here.
            </p>
          </div>
        ) : (
          <>
            <div className="md:hidden divide-y divide-rule-subtle border-t border-b border-rule">
              {notifications.map((row) => (
                <div
                  key={`${row.userId}-${row.mediaId}-${row.eventType}-m`}
                  className="py-3.5 space-y-1"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="text-sm font-medium text-ink leading-snug">{row.showTitle}</div>
                    <span className="font-mono tabular-nums text-xs text-ink-muted shrink-0">
                      Ep {row.episode}/{row.totalEpisodes}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
                    <span className="capitalize">{row.webhookType}</span>
                    <span aria-hidden="true" className="text-ink-faint">·</span>
                    <span
                      className={
                        row.deliveryStatus === 'sent'
                          ? 'font-medium text-positive'
                          : 'font-medium text-danger'
                      }
                    >
                      {row.deliveryStatus === 'sent'
                        ? `Delivered (${row.httpStatus ?? 200})`
                        : row.errorMessage || `Failed (${row.httpStatus ?? 'ERR'})`}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-ink-faint">
                    {formatLocalDateTime(row.sentAt)}
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto border-t border-b border-rule">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-rule text-xs font-medium text-ink-faint">
                    <th className="py-2.5 pr-4">Show</th>
                    <th className="py-2.5 px-4 text-right">Finale</th>
                    <th className="py-2.5 px-4">Channel</th>
                    <th className="py-2.5 px-4">Outcome</th>
                    <th className="py-2.5 pl-4 text-right">Sent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule-subtle text-sm">
                  {notifications.map((row) => (
                    <tr key={`${row.userId}-${row.mediaId}-${row.eventType}`}>
                      <td className="py-3 pr-4 font-medium text-ink max-w-xs truncate">
                        {row.showTitle}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-ink-muted">
                        Ep {row.episode}/{row.totalEpisodes}
                      </td>
                      <td className="py-3 px-4 text-xs text-ink-muted capitalize">
                        {row.webhookType}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <span
                          className={
                            row.deliveryStatus === 'sent'
                              ? 'font-medium text-positive'
                              : 'font-medium text-danger'
                          }
                        >
                          {row.deliveryStatus === 'sent'
                            ? `Delivered (${row.httpStatus ?? 200})`
                            : row.errorMessage || `Failed (${row.httpStatus ?? 'ERR'})`}
                        </span>
                      </td>
                      <td className="py-3 pl-4 text-right font-mono tabular-nums text-xs text-ink-faint whitespace-nowrap">
                        {formatLocalDateTime(row.sentAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
