import { Router, Request, Response } from 'express';
import { query, queryOne, withTransaction } from '../db/database';
import { autoDeactivateAbsentMembers } from '../services/autoDeactivateAbsent';
import { asyncHandler } from '../utils/asyncHandler';
import { getTodayKolkataDate } from '../utils/time';

const router = Router();

const CRON_ADVISORY_LOCK_ID = 9042026;

function isAuthorizedCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return !process.env.VERCEL && process.env.NODE_ENV !== 'production';
  }
  const authHeader = req.headers.authorization;
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const headerSecret = typeof req.headers['x-cron-secret'] === 'string' ? req.headers['x-cron-secret'].trim() : null;
  return bearer === secret || headerSecret === secret;
}

/**
 * Scheduled reconciliation endpoint (for Vercel Cron or external scheduler).
 * - Uses PostgreSQL advisory lock to prevent duplicate concurrent execution.
 * - Identifies overdue Scheduled / In Progress events (event_date < today IST) for admin review.
 * - Does NOT automatically mark members Absent solely because midnight passed;
 *   event completion (POST /api/events/:id/complete) remains authoritative.
 * - Runs absence reconciliation for active members.
 */
async function runReconciliation(_req: Request, res: Response): Promise<void> {
  if (!isAuthorizedCron(_req)) {
    res.status(401).json({ error: 'Unauthorized cron invocation' });
    return;
  }

  const todayIst = getTodayKolkataDate();

  const result = await withTransaction(async (client) => {
    const lockRes = await queryOne<{ locked: boolean }>(
      'SELECT pg_try_advisory_xact_lock($1) AS locked',
      [CRON_ADVISORY_LOCK_ID],
      client
    );
    if (!lockRes?.locked) {
      return { skipped: true, reason: 'Another reconciliation run is already in progress' };
    }

    const overdueEvents = await query<{
      id: string;
      event_name: string;
      event_date: string;
      status: string;
    }>(
      `SELECT id, event_name, event_date::text AS event_date, status
       FROM sabha_events
       WHERE status IN ('Scheduled', 'In Progress')
         AND event_date < $1::date
       ORDER BY event_date ASC`,
      [todayIst],
      client
    );

    const deactivatedCodes = await autoDeactivateAbsentMembers(client, undefined, null);

    if (overdueEvents.length > 0) {
      console.warn(
        `[Cron] ${overdueEvents.length} overdue incomplete Sabha event(s) require admin finalization.`
      );
    }

    return {
      skipped: false,
      today_ist: todayIst,
      overdue_incomplete_events: overdueEvents,
      reconciled_deactivated_codes: deactivatedCodes,
    };
  });

  res.json(result);
}

router.post('/reconcile', asyncHandler(runReconciliation));
router.get('/reconcile', asyncHandler(runReconciliation));

export default router;
