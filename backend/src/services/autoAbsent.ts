import { DatabaseSync } from 'node:sqlite';
import { getTodayKolkataDate } from '../utils/time';

/**
 * Automatically marks all remaining unmarked Active people as 'Absent'
 * for any (attendance_date, session_id) whose date is strictly before
 * today's date in Asia/Kolkata (i.e. after 12:00 AM midnight IST),
 * then checks if any Active member now has 4 consecutive absences.
 */
export function autoMarkRemainingAbsent(db: DatabaseSync): number {
  const todayIst = getTodayKolkataDate();
  const admin = db.prepare('SELECT id FROM admins ORDER BY id ASC LIMIT 1').get() as
    | { id: number }
    | undefined;

  if (!admin) return 0;

  const pastSessions = db
    .prepare(
      `SELECT DISTINCT attendance_date, session_id
       FROM attendance
       WHERE attendance_date < ?`
    )
    .all(todayIst) as { attendance_date: string; session_id: number }[];

  let totalMarked = 0;

  if (pastSessions.length > 0) {
    const findUnmarked = db.prepare(`
      SELECT p.id as person_id
      FROM people p
      WHERE p.status = 'Active'
        AND NOT EXISTS (
          SELECT 1 FROM attendance a
          WHERE a.person_id = p.id
            AND a.session_id = ?
            AND a.attendance_date = ?
        )
    `);

    const insertAbsent = db.prepare(`
      INSERT OR IGNORE INTO attendance
        (person_id, session_id, attendance_date, status, marked_at, updated_at, marked_by)
      VALUES (?, ?, ?, 'Absent', ?, ?, ?)
    `);

    const nowIso = new Date().toISOString();

    db.exec('BEGIN TRANSACTION;');
    try {
      for (const pair of pastSessions) {
        const unmarked = findUnmarked.all(pair.session_id, pair.attendance_date) as {
          person_id: number;
        }[];
        for (const u of unmarked) {
          const res = insertAbsent.run(
            u.person_id,
            pair.session_id,
            pair.attendance_date,
            nowIso,
            nowIso,
            admin.id
          );
          if (res.changes > 0) totalMarked++;
        }
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    if (totalMarked > 0) {
      console.log(`[Auto-Absent] Marked ${totalMarked} unmarked past-midnight records as Absent.`);
    }
  }

  autoDeactivateAbsentMembers(db);
  return totalMarked;
}

/**
 * Automatically sets any Active member to 'Inactive' if their last 4
 * sabha attendance records are all 'Absent'.
 * Returns the list of person_codes that were deactivated.
 */
export function autoDeactivateAbsentMembers(
  db: DatabaseSync,
  personIds?: number[]
): string[] {
  const activePeople = (
    personIds && personIds.length > 0
      ? db
          .prepare(
            `SELECT id, person_code, full_name FROM people WHERE status = 'Active' AND id IN (${personIds
              .map(() => '?')
              .join(',')})`
          )
          .all(...personIds)
      : db.prepare("SELECT id, person_code, full_name FROM people WHERE status = 'Active'").all()
  ) as { id: number; person_code: string; full_name: string }[];

  if (activePeople.length === 0) return [];

  const lastFourStmt = db.prepare(`
    SELECT status
    FROM attendance
    WHERE person_id = ?
    ORDER BY attendance_date DESC, id DESC
    LIMIT 4
  `);

  const deactivateStmt = db.prepare(
    "UPDATE people SET status = 'Inactive', updated_at = ? WHERE id = ?"
  );

  const nowIso = new Date().toISOString();
  const deactivatedCodes: string[] = [];

  for (const person of activePeople) {
    const lastFour = lastFourStmt.all(person.id) as { status: 'Present' | 'Absent' }[];
    if (lastFour.length === 4 && lastFour.every((r) => r.status === 'Absent')) {
      deactivateStmt.run(nowIso, person.id);
      deactivatedCodes.push(person.person_code);
      console.log(
        `[Auto-Inactive] ${person.person_code} (${person.full_name}) moved to Inactive after 4 consecutive absences.`
      );
    }
  }

  return deactivatedCodes;
}

export function startAutoAbsentScheduler(db: DatabaseSync): NodeJS.Timeout {
  // Run immediately on startup, then check every 60 seconds for 12:00 AM IST rollover
  autoMarkRemainingAbsent(db);
  return setInterval(() => {
    try {
      autoMarkRemainingAbsent(db);
    } catch (err) {
      console.error('[Auto-Absent] Scheduler error:', err);
    }
  }, 60 * 1000);
}
