import { useEffect } from 'react';
import { X } from 'lucide-react';

interface PrivacyInfoModalProps {
  open: boolean;
  onClose: () => void;
}

export function PrivacyInfoModal({ open, onClose }: PrivacyInfoModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-6 bg-black/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-info-title"
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-xl bg-surface border-t md:border border-rule rounded-t-xl md:rounded-md flex flex-col max-h-[88dvh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 sm:px-6 pt-3 md:pt-5 pb-4 border-b border-rule shrink-0">
          <div className="w-10 h-1 bg-rule rounded-full mx-auto mb-3 md:hidden" />
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2
                id="privacy-info-title"
                className="text-lg font-display font-medium text-ink"
              >
                How your data works
              </h2>
              <p className="text-xs text-ink-muted mt-1">
                Where your profiles live and what Koyomi stores.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close info dialog"
              className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center text-ink-faint hover:text-ink rounded-md cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <dl className="px-5 sm:px-6 divide-y divide-rule-subtle text-sm overflow-y-auto flex-1">
          <div className="py-4">
            <dt className="font-medium text-ink">1. Private to this browser</dt>
            <dd className="mt-1.5 text-ink-muted leading-relaxed text-[13px] sm:text-sm">
              When you open Koyomi, your browser generates a private key saved locally on your
              device. Anyone else opening the link gets a separate empty workspace, so other
              visitors never see your profiles, webhook URLs, or calendar links.
            </dd>
          </div>

          <div className="py-4">
            <dt className="font-medium text-ink">2. No passwords or accounts</dt>
            <dd className="mt-1.5 text-ink-muted leading-relaxed text-[13px] sm:text-sm">
              Koyomi never asks for an AniList login. It only reads your public Watching and
              Planning anime lists from AniList.
            </dd>
          </div>

          <div className="py-4">
            <dt className="font-medium text-ink">3. Kept only for calendars and alerts</dt>
            <dd className="mt-1.5 text-ink-muted leading-relaxed text-[13px] sm:text-sm">
              Only a one-way fingerprint of your browser key is stored to keep your profiles
              separate. Your synced list, secret calendar token, and webhook address remain so
              calendar apps and background finale alerts keep running when this tab is closed.
              Broadcast times are cached once per anime so everyone shares the same public schedule.
            </dd>
          </div>

          <div className="py-4">
            <dt className="font-medium text-ink">4. Switching devices</dt>
            <dd className="mt-1.5 text-ink-muted leading-relaxed text-[13px] sm:text-sm">
              Reopen Koyomi on a new device (or after clearing browser storage) and enter your
              AniList username, numeric ID, or profile URL to pull your lists right back. Existing
              calendar subscriptions keep updating on their own.
            </dd>
          </div>

          <div className="py-4">
            <dt className="font-medium text-ink">5. Reset anytime</dt>
            <dd className="mt-1.5 text-ink-muted leading-relaxed text-[13px] sm:text-sm">
              Remove any profile or webhook to delete it immediately. Webhook tokens are masked
              after saving, and you can use <strong className="font-medium text-ink">Rotate link</strong>{' '}
              in Calendar Feed to invalidate an old subscription URL.
            </dd>
          </div>
        </dl>

        <div className="px-5 sm:px-6 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] md:py-4 border-t border-rule bg-canvas/60 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full md:w-auto min-h-[44px] lg:min-h-[38px] px-5 py-2 text-xs font-medium bg-cta text-cta-fg rounded-[5px] hover:bg-cta-hover transition-colors whitespace-nowrap cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
