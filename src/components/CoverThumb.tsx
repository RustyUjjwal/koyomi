import { useState } from 'react';

interface CoverThumbProps {
  src: string | null;
  title: string;
  accentColor?: string | null;
  size?: 'sm' | 'md';
}

export function CoverThumb({ src, title, accentColor, size = 'md' }: CoverThumbProps) {
  const [failed, setFailed] = useState(false);
  const dims = size === 'sm' ? 'w-8 h-11 rounded' : 'w-10 h-14 rounded-md';
  const initials = title
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  if (!src || failed) {
    return (
      <div
        className={`${dims} shrink-0 flex items-center justify-center border border-slate-200 bg-slate-100 text-slate-600 font-display text-xs font-semibold select-none`}
        style={accentColor ? { backgroundColor: `${accentColor}18`, color: '#1e293b' } : undefined}
        aria-hidden="true"
      >
        {initials || 'AN'}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={`${title} cover art`}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${dims} shrink-0 object-cover border border-slate-200 bg-slate-100`}
      loading="lazy"
    />
  );
}
