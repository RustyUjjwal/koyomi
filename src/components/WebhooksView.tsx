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
        text: err instanceof Error ? err.message : 'Failed to load notification log.',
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
      setFeedback({ kind: 'success', text: 'Webhook configuration removed.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not clear webhook.',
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
        text: `Test notification delivered successfully (HTTP ${res.status ?? 200}).`,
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
        text: `Checked ${result.evaluatedCount} completed Planning shows · ${result.sentCount} sent · ${result.skippedDuplicates} duplicates prevented${result.failedCount ? ` · ${result.failedCount} failed` : ''}.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Trigger check failed.',
      });
    } finally {
      setRunningCron(false);
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`p-4 rounded-xl border text-sm ${
            feedback.kind === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-5 sm:gap-6 items-start">
        {/* Webhook Destination Form */}
        <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5 min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Finale Alert Destination
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-1 leading-relaxed">
                Receive a POST notification the moment a show on {user.username}&apos;s{' '}
                <span className="font-mono text-xs text-slate-700">PLANNING</span> list airs its
                final episode (<span className="font-mono text-xs text-slate-700">episode === totalEpisodes</span>).
              </p>
            </div>
          </div>

          {user.hasWebhook && (
            <div className="p-3.5 sm:p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-500">
                  Active destination · {user.webhookType === 'discord' ? 'Discord Webhook' : 'ntfy Topic'}
                </div>
                <div className="text-xs font-mono text-slate-800 truncate mt-1">
                  {user.webhookMaskedUrl}
                </div>
              </div>
              <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={testing}
                  onClick={handleTest}
                  className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  {testing ? 'Sending...' : 'Send Test'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleClear}
                  className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium text-red-700 bg-white border border-slate-300 rounded-lg hover:bg-red-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove
                </button>
              </div>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Notification Provider
              </label>
              <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setWebhookType('discord')}
                  className={`px-3.5 py-2 sm:py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    webhookType === 'discord'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Discord Webhook
                </button>
                <button
                  type="button"
                  onClick={() => setWebhookType('ntfy')}
                  className={`px-3.5 py-2 sm:py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    webhookType === 'ntfy'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ntfy.sh Topic
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="webhook-url-input"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                {webhookType === 'discord' ? 'Discord Webhook URL' : 'ntfy Topic Name or URL'}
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
                    ? 'https://discord.com/api/webhooks/123456789012345678/...'
                    : 'my-anime-binge-alerts (or https://ntfy.sh/my-anime-binge-alerts)'
                }
                className="w-full px-3.5 py-2.5 text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              />
              <p className="text-xs text-slate-500 mt-1.5">
                {webhookType === 'discord'
                  ? 'Only official HTTPS Discord webhook URLs are accepted. Tokens are masked after saving.'
                  : 'Delivered over HTTPS to ntfy.sh. Pick a unique hard-to-guess topic name.'}
              </p>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={saving}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2.5 sm:py-2 text-xs font-medium text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {saving
                  ? 'Validating & Saving...'
                  : user.hasWebhook
                    ? 'Update Destination'
                    : 'Save Destination'}
              </button>
            </div>
          </form>
        </section>

        {/* Cron Engine Panel */}
        <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4 min-w-0">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Smart Trigger Cron</h3>
            <p className="text-xs text-slate-500 mt-1">
              Background scheduler checks cached airing timestamps and deduplicates every alert in{' '}
              <span className="font-mono">sent_notifications</span>.
            </p>
          </div>

          <dl className="divide-y divide-slate-200/80 border-t border-b border-slate-200/80 text-xs">
            <div className="py-2.5 flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-500">Schedule</dt>
              <dd className="font-mono text-slate-900 tabular-nums">{cronSchedule}</dd>
            </div>
            <div className="py-2.5 flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-500">Trigger Rule</dt>
              <dd className="font-mono text-slate-900">PLANNING &amp;&amp; ep === total</dd>
            </div>
            <div className="py-2.5 flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-500">Deduplication Key</dt>
              <dd className="font-mono text-slate-900">(user_id, media_id, event)</dd>
            </div>
            {lastRunResult && (
              <div className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <dt className="text-slate-500">Last Manual Check</dt>
                <dd className="font-mono text-slate-900 tabular-nums">
                  {formatRelativeTime(lastRunResult.checkedAt)}
                </dd>
              </div>
            )}
          </dl>

          <button
            type="button"
            disabled={runningCron || !user.hasWebhook}
            onClick={handleRunTriggerCheck}
            className="w-full min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            {runningCron ? 'Checking Cached Schedules...' : 'Run Trigger Check Now'}
          </button>
          {!user.hasWebhook && (
            <p className="text-xs text-slate-500 text-center">
              Save a webhook destination first to run trigger checks.
            </p>
          )}
        </section>
      </div>

      {/* Deduplication Ledger Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Sent Notifications Ledger
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              SQLite <span className="font-mono">sent_notifications</span> table preventing
              duplicate alerts across cron cycles
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
            {notifications.length} {notifications.length === 1 ? 'record' : 'records'}
          </span>
        </div>

        {loadingLogs ? (
          <div className="p-5 sm:p-6 space-y-3 animate-pulse">
            <div className="h-4 bg-slate-200 rounded w-full" />
            <div className="h-4 bg-slate-100 rounded w-5/6" />
          </div>
        ) : notifications.length === 0 ? (
          <div className="p-8 sm:p-10 text-center">
            <Bell className="w-5 h-5 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-900 mt-2">
              No finale notifications dispatched yet
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Once a show on {user.username}&apos;s Planning list finishes airing and triggers a
              webhook, its deduplication key is logged permanently here.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Stacked Ledger Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {notifications.map((row) => (
                <div
                  key={`${row.userId}-${row.mediaId}-${row.eventType}-m`}
                  className="p-4 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="text-sm font-medium text-slate-900 leading-snug">
                      {row.showTitle}
                    </div>
                    <span className="font-mono tabular-nums text-xs text-slate-700 shrink-0">
                      Ep {row.episode}/{row.totalEpisodes}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                    <span className="capitalize text-slate-700">{row.webhookType}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        row.deliveryStatus === 'sent'
                          ? 'font-medium text-emerald-700'
                          : 'font-medium text-red-700'
                      }
                    >
                      {row.deliveryStatus === 'sent'
                        ? `Delivered (HTTP ${row.httpStatus ?? 200})`
                        : row.errorMessage || `Failed (HTTP ${row.httpStatus ?? 'ERR'})`}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-400">
                    {formatLocalDateTime(row.sentAt)}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Ledger Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-5">Show</th>
                    <th className="py-2.5 px-4">Event Type</th>
                    <th className="py-2.5 px-4 text-right">Finale Ep</th>
                    <th className="py-2.5 px-4">Channel</th>
                    <th className="py-2.5 px-4">Outcome</th>
                    <th className="py-2.5 px-5 text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {notifications.map((row) => (
                    <tr
                      key={`${row.userId}-${row.mediaId}-${row.eventType}`}
                      className="hover:bg-slate-50/70"
                    >
                      <td className="py-3 px-5 font-medium text-slate-900 max-w-xs truncate">
                        {row.showTitle}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600">
                        {row.eventType}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                        {row.episode}/{row.totalEpisodes}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 capitalize">
                        {row.webhookType}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <span
                          className={
                            row.deliveryStatus === 'sent'
                              ? 'font-medium text-emerald-700'
                              : 'font-medium text-red-700'
                          }
                        >
                          {row.deliveryStatus === 'sent'
                            ? `Delivered (HTTP ${row.httpStatus ?? 200})`
                            : row.errorMessage || `Failed (HTTP ${row.httpStatus ?? 'ERR'})`}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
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
