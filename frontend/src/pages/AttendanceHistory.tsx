import React, { useCallback, useEffect, useState } from 'react';
import { Edit2, History as HistoryIcon, Loader2, User } from 'lucide-react';
import { attendanceService } from '../services/attendanceService';
import { sessionService } from '../services/sessionService';
import { useToast } from '../hooks/useToast';
import { AttendanceAuditLog, AttendanceRecord, AttendanceStatus } from '../types/attendance';
import { Person, PersonStats } from '../types/person';
import { Session } from '../types/session';
import { formatKolkataDate, formatKolkataDateTime, formatKolkataTime } from '../utils/dateFormat';
import { SearchBar } from '../components/common/SearchBar';
import { StatusBadge } from '../components/common/StatusBadge';
import { Button } from '../components/common/Button';
import { Modal } from '../components/common/Modal';
import { Input } from '../components/common/Input';

export function AttendanceHistory() {
  const { showSuccess, showError } = useToast();

  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sessionId, setSessionId] = useState<string>('');
  const [status, setStatus] = useState<string>('All');

  // Edit modal
  const [editingRecord, setEditingRecord] = useState<AttendanceRecord | null>(null);
  const [editStatus, setEditStatus] = useState<AttendanceStatus>('Present');
  const [editReason, setEditReason] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Audit log modal
  const [auditModalRecord, setAuditModalRecord] = useState<AttendanceRecord | null>(null);
  const [auditLogs, setAuditLogs] = useState<AttendanceAuditLog[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);

  // Individual history modal
  const [personHistory, setPersonHistory] = useState<{
    person: Person;
    stats: PersonStats;
    records: AttendanceRecord[];
  } | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await attendanceService.list({
        search: search || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        sessionId: sessionId ? Number(sessionId) : undefined,
        status: status !== 'All' ? status : undefined,
      });
      setRecords(res.records);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to load attendance history');
    } finally {
      setLoading(false);
    }
  }, [search, startDate, endDate, sessionId, status, showError]);

  useEffect(() => {
    sessionService
      .list()
      .then((res) => setSessions(res.sessions))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const openEditModal = (rec: AttendanceRecord) => {
    setEditingRecord(rec);
    setEditStatus(rec.status);
    setEditReason('');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;
    setSavingEdit(true);
    try {
      const res = await attendanceService.update(editingRecord.id, {
        status: editStatus,
        change_reason: editReason.trim(),
      });
      if (res.auto_deactivated && res.auto_deactivated_codes?.length) {
        showSuccess(
          `Updated ${editingRecord.person_code} to ${editStatus}. Deactivated: ${res.auto_deactivated_codes.join(', ')}`
        );
      } else if (res.reconciliation_notes && res.reconciliation_notes.length > 0) {
        showSuccess(res.reconciliation_notes[0].note);
      } else {
        showSuccess(`Updated ${editingRecord.person_code} attendance to ${editStatus}`);
      }
      setEditingRecord(null);
      await loadHistory();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to update record');
    } finally {
      setSavingEdit(false);
    }
  };

  const openAuditModal = async (rec: AttendanceRecord) => {
    setAuditModalRecord(rec);
    setLoadingAudit(true);
    try {
      const res = await attendanceService.getAuditLogs(rec.id);
      setAuditLogs(res.logs);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to load audit logs');
    } finally {
      setLoadingAudit(false);
    }
  };

  const openPersonHistory = async (personId: string) => {
    try {
      const res = await attendanceService.getPersonHistory(personId);
      setPersonHistory(res);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to load individual history');
    }
  };

  const clearFilters = () => {
    setSearch('');
    setStartDate('');
    setEndDate('');
    setSessionId('');
    setStatus('All');
  };

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="bg-white rounded-2xl border border-cream-200 p-3.5 sm:p-4 shadow-sm space-y-3">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3">
          <div className="col-span-2 lg:col-span-1">
            <SearchBar
              value={search}
              onChange={setSearch}
              placeholder="Search ID or Name..."
            />
          </div>

          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full min-w-0 rounded-xl border border-cream-200 bg-white px-2.5 sm:px-3 py-2 text-xs sm:text-sm text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-saffron-500/30"
            aria-label="Start date"
            title="Start Date"
          />

          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full min-w-0 rounded-xl border border-cream-200 bg-white px-2.5 sm:px-3 py-2 text-xs sm:text-sm text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-saffron-500/30"
            aria-label="End date"
            title="End Date"
          />

          <select
            value={sessionId}
            onChange={(e) => setSessionId(e.target.value)}
            className="w-full min-w-0 rounded-xl border border-cream-200 bg-white px-2.5 sm:px-3 py-2 text-xs sm:text-sm text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-saffron-500/30"
            aria-label="Filter by session"
          >
            <option value="">All Sessions</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.session_name}
              </option>
            ))}
          </select>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-full min-w-0 rounded-xl border border-cream-200 bg-white px-2.5 sm:px-3 py-2 text-xs sm:text-sm text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-saffron-500/30"
            aria-label="Filter by status"
          >
            <option value="All">All Statuses</option>
            <option value="Present">Present</option>
            <option value="Absent">Absent</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-3 text-xs text-charcoal-700/80 pt-1">
          <span>
            Showing <strong>{records.length}</strong> records
            <span className="hidden sm:inline">
              {' '}(click a person to view individual percentage &amp; history)
            </span>
          </span>
          <button
            type="button"
            onClick={clearFilters}
            className="text-saffron-700 hover:underline font-medium whitespace-nowrap shrink-0"
          >
            Reset Filters
          </button>
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-cream-200 p-12 flex items-center justify-center text-charcoal-700">
          <Loader2 className="h-5 w-5 animate-spin text-saffron-600 mr-2" />
          <span>Loading attendance history...</span>
        </div>
      ) : records.length === 0 ? (
        <div className="bg-white rounded-2xl border border-cream-200 p-10 text-center text-sm text-charcoal-700/70">
          No historical attendance records found for the selected filters.
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-cream-200 shadow-sm overflow-hidden">
          {/* Mobile Card View */}
          <div className="sm:hidden divide-y divide-cream-200">
            {records.map((rec) => (
              <div key={rec.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => openPersonHistory(rec.person_id)}
                      className="font-mono text-xs font-semibold text-saffron-700 hover:underline"
                    >
                      {rec.person_code}
                    </button>
                    <button
                      type="button"
                      onClick={() => openPersonHistory(rec.person_id)}
                      className="block font-semibold text-charcoal-900 truncate text-left"
                    >
                      {rec.full_name}
                    </button>
                    <p className="text-xs text-charcoal-700/75 mt-0.5">
                      {formatKolkataDate(rec.attendance_date)} •{' '}
                      {formatKolkataTime(rec.updated_at || rec.marked_at)}
                    </p>
                    <p className="text-xs text-charcoal-700/75">{rec.session_name}</p>
                  </div>
                  <StatusBadge status={rec.status} />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <Button size="sm" variant="outline" onClick={() => openEditModal(rec)}>
                    <Edit2 className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                  {(rec.audit_count ?? 0) > 0 && (
                    <Button size="sm" variant="secondary" onClick={() => openAuditModal(rec)}>
                      <HistoryIcon className="h-3.5 w-3.5 text-saffron-600" />
                      <span>{rec.audit_count}</span>
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop / Tablet Table View */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-cream-200 text-xs font-semibold text-charcoal-700 bg-cream-50">
                  <th className="py-3.5 px-4">ID</th>
                  <th className="py-3.5 px-4">Person Name</th>
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4 hidden md:table-cell">Time (IST)</th>
                  <th className="py-3.5 px-4">Session</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-200/70 text-sm">
                {records.map((rec) => (
                  <tr key={rec.id} className="hover:bg-cream-50/60 transition-colors">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-saffron-700">
                      <button
                        type="button"
                        onClick={() => openPersonHistory(rec.person_id)}
                        className="hover:underline"
                      >
                        {rec.person_code}
                      </button>
                    </td>
                    <td className="py-3 px-4 font-medium text-charcoal-900">
                      <button
                        type="button"
                        onClick={() => openPersonHistory(rec.person_id)}
                        className="hover:text-saffron-700 text-left flex items-center gap-1.5"
                      >
                        <User className="h-3.5 w-3.5 text-charcoal-700/50" />
                        {rec.full_name}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-charcoal-700">
                      {formatKolkataDate(rec.attendance_date)}
                    </td>
                    <td className="py-3 px-4 hidden md:table-cell font-mono text-xs text-charcoal-700">
                      {formatKolkataTime(rec.updated_at || rec.marked_at)}
                    </td>
                    <td className="py-3 px-4 text-charcoal-700">{rec.session_name}</td>
                    <td className="py-3 px-4">
                      <StatusBadge status={rec.status} />
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openEditModal(rec)}
                          title="Correct Attendance"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        {(rec.audit_count ?? 0) > 0 && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openAuditModal(rec)}
                            title="View Audit Log"
                          >
                            <HistoryIcon className="h-3.5 w-3.5 text-saffron-600" />
                            <span>{rec.audit_count}</span>
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Attendance Modal */}
      <Modal
        isOpen={!!editingRecord}
        onClose={() => setEditingRecord(null)}
        title={
          editingRecord
            ? `Correct Attendance – ${editingRecord.person_code}`
            : 'Correct Attendance'
        }
      >
        {editingRecord && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="rounded-xl bg-cream-50 border border-cream-200 p-3 text-sm space-y-1">
              <p>
                <strong>Name:</strong> {editingRecord.full_name}
              </p>
              <p>
                <strong>Date:</strong> {formatKolkataDate(editingRecord.attendance_date)} •{' '}
                <strong>Session:</strong> {editingRecord.session_name}
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-charcoal-800 mb-1.5">
                Attendance Status
              </label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as AttendanceStatus)}
                className="w-full rounded-xl border border-cream-200 bg-white px-3.5 py-2 text-sm text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-saffron-500/30"
              >
                <option value="Present">Present</option>
                <option value="Absent">Absent</option>
              </select>
            </div>

            <Input
              label="Reason for Change"
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              placeholder="e.g., Marked absent by mistake"
              helperText="Recorded in the attendance audit log"
            />

            <div className="flex justify-end gap-3 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditingRecord(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={savingEdit}>
                Save Correction
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Audit Log Modal */}
      <Modal
        isOpen={!!auditModalRecord}
        onClose={() => setAuditModalRecord(null)}
        title={
          auditModalRecord
            ? `Audit Log – ${auditModalRecord.person_code} (${formatKolkataDate(
                auditModalRecord.attendance_date
              )})`
            : 'Audit Log'
        }
      >
        {loadingAudit ? (
          <div className="py-8 flex items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-saffron-600" />
          </div>
        ) : auditLogs.length === 0 ? (
          <p className="text-sm text-charcoal-700">No changes logged for this record.</p>
        ) : (
          <div className="space-y-3">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="rounded-xl border border-cream-200 bg-cream-50 p-3 text-sm space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium text-charcoal-900">
                    {log.previous_status || 'None'} →{' '}
                    <span className="text-saffron-700">{log.new_status}</span>
                  </span>
                  <span className="text-xs text-charcoal-700/70">
                    {formatKolkataDateTime(log.changed_at)}
                  </span>
                </div>
                <p className="text-xs text-charcoal-700">
                  Changed by: <strong>{log.changed_by_username}</strong>
                </p>
                {log.change_reason && (
                  <p className="text-xs text-charcoal-700/80 italic">
                    Reason: {log.change_reason}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Individual History Modal */}
      <Modal
        isOpen={!!personHistory}
        onClose={() => setPersonHistory(null)}
        title={
          personHistory
            ? `${personHistory.person.full_name} (${personHistory.person.person_code})`
            : 'Individual History'
        }
        maxWidthClass="max-w-2xl"
      >
        {personHistory && (
          <div className="space-y-4">
            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="p-3 rounded-xl bg-cream-50 border border-cream-200">
                <p className="text-xs text-charcoal-700/70">Total Marked</p>
                <p className="text-lg font-bold text-charcoal-900">
                  {personHistory.stats.total_marked}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                <p className="text-xs text-emerald-700">Present</p>
                <p className="text-lg font-bold text-emerald-700">
                  {personHistory.stats.present_count}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-red-50 border border-red-200">
                <p className="text-xs text-red-700">Absent</p>
                <p className="text-lg font-bold text-red-700">
                  {personHistory.stats.absent_count}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                <p className="text-xs text-amber-800">Attendance %</p>
                <p className="text-lg font-bold text-amber-800">
                  {personHistory.stats.attendance_percentage}%
                </p>
              </div>
            </div>

            <div className="max-h-80 overflow-y-auto border border-cream-200 rounded-xl">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="bg-cream-50 sticky top-0">
                  <tr className="border-b border-cream-200 text-xs font-semibold text-charcoal-700">
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Session</th>
                    <th className="py-2.5 px-3">Time (IST)</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-200/70">
                  {personHistory.records.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 px-3">{formatKolkataDate(r.attendance_date)}</td>
                      <td className="py-2 px-3">{r.session_name}</td>
                      <td className="py-2 px-3 font-mono text-xs">
                        {formatKolkataTime(r.updated_at || r.marked_at)}
                      </td>
                      <td className="py-2 px-3">
                        <StatusBadge status={r.status} />
                      </td>
                    </tr>
                  ))}
                  {personHistory.records.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-charcoal-700/70">
                        No attendance records yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
