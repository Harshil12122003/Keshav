import { QueryExecutor, query, queryOne } from '../db/database';

export interface DeactivationResult {
  deactivatedCodes: string[];
  reconciliationNotes: Array<{ person_code: string; note: string }>;
}

/**
 * Evaluates the 4-consecutive-eligible-completed-Sabha-absence rule
 * for the specified active members (or all active non-deleted members).
 *
 * Rules enforced:
 * - Only events with status = 'Completed' and counts_for_absence = TRUE count.
 * - Cancelled, Scheduled, In Progress, and non-eligible events are excluded.
 * - Events with event_date < person.registration_date are excluded.
 * - Multiple eligible events on the same date count independently.
 * - Inactive or soft-deleted members are never re-deactivated.
 */
export async function autoDeactivateAbsentMembers(
  executor: QueryExecutor,
  personIds?: string[],
  adminId: number | null = null
): Promise<string[]> {
  const activePeople =
    personIds && personIds.length > 0
      ? await query<{ id: string; person_code: string; full_name: string; registration_date: string }>(
          `SELECT id, person_code, full_name, registration_date::text AS registration_date
           FROM people
           WHERE status = 'Active' AND deleted_at IS NULL AND id = ANY($1::uuid[])`,
          [personIds],
          executor
        )
      : await query<{ id: string; person_code: string; full_name: string; registration_date: string }>(
          `SELECT id, person_code, full_name, registration_date::text AS registration_date
           FROM people
           WHERE status = 'Active' AND deleted_at IS NULL`,
          [],
          executor
        );

  if (activePeople.length === 0) return [];

  const deactivatedCodes: string[] = [];

  for (const person of activePeople) {
    const lastFour = await query<{ status: 'Present' | 'Absent' }>(
      `SELECT a.status
       FROM sabha_events se
       JOIN attendance a ON a.event_id = se.id AND a.person_id = $1
       WHERE se.status = 'Completed'
         AND se.counts_for_absence = TRUE
         AND se.event_date >= $2::date
       ORDER BY se.event_date DESC, se.start_time DESC NULLS LAST, se.created_at DESC
       LIMIT 4`,
      [person.id, person.registration_date],
      executor
    );

    if (lastFour.length === 4 && lastFour.every((r) => r.status === 'Absent')) {
      const upd = await executor.query(
        `UPDATE people
         SET status = 'Inactive', updated_at = NOW()
         WHERE id = $1 AND status = 'Active' AND deleted_at IS NULL`,
        [person.id]
      );

      if ((upd.rowCount ?? 0) > 0) {
        await executor.query(
          `INSERT INTO person_status_history
             (person_id, previous_status, new_status, reason, trigger_type, changed_by, changed_at)
           VALUES ($1, 'Active', 'Inactive', 'Four consecutive eligible Sabha absences', 'AUTOMATIC', $2, NOW())`,
          [person.id, adminId]
        );
        deactivatedCodes.push(person.person_code);
        console.log(
          `[Auto-Inactive] ${person.person_code} (${person.full_name}) moved to Inactive after 4 consecutive eligible Sabha absences.`
        );
      }
    }
  }

  return deactivatedCodes;
}

/**
 * Reconciles a member's status after an authorized historical attendance correction.
 * - If Active and now has 4 consecutive eligible absences -> deactivates (AUTOMATIC).
 * - If Inactive and no longer satisfies 4-absence condition -> checks `auto_reactivate_on_correction` policy.
 *   By default, does NOT silently reactivate; returns a reconciliation note for the admin.
 */
export async function reconcileMemberStatusAfterCorrection(
  executor: QueryExecutor,
  personId: string,
  adminId: number
): Promise<DeactivationResult> {
  const person = await queryOne<{
    id: string;
    person_code: string;
    full_name: string;
    status: 'Active' | 'Inactive';
    deleted_at: string | null;
    registration_date: string;
  }>(
    `SELECT id, person_code, full_name, status, deleted_at::text AS deleted_at, registration_date::text AS registration_date
     FROM people WHERE id = $1`,
    [personId],
    executor
  );

  if (!person || person.deleted_at) {
    return { deactivatedCodes: [], reconciliationNotes: [] };
  }

  if (person.status === 'Active') {
    const deactivatedCodes = await autoDeactivateAbsentMembers(executor, [personId], adminId);
    return { deactivatedCodes, reconciliationNotes: [] };
  }

  // Member is currently Inactive: check if last 4 eligible completed events are still all Absent
  const lastFour = await query<{ status: 'Present' | 'Absent' }>(
    `SELECT a.status
     FROM sabha_events se
     JOIN attendance a ON a.event_id = se.id AND a.person_id = $1
     WHERE se.status = 'Completed'
       AND se.counts_for_absence = TRUE
       AND se.event_date >= $2::date
     ORDER BY se.event_date DESC, se.start_time DESC NULLS LAST, se.created_at DESC
     LIMIT 4`,
    [person.id, person.registration_date],
    executor
  );

  const stillFourAbsences = lastFour.length === 4 && lastFour.every((r) => r.status === 'Absent');
  if (stillFourAbsences) {
    return { deactivatedCodes: [], reconciliationNotes: [] };
  }

  const policyRow = await queryOne<{ value: string }>(
    "SELECT value FROM app_settings WHERE key = 'auto_reactivate_on_correction'",
    [],
    executor
  );
  const autoReactivate = policyRow?.value === 'true';

  if (autoReactivate) {
    await executor.query(
      `UPDATE people SET status = 'Active', updated_at = NOW() WHERE id = $1 AND status = 'Inactive'`,
      [person.id]
    );
    await executor.query(
      `INSERT INTO person_status_history
         (person_id, previous_status, new_status, reason, trigger_type, changed_by, changed_at)
       VALUES ($1, 'Inactive', 'Active', 'Attendance correction resolved four-absence condition', 'AUTOMATIC', $2, NOW())`,
      [person.id, adminId]
    );
    return {
      deactivatedCodes: [],
      reconciliationNotes: [
        {
          person_code: person.person_code,
          note: `${person.person_code} automatically reactivated per policy after attendance correction.`,
        },
      ],
    };
  }

  return {
    deactivatedCodes: [],
    reconciliationNotes: [
      {
        person_code: person.person_code,
        note: `${person.person_code} no longer has 4 consecutive absences and is eligible for manual reactivation.`,
      },
    ],
  };
}
