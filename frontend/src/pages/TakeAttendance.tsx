import React, { useMemo, useState } from 'react';
import { CalendarDays, CheckCheck, Loader2, Plus } from 'lucide-react';
import { useAttendance } from '../hooks/useAttendance';
import { useToast } from '../hooks/useToast';
import { attendanceService } from '../services/attendanceService';
import { sessionService } from '../services/sessionService';
import { AttendanceStatus, TodayAttendanceStatus } from '../types/attendance';
import { formatKolkataDate } from '../utils/dateFormat';
import { AttendanceSummary } from '../components/attendance/AttendanceSummary';
import { AttendanceTable } from '../components/attendance/AttendanceTable';
import { SearchBar } from '../components/common/SearchBar';
import { Button } from '../components/common/Button';
import { Modal } from '../components/common/Modal';
import { Input } from '../components/common/Input';

type FilterTab = 'All' | TodayAttendanceStatus;

export function TakeAttendance() {
  const {
    date,
    setDate,
    sessions,
    sessionId,
    setSessionId,
    data,
    loading,
    error,
    refresh,
    refreshSessions,
  } = useAttendance();
  const { showSuccess, showError } = useToast();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterTab>('All');
  const [savingPersonId, setSavingPersonId] = useState<number | null>(null);

  // Bulk confirmation state
  const [bulkConfirmStatus, setBulkConfirmStatus] = useState<AttendanceStatus | null>(null);
  const [bulkSubmitting, setBulkSubmitting] = useState(false);

  // New session modal state
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [newSessionName, setNewSessionName] = useState('');
  const [newSessionDesc, setNewSessionDesc] = useState('');
  const [creatingSession, setCreatingSession] = useState(false);

  const filteredRows = useMemo(() => {
    const all = data?.records ?? [];
    const q = search.trim().toLowerCase();
    return all
      .filter((row) => {
        if (filter !== 'All' && row.attendance_status !== filter) return false;
        if (q) {
          return (
            row.person_code.toLowerCase().includes(q) ||
            row.full_name.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        const aMarked = a.attendance_status !== 'Not Marked' ? 1 : 0;
        const bMarked = b.attendance_status !== 'Not Marked' ? 1 : 0;
        if (aMarked !== bMarked) return aMarked - bMarked;
        return a.person_code.localeCompare(b.person_code);
      });
  }, [data?.records, filter, search]);

  const unMarkedIds = useMemo(
    () =>
      (data?.records ?? [])
        .filter((r) => r.attendance_status === 'Not Marked')
        .map((r) => r.person_id),
    [data?.records]
  );

  const handleMarkSingle = async (personId: number, status: AttendanceStatus) => {
    if (!sessionId) {
      showError('Please select an attendance session first.');
      return;
    }
    setSavingPersonId(personId);
    try {
      const res = await attendanceService.mark({
        person_id: personId,
        session_id: sessionId,
        attendance_date: date,
        status,
      });
      if (res.auto_deactivated) {
        showSuccess(
          `${res.record.person_code} (${res.record.full_name}) marked Absent & moved to Inactive (4 consecutive absences)`
        );
      } else {
        showSuccess(
          `${res.record.person_code} (${res.record.full_name}) marked ${status}`
        );
      }
      await refresh();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to save attendance');
    } finally {
      setSavingPersonId(null);
    }
  };

  const handleBulkConfirm = async () => {
    if (!bulkConfirmStatus || !sessionId || unMarkedIds.length === 0) return;
    setBulkSubmitting(true);
    try {
      const res = await attendanceService.bulkMark({
        person_ids: unMarkedIds,
        session_id: sessionId,
        attendance_date: date,
        status: bulkConfirmStatus,
        change_reason: `Bulk marked remaining as ${bulkConfirmStatus}`,
      });
      showSuccess(res.message);
      setBulkConfirmStatus(null);
      await refresh();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Bulk marking failed');
    } finally {
      setBulkSubmitting(false);
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSessionName.trim()) return;
    setCreatingSession(true);
    try {
      const res = await sessionService.create({
        session_name: newSessionName.trim(),
        description: newSessionDesc.trim(),
      });
      showSuccess(`Session "${res.session.session_name}" created`);
      setNewSessionName('');
      setNewSessionDesc('');
      setSessionModalOpen(false);
      await refreshSessions();
      setSessionId(res.session.id);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to create session');
    } finally {
      setCreatingSession(false);
    }
  };

  const summary = data?.summary ?? {
    total_registered: 0,
    total_active: 0,
    present_count: 0,
    absent_count: 0,
    remaining_count: 0,
    attendance_percentage: 0,
  };

  return (
    <div className="space-y-5">
      {/* Top Session & Date Controls */}
      <div className="bg-white rounded-2xl border border-cream-200 p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-saffron-50 border border-saffron-200 text-saffron-600 flex items-center justify-center shrink-0">
            <CalendarDays className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-charcoal-900">
              {formatKolkataDate(date)} • {data?.session?.session_name || 'Select Session'}
            </h3>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-xl border border-cream-200 bg-cream-50 px-3 py-2 text-sm text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-saffron-500/30"
            aria-label="Attendance date"
          />

          <select
            value={sessionId ?? ''}
            onChange={(e) => setSessionId(Number(e.target.value))}
            className="rounded-xl border border-cream-200 bg-cream-50 px-3 py-2 text-sm text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-saffron-500/30"
            aria-label="Attendance session"
          >
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.session_name}
              </option>
            ))}
          </select>

          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={() => setSessionModalOpen(true)}
          >
            <Plus className="h-4 w-4" />
            New Session
          </Button>
        </div>
      </div>

      {/* Live Summary */}
      <AttendanceSummary summary={summary} />

      {/* Search, Filter & Bulk Actions */}
      <div className="bg-white rounded-2xl border border-cream-200 p-4 shadow-sm flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-1 flex-col sm:flex-row gap-3">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search by Person ID or name..."
            className="sm:w-72"
          />
          <div className="flex flex-wrap items-center gap-1.5 bg-cream-50 p-1 rounded-xl border border-cream-200 self-start">
            {(['All', 'Present', 'Absent', 'Not Marked'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setFilter(tab)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  filter === tab
                    ? 'bg-saffron-600 text-white shadow-sm'
                    : 'text-charcoal-700 hover:bg-cream-200/60'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {unMarkedIds.length > 0 && (
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="success"
              onClick={() => setBulkConfirmStatus('Present')}
            >
              <CheckCheck className="h-4 w-4" />
              Mark Remaining Present ({unMarkedIds.length})
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setBulkConfirmStatus('Absent')}
            >
              Mark Remaining Absent ({unMarkedIds.length})
            </Button>
          </div>
        )}
      </div>

      {/* Attendance Table */}
      {loading && !data ? (
        <div className="bg-white rounded-2xl border border-cream-200 p-12 flex items-center justify-center text-charcoal-700">
          <Loader2 className="h-5 w-5 animate-spin text-saffron-600 mr-2" />
          <span>Loading attendance sheet...</span>
        </div>
      ) : error && !data ? (
        <div className="bg-white rounded-2xl border border-red-200 p-6 text-center">
          <p className="text-sm text-red-700 mb-3">{error}</p>
          <Button variant="outline" size="sm" onClick={refresh}>
            Retry
          </Button>
        </div>
      ) : (
        <AttendanceTable
          rows={filteredRows}
          savingPersonId={savingPersonId}
          onMark={handleMarkSingle}
        />
      )}

      {/* Bulk Confirmation Modal */}
      <Modal
        isOpen={!!bulkConfirmStatus}
        onClose={() => setBulkConfirmStatus(null)}
        title="Confirm Bulk Attendance"
      >
        <div className="space-y-4">
          <p className="text-sm text-charcoal-800">
            Are you sure you want to mark all{' '}
            <strong className="text-saffron-700">{unMarkedIds.length}</strong> remaining unmarked
            people as <strong>{bulkConfirmStatus}</strong> for{' '}
            <strong>{data?.session?.session_name}</strong> on{' '}
            <strong>{formatKolkataDate(date)}</strong>?
          </p>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setBulkConfirmStatus(null)}>
              Cancel
            </Button>
            <Button
              variant={bulkConfirmStatus === 'Present' ? 'success' : 'danger'}
              loading={bulkSubmitting}
              onClick={handleBulkConfirm}
            >
              Confirm Bulk {bulkConfirmStatus}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Create Session Modal */}
      <Modal
        isOpen={sessionModalOpen}
        onClose={() => setSessionModalOpen(false)}
        title="Create Attendance Session"
      >
        <form onSubmit={handleCreateSession} className="space-y-4">
          <Input
            label="Session Name"
            required
            value={newSessionName}
            onChange={(e) => setNewSessionName(e.target.value)}
            placeholder="e.g., Tuesday Weekly Sabha"
          />
          <Input
            label="Description"
            value={newSessionDesc}
            onChange={(e) => setNewSessionDesc(e.target.value)}
            placeholder="Optional description"
          />
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => setSessionModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={creatingSession}>
              Create Session
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
