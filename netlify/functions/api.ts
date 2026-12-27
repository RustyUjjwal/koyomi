import type { Handler, HandlerContext, HandlerEvent, HandlerResponse } from '@netlify/functions';
import serverless from 'serverless-http';
import { createApp } from '../../server/app.ts';
import { initDb } from '../../server/db.ts';

const app = createApp();
const expressHandler = serverless(app);

const FUNCTION_PREFIX = '/.netlify/functions/api';

export const handler: Handler = async (
  event: HandlerEvent,
  context: HandlerContext
): Promise<HandlerResponse> => {
  await initDb();

  // Normalize Netlify redirect paths so Express always sees exact /api/* and /cal/* routes
  const rawPath = event.path || '/';
  const normalizedPath = rawPath.startsWith(FUNCTION_PREFIX)
    ? rawPath.slice(FUNCTION_PREFIX.length) || '/'
    : rawPath;

  const normalizedEvent: HandlerEvent = {
    ...event,
    path: normalizedPath,
  };

  return (await expressHandler(normalizedEvent, context)) as HandlerResponse;
};
