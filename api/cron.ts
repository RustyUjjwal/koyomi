import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { refreshStaleSharedShows } from '../server/anilist.ts';
import { initDb } from '../server/db.ts';
import { runSmartTriggers } from '../server/notifier.ts';

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>): void {
  res.statusCode = status;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function isValidBearerSecret(authHeader: string | undefined, expectedSecret: string): boolean {
  if (!authHeader || !expectedSecret) {
    return false;
  }
  const expected = `Bearer ${expectedSecret}`;
  const providedBuf = Buffer.from(authHeader, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const cronSecret = process.env.CRON_SECRET?.trim() || '';
  if (!cronSecret) {
    sendJson(res, 500, { error: 'CRON_SECRET environment variable is not configured.' });
    return;
  }

  const authHeader =
    typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
  if (!isValidBearerSecret(authHeader, cronSecret)) {
    sendJson(res, 401, { error: 'Unauthorized.' });
    return;
  }

  try {
    await initDb();
    const refresh = await refreshStaleSharedShows(50);
    const triggers = await runSmartTriggers();
    sendJson(res, 200, {
      ok: true,
      refreshedShows: refresh.refreshedShows,
      refreshApiCalls: refresh.apiCalls,
      evaluatedCount: triggers.evaluatedCount,
      sentCount: triggers.sentCount,
      failedCount: triggers.failedCount,
      skippedDuplicates: triggers.skippedDuplicates,
    });
  } catch (err) {
    console.error('[koyomi-vercel-cron] Run failed:', err);
    sendJson(res, 500, { error: 'Cron execution failed.' });
  }
}
