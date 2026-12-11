import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireCronAuth } from './_lib/cron-auth';
import {
  getServiceSupabase,
  runApproveComments,
  runApprovePayments,
  runCheckApi,
  runExpireSubscriptions,
  runSyncMovies,
  type TaskResult,
} from './_lib/cron-tasks';

/**
 * Unified cron endpoint for 1-minute external scheduler pings (cron-job.org).
 * - Every 1 min: approve-payments, expire-subscriptions, approve-comments
 * - Every 15 min: check-api
 * - Every 24 hours: sync-movies (throttled via api_sync_logs)
 * Optional query params: ?task=<name> to run a single task, ?force=true to bypass throttling.
 */
function noopTask(name: string): TaskResult { return { success: true, task: name, skipped: true }; }
async function safeRun(name: string, fn: () => Promise<TaskResult>): Promise<TaskResult> {
  try { return await fn(); } catch { return { success: false, task: name, error: 'task crashed' }; }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!requireCronAuth(req, res)) return;

  const startedAt = new Date().toISOString();
  const supabase = getServiceSupabase();
  if (!supabase) {
    return res.status(500).json({
      success: false,
      message: 'Supabase service credentials are not configured.',
    });
  }

  const taskParam = typeof req.query.task === 'string' ? req.query.task : '';
  const force = req.query.force === 'true' || req.query.force === '1';

  if (taskParam) {
    let result: TaskResult;
    switch (taskParam) {
      case 'approve-payments':
        result = await safeRun('approve-payments', () => runApprovePayments(supabase));
        break;
      case 'expire-subscriptions':
        result = await safeRun('expire-subscriptions', () => runExpireSubscriptions(supabase));
        break;
      case 'approve-comments':
        result = await safeRun('approve-comments', () => runApproveComments(supabase));
        break;
      case 'check-api':
        result = await safeRun('check-api', () => runCheckApi());
        break;
      case 'sync-movies':
        result = await safeRun('sync-movies', () => runSyncMovies(supabase, force));
        break;
      default:
        return res.status(400).json({ success: false, message: `Unknown task: ${taskParam}` });
    }
    return res.status(result.success ? 200 : 500).json({ ...result, started_at: startedAt, completed_at: new Date().toISOString() });
  }

  const minute = new Date().getUTCMinutes();
  const shouldCheckApi = force || minute % 15 === 0;

  const [payments, subscriptions, comments, apiHealth, movies] = await Promise.all([
    safeRun('approve-payments', () => runApprovePayments(supabase)),
    safeRun('expire-subscriptions', () => runExpireSubscriptions(supabase)),
    safeRun('approve-comments', () => runApproveComments(supabase)),
    shouldCheckApi
      ? safeRun('check-api', () => runCheckApi())
      : Promise.resolve<TaskResult>({ success: true, task: 'check-api', skipped: true }),
    safeRun('sync-movies', () => runSyncMovies(supabase, force)),
  ]);

  const results = [payments, subscriptions, comments, apiHealth, movies];
  const allOk = results.every((r) => r.success);

  return res.status(allOk ? 200 : 207).json({
    success: allOk,
    started_at: startedAt,
    completed_at: new Date().toISOString(),
    results,
  });
}
