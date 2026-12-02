import { query, queryOne, withTransaction } from '../db/database';
import { getTodayKolkataDate } from '../utils/time';

/**
 * Automatically marks all remaining unmarked Active people as 'Absent'
 * for any (attendance_date, session_id) whose date is strictly before
 * today's date in Asia/Kolkata (i.e. after 12:00 AM midnight IST),
 * then checks if any Active member now has 4 consecutive absences.
 */
export async function autoMarkRemainingAbsent(): Promise<number> {
  const todayIst = getTodayKolkataDate();
  const admin = await queryOne<{ id: number }>('SELECT id FROM admins ORDER BY id ASC LIMIT 1');

  if (!admin) return 0;

  const pastSessions = await query<{ attendance_date: string; session_id: number }>(
    `SELECT DISTINCT attendance_date, session_id
     FROM attendance
     WHERE attendance_date < $1`,
    [todayIst]
  );

  let totalMarked = 0;

  if (pastSessions.length > 0) {
    const nowIso = new Date().toISOString();

    await withTransaction(async (client) => {
      for (const pair of pastSessions) {
        const unmarked = await query<{ person_id: number }>(
          `SELECT p.id as person_id
           FROM people p
           WHERE p.status = 'Active'
             AND NOT EXISTS (
               SELECT 1 FROM attendance a
               WHERE a.person_id = p.id
                 AND a.session_id = $1
                 AND a.attendance_date = $2
             )`,
          [pair.session_id, pair.attendance_date],
          client
        );

        for (const u of unmarked) {
          const res = await client.query(
            `INSERT INTO attendance
               (person_id, session_id, attendance_date, status, marked_at, updated_at, marked_by)
             VALUES ($1, $2, $3, 'Absent', $4, $5, $6)
             ON CONFLICT (person_id, session_id, attendance_date) DO NOTHING`,
            [u.person_id, pair.session_id, pair.attendance_date, nowIso, nowIso, admin.id]
          );
          if ((res.rowCount ?? 0) > 0) totalMarked++;
        }
      }
    });

    if (totalMarked > 0) {
      console.log(`[Auto-Absent] Marked ${totalMarked} unmarked past-midnight records as Absent.`);
    }
  }

  await autoDeactivateAbsentMembers();
  return totalMarked;
}

/**
 * Automatically sets any Active member to 'Inactive' if their last 4
 * sabha attendance records are all 'Absent'.
 * Returns the list of person_codes that were deactivated.
 */
export async function autoDeactivateAbsentMembers(personIds?: number[]): Promise<string[]> {
  const activePeople =
    personIds && personIds.length > 0
      ? await query<{ id: number; person_code: string; full_name: string }>(
          "SELECT id, person_code, full_name FROM people WHERE status = 'Active' AND id = ANY($1::int[])",
          [personIds]
        )
      : await query<{ id: number; person_code: string; full_name: string }>(
          "SELECT id, person_code, full_name FROM people WHERE status = 'Active'"
        );

  if (activePeople.length === 0) return [];

  const nowIso = new Date().toISOString();
  const deactivatedCodes: string[] = [];

  for (const person of activePeople) {
    const lastFour = await query<{ status: 'Present' | 'Absent' }>(
      `SELECT status
       FROM attendance
       WHERE person_id = $1
       ORDER BY attendance_date DESC, id DESC
       LIMIT 4`,
      [person.id]
    );
    if (lastFour.length === 4 && lastFour.every((r) => r.status === 'Absent')) {
      await query("UPDATE people SET status = 'Inactive', updated_at = $1 WHERE id = $2", [
        nowIso,
        person.id,
      ]);
      deactivatedCodes.push(person.person_code);
      console.log(
        `[Auto-Inactive] ${person.person_code} (${person.full_name}) moved to Inactive after 4 consecutive absences.`
      );
    }
  }

  return deactivatedCodes;
}

export function startAutoAbsentScheduler(): NodeJS.Timeout {
  // Run immediately on startup, then check every 60 seconds for 12:00 AM IST rollover
  autoMarkRemainingAbsent().catch((err) => {
    console.error('[Auto-Absent] Initial run error:', err);
  });

  return setInterval(() => {
    autoMarkRemainingAbsent().catch((err) => {
      console.error('[Auto-Absent] Scheduler error:', err);
    });
  }, 60 * 1000);
}
