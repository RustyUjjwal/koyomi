import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server/app.ts';
import { initDb } from '../server/db.ts';

const app = createApp();

function isAllowedRewrittenPath(candidate: string): boolean {
  if (!candidate.startsWith('/api/') && !candidate.startsWith('/cal/')) {
    return false;
  }
  if (
    candidate.includes('..') ||
    candidate.includes('\\') ||
    candidate.includes('//') ||
    candidate.includes('\0') ||
    candidate.includes('\r') ||
    candidate.includes('\n')
  ) {
    return false;
  }
  return true;
}

function sendJsonError(res: ServerResponse, status: number, message: string): void {
  if (res.headersSent) return;
  res.statusCode = status;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: message }));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const rawUrl = req.url || '/';
  const parsed = new URL(rawUrl, 'http://localhost');

  // Reconstruct the original Express route when Vercel rewrites /api/* or /cal/* here
  if (parsed.pathname === '/api/index' || parsed.pathname === '/api/index.ts') {
    const rewrittenPath = parsed.searchParams.get('__path');
    if (rewrittenPath) {
      if (!isAllowedRewrittenPath(rewrittenPath)) {
        sendJsonError(res, 400, 'Invalid request path.');
        return;
      }
      parsed.searchParams.delete('__path');
      const qs = parsed.searchParams.toString();
      req.url = qs ? `${rewrittenPath}?${qs}` : rewrittenPath;
    }
  }

  try {
    await initDb();
  } catch (err) {
    console.error('[koyomi-vercel] Database initialization failed:', err);
    sendJsonError(res, 500, 'Database initialization failed.');
    return;
  }

  await new Promise<void>((resolve) => {
    const done = () => resolve();
    res.once('finish', done);
    res.once('close', done);
    app(req, res);
  });
}
