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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-info-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-white border-t sm:border border-slate-200 rounded-t-2xl sm:rounded-xl flex flex-col max-h-[88dvh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 sm:px-6 pt-3 sm:pt-5 pb-4 border-b border-slate-200 shrink-0">
          <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-3 sm:hidden" />
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 id="privacy-info-title" className="text-base font-semibold text-slate-900">
                How Your Data &amp; Privacy Work
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Plain-English summary of where your profiles live and who can see them.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close info dialog"
              className="min-h-[40px] min-w-[40px] -mr-2 -mt-1 flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <dl className="px-5 sm:px-6 divide-y divide-slate-200 text-sm overflow-y-auto flex-1">
          <div className="py-4">
            <dt className="font-semibold text-slate-900">
              1. Private to your browser
            </dt>
            <dd className="mt-1.5 text-slate-600 leading-relaxed text-[13px] sm:text-sm">
              When you open Koyomi, your browser generates its own private key and saves it locally
              on your device. Anyone else opening this link gets a completely separate empty space,
              so other visitors can never see your tracked AniList profiles, webhook URLs, or
              calendar links.
            </dd>
          </div>

          <div className="py-4">
            <dt className="font-semibold text-slate-900">
              2. No account login or passwords collected
            </dt>
            <dd className="mt-1.5 text-slate-600 leading-relaxed text-[13px] sm:text-sm">
              Koyomi never asks for an AniList password or login and does not collect personal
              accounts for an admin to browse. It only reads your public{' '}
              <span className="font-mono text-xs text-slate-800">CURRENT</span> and{' '}
              <span className="font-mono text-xs text-slate-800">PLANNING</span> anime lists from
              AniList.
            </dd>
          </div>

          <div className="py-4">
            <dt className="font-semibold text-slate-900">
              3. What the app stores so calendars &amp; alerts keep working
            </dt>
            <dd className="mt-1.5 text-slate-600 leading-relaxed text-[13px] sm:text-sm">
              Your private browser key stays on your device — only a one-way scrambled fingerprint
              is used to isolate your profiles. The app keeps your synced anime list, secret
              calendar token, and webhook destination only so Google/Apple Calendar polling and
              background finale alerts work even while your browser is closed. Anime airing times
              are cached once per show so everyone shares the same public schedule.
            </dd>
          </div>

          <div className="py-4">
            <dt className="font-semibold text-slate-900">
              4. Returning later or using another device
            </dt>
            <dd className="mt-1.5 text-slate-600 leading-relaxed text-[13px] sm:text-sm">
              Come back on this same browser and your tracked profiles appear automatically. If you
              open Koyomi on a new phone or computer (or clear browser storage), just enter your
              AniList username, numeric user ID, or profile URL again to pull your live lists right
              back — and any calendar feed you already subscribed to keeps updating on its own.
            </dd>
          </div>

          <div className="py-4">
            <dt className="font-semibold text-slate-900">
              5. You can wipe or reset anytime
            </dt>
            <dd className="mt-1.5 text-slate-600 leading-relaxed text-[13px] sm:text-sm">
              Remove any tracked profile or webhook whenever you like to delete it immediately. Your
              Discord or ntfy destination is always masked after saving, and you can hit{' '}
              <strong className="font-medium text-slate-900">Rotate Token</strong> in Calendar Feed
              at any time to invalidate an old .ics link.
            </dd>
          </div>
        </dl>

        <div className="px-5 sm:px-6 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:py-4 border-t border-slate-200 bg-slate-50/60 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-5 py-2.5 sm:py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
