import type { Config } from '@netlify/functions';
import { refreshStaleSharedShows } from '../../server/anilist.ts';
import { initDb } from '../../server/db.ts';
import { runSmartTriggers } from '../../server/notifier.ts';

export default async function handler() {
  await initDb();

  try {
    const refresh = await refreshStaleSharedShows(50);
    console.log(
      `[koyomi-cron] Refreshed ${refresh.refreshedShows} stale shows (${refresh.apiCalls} API calls)`
    );
  } catch (err) {
    console.error('[koyomi-cron] Shared show cache refresh failed:', err);
  }

  try {
    const result = await runSmartTriggers();
    console.log(
      `[koyomi-cron] Triggers checked: evaluated=${result.evaluatedCount}, sent=${result.sentCount}, failed=${result.failedCount}, duplicates_skipped=${result.skippedDuplicates}`
    );
  } catch (err) {
    console.error('[koyomi-cron] Trigger run failed:', err);
  }
}

export const config: Config = {
  schedule: '*/15 * * * *',
};
