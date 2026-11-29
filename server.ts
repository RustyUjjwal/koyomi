import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import cron from 'node-cron';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { refreshStaleSharedShows } from './server/anilist.ts';
import { createApp } from './server/app.ts';
import { initDb } from './server/db.ts';
import { getCronSchedule, runSmartTriggers } from './server/notifier.ts';

function startLocalCronScheduler(): void {
  const schedule = getCronSchedule();
  cron.schedule(schedule, async () => {
    try {
      await refreshStaleSharedShows(50);
    } catch (err) {
      console.error('[koyomi-cron] Shared show cache refresh failed:', err);
    }

    try {
      const result = await runSmartTriggers();
      if (result.sentCount > 0 || result.failedCount > 0) {
        console.log(
          `[koyomi-cron] Triggers checked: sent=${result.sentCount}, failed=${result.failedCount}, duplicates_skipped=${result.skippedDuplicates}`
        );
      }
    } catch (err) {
      console.error('[koyomi-cron] Trigger run failed:', err);
    }
  });
}

async function startServer() {
  await initDb();

  const app = createApp();
  const PORT = 3000;

  // Start background 15-minute cron scheduler for local / always-on deployments
  startLocalCronScheduler();

  // Frontend Serving (Vite middleware in dev, dist/ static in production)
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Koyomi server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Koyomi server:', err);
  process.exit(1);
});
