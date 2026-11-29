import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';

const ANILIST_USERNAME_REGEX = /^[a-zA-Z0-9_-]{1,50}$/;
const DISCORD_ALLOWED_HOSTS = new Set([
  'discord.com',
  'discordapp.com',
  'ptb.discord.com',
  'canary.discord.com',
]);
const DISCORD_WEBHOOK_PATH_REGEX = /^\/api\/webhooks\/\d{17,22}\/[a-zA-Z0-9_-]{30,120}$/;
const NTFY_TOPIC_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;

export function validateAniListUsername(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new Error('AniList username must be a text string.');
  }
  const trimmed = raw.trim();
  if (!ANILIST_USERNAME_REGEX.test(trimmed)) {
    throw new Error(
      'AniList username may only contain letters, numbers, underscores, and hyphens (1–50 characters).'
    );
  }
  return trimmed;
}

export function generateCalendarToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

export function verifyCalendarToken(provided: unknown, expected: string): boolean {
  if (typeof provided !== 'string' || !expected) {
    return false;
  }
  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

export function sanitizeExternalUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') {
    return null;
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function isPrivateOrReservedIp(ip: string): boolean {
  const ipVersion = net.isIP(ip);
  if (ipVersion === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // Link-local / Cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // Multicast / reserved
    return false;
  }
  if (ipVersion === 6) {
    const lower = ip.toLowerCase();
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80') ||
      lower.startsWith('::ffff:')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

async function assertPublicDnsHost(hostname: string): Promise<void> {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    net.isIP(lower) !== 0
  ) {
    throw new Error('Webhook host must be a public domain name.');
  }

  let records: { address: string; family: number }[];
  try {
    records = await dns.lookup(hostname, { all: true });
  } catch {
    throw new Error(`Could not resolve webhook host "${hostname}".`);
  }

  if (!records.length) {
    throw new Error(`No DNS records found for webhook host "${hostname}".`);
  }

  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error('Webhook target resolves to a restricted network address.');
    }
  }
}

export async function validateWebhookConfig(
  rawType: unknown,
  rawUrl: unknown
): Promise<{ webhookType: 'discord' | 'ntfy' | null; webhookUrl: string | null }> {
  if (rawType === null || rawType === undefined || rawType === '') {
    return { webhookType: null, webhookUrl: null };
  }

  if (rawType !== 'discord' && rawType !== 'ntfy') {
    throw new Error('Webhook type must be either "discord" or "ntfy".');
  }

  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { webhookType: null, webhookUrl: null };
  }

  const trimmed = rawUrl.trim();

  if (rawType === 'discord') {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error('Discord webhook must be a valid https://discord.com/api/webhooks/... URL.');
    }

    if (parsed.protocol !== 'https:') {
      throw new Error('Discord webhook must use HTTPS.');
    }

    const host = parsed.hostname.toLowerCase();
    if (!DISCORD_ALLOWED_HOSTS.has(host)) {
      throw new Error(
        'Discord webhook host must be discord.com, discordapp.com, ptb.discord.com, or canary.discord.com.'
      );
    }

    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (!DISCORD_WEBHOOK_PATH_REGEX.test(cleanPath)) {
      throw new Error('Discord webhook path does not match /api/webhooks/<id>/<token>.');
    }

    await assertPublicDnsHost(host);
    return {
      webhookType: 'discord',
      webhookUrl: `https://${host}${cleanPath}`,
    };
  }

  // ntfy channel: accept either a bare topic name or https://ntfy.sh/<topic>
  let topic = '';
  if (NTFY_TOPIC_REGEX.test(trimmed)) {
    topic = trimmed;
  } else {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error('Enter an ntfy topic name (e.g. my-anime-alerts) or https://ntfy.sh/<topic>.');
    }

    if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'ntfy.sh') {
      throw new Error('ntfy endpoints must use https://ntfy.sh/<topic>.');
    }

    const cleanPath = parsed.pathname.replace(/^\/+|\/+$/g, '');
    if (!NTFY_TOPIC_REGEX.test(cleanPath)) {
      throw new Error('ntfy topic may only contain letters, numbers, underscores, and hyphens.');
    }
    topic = cleanPath;
  }

  await assertPublicDnsHost('ntfy.sh');
  return {
    webhookType: 'ntfy',
    webhookUrl: `https://ntfy.sh/${topic}`,
  };
}

export function maskWebhookUrl(
  type: 'discord' | 'ntfy' | null,
  url: string | null
): string | null {
  if (!type || !url) return null;
  try {
    const parsed = new URL(url);
    if (type === 'discord') {
      const parts = parsed.pathname.split('/').filter(Boolean);
      // ['api', 'webhooks', id, token]
      if (parts.length >= 4) {
        const token = parts[3];
        const tail = token.slice(-4);
        return `https://${parsed.hostname}/api/webhooks/${parts[2]}/••••••••${tail}`;
      }
    }
    if (type === 'ntfy') {
      const topic = parsed.pathname.replace(/^\/+/, '');
      if (topic.length > 10) {
        return `https://ntfy.sh/${topic.slice(0, 4)}••••${topic.slice(-3)}`;
      }
      return `https://ntfy.sh/${topic}`;
    }
  } catch {
    return null;
  }
  return null;
}

export function parsePositiveInt(raw: unknown, label: string): number {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    throw new Error(`Invalid ${label}.`);
  }
  return num;
}
