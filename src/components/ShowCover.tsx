import { useState } from 'react';
import { Film } from 'lucide-react';

interface ShowCoverProps {
  coverUrl: string | null;
  title: string;
  accentColor?: string | null;
  size?: 'sm' | 'md';
}

export function ShowCover({ coverUrl, title, accentColor, size = 'md' }: ShowCoverProps) {
  const [failed, setFailed] = useState(false);
  const dimensions = size === 'sm' ? 'w-9 h-12' : 'w-11 h-16';

  if (!coverUrl || failed) {
    return (
      <div
        className={`${dimensions} shrink-0 rounded-md border border-slate-200 bg-slate-100 flex flex-col items-center justify-center text-slate-400 overflow-hidden`}
        style={accentColor ? { backgroundColor: `${accentColor}14` } : undefined}
        aria-label={title}
      >
        <Film className="w-4 h-4" />
      </div>
    );
  }

  return (
    <img
      src={coverUrl}
      alt={title}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${dimensions} shrink-0 rounded-md object-cover border border-slate-200 bg-slate-100`}
    />
  );
}
