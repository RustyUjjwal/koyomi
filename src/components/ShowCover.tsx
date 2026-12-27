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
  const dimensions = size === 'sm' ? 'w-9 h-[50px]' : 'w-11 h-16';

  if (!coverUrl || failed) {
    return (
      <div
        className={`${dimensions} shrink-0 rounded-[3px] border border-rule bg-sunken flex flex-col items-center justify-center text-ink-faint overflow-hidden`}
        style={accentColor ? { backgroundColor: `${accentColor}1c` } : undefined}
        aria-label={title}
      >
        <Film className="w-3.5 h-3.5" />
      </div>
    );
  }

  return (
    <img
      src={coverUrl}
      alt={title}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${dimensions} shrink-0 rounded-[3px] object-cover border border-rule-subtle bg-sunken`}
      loading="lazy"
    />
  );
}
