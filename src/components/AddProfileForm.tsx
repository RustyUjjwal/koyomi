import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { UserProfile, WebhookType } from '../types.ts';
import { api, SyncResponse } from '../lib/api.ts';

interface AddProfileFormProps {
  onSuccess: (response: SyncResponse) => void;
  onCancel?: () => void;
  submitLabel?: string;
}

export function AddProfileForm({
  onSuccess,
  onCancel,
  submitLabel = 'Sync AniList Profile',
}: AddProfileFormProps) {
  const [username, setUsername] = useState('');
  const [enableWebhook, setEnableWebhook] = useState(false);
  const [webhookType, setWebhookType] = useState<WebhookType>('discord');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = username.trim();
    if (!cleaned) {
      setError('Enter an AniList username, numeric user ID, or profile URL.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const response = await api.addUser({
        username: cleaned,
        webhookType: enableWebhook ? webhookType : null,
        webhookUrl: enableWebhook ? webhookUrl.trim() : null,
      });
      onSuccess(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect AniList profile.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
          {error}
        </div>
      )}

      <div>
        <label
          htmlFor="anilist-username"
          className="block text-xs font-medium text-slate-700 mb-1.5"
        >
          AniList Username, User ID, or Profile URL
        </label>
        <input
          id="anilist-username"
          type="text"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="e.g. Josh, 5429396, or https://anilist.co/user/..."
          className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
        />
        <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
          Pulls live <span className="font-mono">CURRENT</span> and{' '}
          <span className="font-mono">PLANNING</span> anime lists directly from AniList&apos;s
          public GraphQL API.
        </p>
      </div>

      <div className="pt-1">
        <label className="flex items-center gap-2.5 min-h-[40px] text-xs font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={enableWebhook}
            onChange={(e) => setEnableWebhook(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600 shrink-0"
          />
          Configure Discord webhook or ntfy topic now (optional)
        </label>
      </div>

      {enableWebhook && (
        <div className="p-3.5 sm:p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
          <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
            <button
              type="button"
              onClick={() => setWebhookType('discord')}
              className={`px-3 py-2 sm:py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                webhookType === 'discord'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Discord Webhook
            </button>
            <button
              type="button"
              onClick={() => setWebhookType('ntfy')}
              className={`px-3 py-2 sm:py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                webhookType === 'ntfy'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ntfy Topic
            </button>
          </div>
          <input
            type="text"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder={
              webhookType === 'discord'
                ? 'https://discord.com/api/webhooks/...'
                : 'my-anime-binge-topic'
            }
            className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
          />
        </div>
      )}

      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2.5 sm:py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="w-full sm:w-auto min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 text-xs font-medium text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          {submitting ? 'Syncing from AniList...' : submitLabel}
        </button>
      </div>
    </form>
  );
}

export type { UserProfile };
