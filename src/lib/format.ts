export function formatLocalDateTime(epochSeconds: number | null | undefined): string {
  if (!epochSeconds) return '—';
  const date = new Date(epochSeconds * 1000);
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatLocalDayHeading(epochSeconds: number): string {
  const date = new Date(epochSeconds * 1000);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOfTarget - startOfToday) / (24 * 60 * 60 * 1000));

  const formatted = new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  }).format(date);

  if (diffDays === 0) return `Today — ${formatted}`;
  if (diffDays === 1) return `Tomorrow — ${formatted}`;
  if (diffDays === -1) return `Yesterday — ${formatted}`;
  return formatted;
}

export function formatLocalTime(epochSeconds: number): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(epochSeconds * 1000));
}

export function formatRelativeTime(epochSeconds: number | null | undefined): string {
  if (!epochSeconds) return 'Never';
  const diffSec = epochSeconds - Math.floor(Date.now() / 1000);
  const absSec = Math.abs(diffSec);

  if (absSec < 60) {
    return diffSec >= 0 ? 'in <1m' : 'just now';
  }

  const mins = Math.floor(absSec / 60);
  const hours = Math.floor(absSec / 3600);
  const days = Math.floor(absSec / 86400);

  let unit: string;
  if (days >= 1) {
    const remHours = Math.floor((absSec % 86400) / 3600);
    unit = remHours > 0 && days < 7 ? `${days}d ${remHours}h` : `${days}d`;
  } else if (hours >= 1) {
    const remMins = Math.floor((absSec % 3600) / 60);
    unit = remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
  } else {
    unit = `${mins}m`;
  }

  return diffSec >= 0 ? `in ${unit}` : `${unit} ago`;
}

export function dayKey(epochSeconds: number): string {
  const d = new Date(epochSeconds * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
