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
  submitLabel = 'Sync profile',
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
        <div className="px-3.5 py-2.5 bg-danger-soft border border-danger/30 rounded-[5px] text-xs text-danger">
          {error}
        </div>
      )}

      <div>
        <label
          htmlFor="anilist-username"
          className="block text-xs font-medium text-ink-muted mb-1.5"
        >
          AniList username, ID, or profile URL
        </label>
        <input
          id="anilist-username"
          type="text"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="e.g. Josh, 5429396, or anilist.co/user/..."
          className="w-full min-h-[44px] px-3.5 py-2.5 text-base md:text-sm bg-canvas border border-rule rounded-[5px] text-ink placeholder:text-ink-faint focus:outline-none focus:border-accent"
        />
        <p className="text-xs text-ink-faint mt-1.5 leading-relaxed">
          Reads your public Watching and Planning lists directly from AniList.
        </p>
      </div>

      <div className="pt-1">
        <label className="flex items-center gap-3 min-h-[44px] text-xs sm:text-sm md:text-xs font-medium text-ink-muted cursor-pointer">
          <input
            type="checkbox"
            checked={enableWebhook}
            onChange={(e) => setEnableWebhook(e.target.checked)}
            className="h-5 w-5 md:h-4 md:w-4 rounded-[3px] border-rule accent-accent shrink-0"
          />
          Add a Discord webhook or ntfy topic now (optional)
        </label>
      </div>

      {enableWebhook && (
        <div className="pt-3 border-t border-rule-subtle space-y-3">
          <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-sunken rounded-[5px]">
            <button
              type="button"
              onClick={() => setWebhookType('discord')}
              className={`min-h-[40px] lg:min-h-0 px-3 py-1.5 text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
              className={`min-h-[40px] lg:min-h-0 px-3 py-1.5 text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                webhookType === 'ntfy'
                  ? 'bg-surface text-ink'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              ntfy.sh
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
                : 'my-anime-alerts'
            }
            className="w-full min-h-[44px] px-3.5 py-2 text-base md:text-xs font-mono bg-canvas border border-rule rounded-[5px] text-ink placeholder:text-ink-faint focus:outline-none focus:border-accent"
          />
        </div>
      )}

      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="w-full sm:w-auto min-h-[44px] lg:min-h-[38px] px-4 py-2 text-xs font-medium text-ink bg-surface border border-rule rounded-[5px] hover:bg-sunken transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="w-full sm:w-auto min-h-[44px] lg:min-h-[38px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium bg-cta text-cta-fg rounded-[5px] hover:bg-cta-hover disabled:opacity-55 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          {submitting ? 'Syncing from AniList...' : submitLabel}
        </button>
      </div>
    </form>
  );
}

export type { UserProfile };
