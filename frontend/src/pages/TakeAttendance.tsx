import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarDays, CheckCheck, CheckCircle2, Loader2, Plus } from 'lucide-react';
import { useAttendance } from '../hooks/useAttendance';
import { useToast } from '../hooks/useToast';
import { attendanceService } from '../services/attendanceService';
import { eventService } from '../services/eventService';
import { AttendanceStatus, TodayAttendanceStatus } from '../types/attendance';
import { formatKolkataDate, getTodayKolkataDate } from '../utils/dateFormat';
import { AttendanceSummary } from '../components/attendance/AttendanceSummary';
import { AttendanceTable } from '../components/attendance/AttendanceTable';
import { SearchBar } from '../components/common/SearchBar';
import { Button } from '../components/common/Button';
import { Modal } from '../components/common/Modal';
import { Input } from '../components/common/Input';

type FilterTab = 'All' | TodayAttendanceStatus;

export function TakeAttendance() {
  const [searchParams] = useSearchParams();
  const initialEventId = searchParams.get('eventId') || undefined;

  const {
    sessions,
    events,
    eventId,
    setEventId,
    data,
    loading,
    error,
    refresh,
    refreshEvents,
  } = useAttendance(initialEventId);
  const { showSuccess, showError } = useToast();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterTab>('All');
  const [savingPersonId, setSavingPersonId] = useState<string | null>(null);

  // Bulk confirmation state
  const [bulkConfirmStatus, setBulkConfirmStatus] = useState<AttendanceStatus | null>(null);
  const [bulkSubmitting, setBulkSubmitting] = useState(false);

  // Event finalization confirmation state
  const [completeModalOpen, setCompleteModalOpen] = useState(false);
  const [completingEvent, setCompletingEvent] = useState(false);

  // New event modal state
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [newSessionId, setNewSessionId] = useState<number>(1);
  const [newEventName, setNewEventName] = useState('Weekly Sabha');
  const [newEventDate, setNewEventDate] = useState(getTodayKolkataDate());
  const [newStartTime, setNewStartTime] = useState('19:00');
  const [newEndTime, setNewEndTime] = useState('21:00');
  const [creatingEvent, setCreatingEvent] = useState(false);

  useEffect(() => {
    if (sessions.length > 0) {
      setNewSessionId((prev) => prev || sessions[0].id);
    }
  }, [sessions]);

  const currentEvent = data?.event ?? events.find((e) => e.id === eventId) ?? null;
  const isEventLocked =
    currentEvent?.status === 'Completed' || currentEvent?.status === 'Cancelled';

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

  const handleMarkSingle = async (personId: string, status: AttendanceStatus) => {
    if (!eventId) {
      showError('Please select or schedule a Sabha event first.');
      return;
    }
    setSavingPersonId(personId);
    try {
      const res = await attendanceService.mark({
        person_id: personId,
        event_id: eventId,
        status,
      });
      showSuccess(`${res.record.person_code} (${res.record.full_name}) marked ${status}`);
      await refresh();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to save attendance');
    } finally {
      setSavingPersonId(null);
    }
  };

  const handleBulkConfirm = async () => {
    if (!bulkConfirmStatus || !eventId || unMarkedIds.length === 0) return;
    setBulkSubmitting(true);
    try {
      const res = await attendanceService.bulkMark({
        person_ids: unMarkedIds,
        event_id: eventId,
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

  const handleFinalizeEvent = async () => {
    if (!eventId) return;
    setCompletingEvent(true);
    try {
      const res = await eventService.complete(eventId);
      if (res.auto_deactivated_codes.length > 0) {
        showSuccess(
          `Event finalized. Marked ${res.auto_marked_absent} absent; deactivated (4 absences): ${res.auto_deactivated_codes.join(', ')}`
        );
      } else {
        showSuccess(
          `Event finalized. Marked ${res.auto_marked_absent} unmarked member(s) as Absent.`
        );
      }
      setCompleteModalOpen(false);
      await Promise.all([refreshEvents(), refresh()]);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to finalize event');
    } finally {
      setCompletingEvent(false);
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEventName.trim()) return;
    setCreatingEvent(true);
    try {
      const res = await eventService.create({
        session_id: newSessionId,
        event_name: newEventName.trim(),
        event_date: newEventDate,
        start_time: newStartTime || null,
        end_time: newEndTime || null,
        counts_for_absence: true,
      });
      showSuccess(`Scheduled "${res.event.event_name}"`);
      setEventModalOpen(false);
      await refreshEvents();
      setEventId(res.event.id);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to schedule event');
    } finally {
      setCreatingEvent(false);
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
      {/* Top Event Controls */}
      <div className="bg-white rounded-2xl border border-cream-200 p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4 overflow-hidden">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 rounded-xl bg-saffron-50 border border-saffron-200 text-saffron-600 flex items-center justify-center shrink-0">
            <CalendarDays className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-charcoal-900 truncate">
              {currentEvent ? currentEvent.event_name : 'Select a Sabha Event'}
            </h3>
            <p className="text-xs text-charcoal-700/75 truncate">
              {currentEvent
                ? `${formatKolkataDate(currentEvent.event_date)}${
                    currentEvent.start_time ? ` • ${currentEvent.start_time.slice(0, 5)} IST` : ''
                  } • ${currentEvent.status}`
                : 'No event selected'}
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 w-full lg:w-auto">
          <select
            value={eventId ?? ''}
            onChange={(e) => setEventId(e.target.value)}
            className="w-full sm:w-auto sm:max-w-xs min-w-0 rounded-xl border border-cream-200 bg-cream-50 px-3 py-2 text-sm text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-saffron-500/30"
            aria-label="Select Sabha event"
          >
            {events.length === 0 ? (
              <option value="">No Sabha events</option>
            ) : (
              events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.event_name} ({ev.event_date}) • {ev.status}
                </option>
              ))
            )}
          </select>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="md"
              className="flex-1 sm:flex-initial"
              onClick={() => setEventModalOpen(true)}
            >
              <Plus className="h-4 w-4" />
              New Event
            </Button>

            {currentEvent && !isEventLocked && (
              <Button
                type="button"
                size="md"
                className="flex-1 sm:flex-initial"
                onClick={() => setCompleteModalOpen(true)}
              >
                <CheckCircle2 className="h-4 w-4" />
                Finalize Event
              </Button>
            )}
          </div>
        </div>
      </div>

      {currentEvent?.status === 'Completed' && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs sm:text-sm text-emerald-900">
          <strong>Completed</strong> — edit in <strong>Attendance History</strong> or reopen in{' '}
          <strong>Sabha Events</strong>.
        </div>
      )}

      {currentEvent?.status === 'Cancelled' && (
        <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs sm:text-sm text-red-900">
          <strong>Cancelled</strong> — attendance marking disabled.
        </div>
      )}

      {/* Summary Bar */}
      <AttendanceSummary summary={summary} />

      {/* Search, Filter Tabs, and Bulk Actions */}
      <div className="bg-white rounded-2xl border border-cream-200 p-4 shadow-sm flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-1 flex-col sm:flex-row gap-3">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search by Member ID or Name..."
            className="sm:w-72"
          />

          <div className="flex flex-wrap items-center gap-1 bg-cream-50 p-1 rounded-xl border border-cream-200 self-start">
            {(['All', 'Not Marked', 'Present', 'Absent'] as const).map((tab) => (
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

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={unMarkedIds.length === 0 || isEventLocked}
            onClick={() => setBulkConfirmStatus('Present')}
          >
            <CheckCheck className="h-4 w-4 text-emerald-600" />
            Mark All Remaining Present ({unMarkedIds.length})
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={unMarkedIds.length === 0 || isEventLocked}
            onClick={() => setBulkConfirmStatus('Absent')}
          >
            Mark All Remaining Absent ({unMarkedIds.length})
          </Button>
        </div>
      </div>

      {/* Attendance Table */}
      {loading && !data ? (
        <div className="bg-white rounded-2xl border border-cream-200 p-12 flex items-center justify-center text-charcoal-700">
          <Loader2 className="h-5 w-5 animate-spin text-saffron-600 mr-2" />
          <span>Loading eligible members...</span>
        </div>
      ) : error ? (
        <div className="bg-white rounded-2xl border border-red-200 p-6 text-center">
          <p className="text-sm text-red-700 mb-3">{error}</p>
          <Button variant="outline" size="sm" onClick={refresh}>
            Retry
          </Button>
        </div>
      ) : !currentEvent ? (
        <div className="bg-white rounded-2xl border border-cream-200 p-10 text-center text-sm text-charcoal-700/75">
          Schedule a Sabha event using <strong>New Event</strong> to begin marking attendance.
        </div>
      ) : (
        <AttendanceTable
          rows={filteredRows}
          savingPersonId={savingPersonId}
          disabled={isEventLocked}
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
            Mark all <strong>{unMarkedIds.length}</strong> remaining unmarked members as{' '}
            <strong className={bulkConfirmStatus === 'Present' ? 'text-emerald-700' : 'text-red-700'}>
              {bulkConfirmStatus}
            </strong>{' '}
            for <strong>{currentEvent?.event_name}</strong> ({formatKolkataDate(currentEvent?.event_date || '')})?
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setBulkConfirmStatus(null)}>
              Cancel
            </Button>
            <Button loading={bulkSubmitting} onClick={handleBulkConfirm}>
              Confirm Bulk Mark
            </Button>
          </div>
        </div>
      </Modal>

      {/* Finalize Event Confirmation Modal */}
      <Modal
        isOpen={completeModalOpen}
        onClose={() => setCompleteModalOpen(false)}
        title="Finalize & Complete Sabha Event"
      >
        <div className="space-y-4">
          <p className="text-sm text-charcoal-800">
            Are you sure you want to finalize <strong>{currentEvent?.event_name}</strong> (
            {formatKolkataDate(currentEvent?.event_date || '')})?
          </p>
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900 space-y-1">
            <p>
              • <strong>{summary.remaining_count}</strong> unmarked eligible member(s) will be
              recorded as <strong>Absent</strong>.
            </p>
            <p>• Existing Present/Absent records will be preserved.</p>
            <p>• The event will be locked as <strong>Completed</strong> and the 4-absence rule will be evaluated.</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCompleteModalOpen(false)}>
              Cancel
            </Button>
            <Button loading={completingEvent} onClick={handleFinalizeEvent}>
              Confirm &amp; Finalize
            </Button>
          </div>
        </div>
      </Modal>

      {/* New Event Modal */}
      <Modal
        isOpen={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        title="Schedule New Sabha Event"
      >
        <form onSubmit={handleCreateEvent} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-charcoal-800">Category</label>
            <select
              value={newSessionId}
              onChange={(e) => setNewSessionId(Number(e.target.value))}
              className="w-full rounded-xl border border-cream-200 bg-white px-3.5 py-2.5 text-sm text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-saffron-500/30"
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.session_name}
                </option>
              ))}
            </select>
          </div>
          <Input
            label="Event Name *"
            value={newEventName}
            onChange={(e) => setNewEventName(e.target.value)}
            required
          />
          <Input
            label="Event Date (IST) *"
            type="date"
            value={newEventDate}
            onChange={(e) => setNewEventDate(e.target.value)}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Start Time (IST)"
              type="time"
              value={newStartTime}
              onChange={(e) => setNewStartTime(e.target.value)}
            />
            <Input
              label="End Time (IST)"
              type="time"
              value={newEndTime}
              onChange={(e) => setNewEndTime(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEventModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={creatingEvent}>
              Schedule Event
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
