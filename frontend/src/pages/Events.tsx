import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Ban,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Edit2,
  Loader2,
  Play,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { eventService } from '../services/eventService';
import { sessionService } from '../services/sessionService';
import { useToast } from '../hooks/useToast';
import { SabhaEvent } from '../types/event';
import { Session } from '../types/session';
import { formatKolkataDate, getTodayKolkataDate } from '../utils/dateFormat';
import { Button } from '../components/common/Button';
import { Input } from '../components/common/Input';
import { Modal } from '../components/common/Modal';

const STATUS_BADGES: Record<string, string> = {
  Scheduled: 'bg-amber-50 text-amber-800 border-amber-200',
  'In Progress': 'bg-saffron-50 text-saffron-700 border-saffron-200',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Cancelled: 'bg-red-50 text-red-700 border-red-200',
};

export function Events() {
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();

  const [events, setEvents] = useState<SabhaEvent[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [loading, setLoading] = useState(true);

  // Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<SabhaEvent | null>(null);
  const [sessionId, setSessionId] = useState<number>(1);
  const [eventName, setEventName] = useState('');
  const [eventDate, setEventDate] = useState(getTodayKolkataDate());
  const [startTime, setStartTime] = useState('19:00');
  const [endTime, setEndTime] = useState('21:00');
  const [countsForAbsence, setCountsForAbsence] = useState(true);
  const [saving, setSaving] = useState(false);

  // Action modals (Complete / Cancel / Reopen)
  const [completingEvent, setCompletingEvent] = useState<SabhaEvent | null>(null);
  const [cancellingEvent, setCancellingEvent] = useState<SabhaEvent | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [reopeningEvent, setReopeningEvent] = useState<SabhaEvent | null>(null);
  const [reopenReason, setReopenReason] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [evtRes, sessRes] = await Promise.all([
        eventService.list({ status: statusFilter }),
        sessionService.list(),
      ]);
      setEvents(evtRes.events);
      setSessions(sessRes.sessions);
      if (sessRes.sessions.length > 0 && !editingEvent) {
        setSessionId((prev) => prev || sessRes.sessions[0].id);
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to load Sabha events');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, showError, editingEvent]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditingEvent(null);
    const defaultSess = sessions[0];
    setSessionId(defaultSess?.id ?? 1);
    setEventName(defaultSess?.session_name || 'Weekly Sabha');
    setEventDate(getTodayKolkataDate());
    setStartTime('19:00');
    setEndTime('21:00');
    setCountsForAbsence(true);
    setModalOpen(true);
  };

  const openEdit = (evt: SabhaEvent) => {
    setEditingEvent(evt);
    setSessionId(evt.session_id);
    setEventName(evt.event_name);
    setEventDate(evt.event_date);
    setStartTime(evt.start_time ? evt.start_time.slice(0, 5) : '');
    setEndTime(evt.end_time ? evt.end_time.slice(0, 5) : '');
    setCountsForAbsence(evt.counts_for_absence);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        session_id: sessionId,
        event_name: eventName.trim(),
        event_date: eventDate,
        start_time: startTime || null,
        end_time: endTime || null,
        counts_for_absence: countsForAbsence,
      };
      if (editingEvent) {
        await eventService.update(editingEvent.id, payload);
        showSuccess(`Updated event "${eventName}"`);
      } else {
        await eventService.create(payload);
        showSuccess(`Scheduled "${eventName}"`);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to save event');
    } finally {
      setSaving(false);
    }
  };

  const handleStart = async (evt: SabhaEvent) => {
    try {
      await eventService.start(evt.id);
      showSuccess(`Started attendance for "${evt.event_name}"`);
      navigate(`/take-attendance?eventId=${evt.id}`);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to start event');
    }
  };

  const handleComplete = async () => {
    if (!completingEvent) return;
    setActionLoading(true);
    try {
      const res = await eventService.complete(completingEvent.id);
      if (res.auto_deactivated_codes.length > 0) {
        showSuccess(
          `Completed "${completingEvent.event_name}". Marked ${res.auto_marked_absent} absent; deactivated: ${res.auto_deactivated_codes.join(', ')}`
        );
      } else {
        showSuccess(
          `Completed "${completingEvent.event_name}". Marked ${res.auto_marked_absent} unmarked members as Absent.`
        );
      }
      setCompletingEvent(null);
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to finalize event');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancellingEvent) return;
    setActionLoading(true);
    try {
      await eventService.cancel(cancellingEvent.id, cancelReason.trim() || undefined);
      showSuccess(`Cancelled "${cancellingEvent.event_name}"`);
      setCancellingEvent(null);
      setCancelReason('');
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to cancel event');
    } finally {
      setActionLoading(false);
    }
  };

  const handleReopen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reopeningEvent) return;
    setActionLoading(true);
    try {
      await eventService.reopen(reopeningEvent.id, reopenReason.trim());
      showSuccess(`Reopened "${reopeningEvent.event_name}"`);
      setReopeningEvent(null);
      setReopenReason('');
      await loadData();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to reopen event');
    } finally {
      setActionLoading(false);
    }
  };

  const unmarkedForComplete = completingEvent
    ? Math.max(
        0,
        (completingEvent.eligible_count ?? 0) -
          (completingEvent.present_count ?? 0) -
          (completingEvent.absent_count ?? 0)
      )
    : 0;

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white rounded-2xl border border-cream-200 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-cream-50 p-1 rounded-xl border border-cream-200 self-start">
          {(['All', 'Scheduled', 'In Progress', 'Completed', 'Cancelled'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                statusFilter === tab
                  ? 'bg-saffron-600 text-white shadow-sm'
                  : 'text-charcoal-700 hover:bg-cream-200/60'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Schedule Sabha Event
        </Button>
      </div>

      {/* Events List */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-cream-200 p-12 flex items-center justify-center text-charcoal-700">
          <Loader2 className="h-5 w-5 animate-spin text-saffron-600 mr-2" />
          <span>Loading Sabha events...</span>
        </div>
      ) : events.length === 0 ? (
        <div className="bg-white rounded-2xl border border-cream-200 p-10 text-center text-sm text-charcoal-700/70">
          No Sabha events found. Schedule your first Sabha event above.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {events.map((evt) => {
            const marked = (evt.present_count ?? 0) + (evt.absent_count ?? 0);
            const unmarked = Math.max(0, (evt.eligible_count ?? 0) - marked);
            return (
              <div
                key={evt.id}
                className="bg-white rounded-2xl border border-cream-200 p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <CalendarDays className="h-4 w-4 text-saffron-600" />
                    <h3 className="text-sm font-bold text-charcoal-900">{evt.event_name}</h3>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                        STATUS_BADGES[evt.status] || 'bg-cream-100 text-charcoal-800 border-cream-200'
                      }`}
                    >
                      {evt.status}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-cream-100 text-charcoal-700">
                      {evt.session_name}
                    </span>
                    {!evt.counts_for_absence && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                        Optional (No Absence Count)
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-charcoal-700/80">
                    {formatKolkataDate(evt.event_date)}
                    {evt.start_time ? ` • ${evt.start_time.slice(0, 5)} IST` : ''}
                    {evt.end_time ? ` – ${evt.end_time.slice(0, 5)} IST` : ''}
                  </p>

                  <div className="flex flex-wrap items-center gap-3 text-xs pt-1">
                    <span className="text-charcoal-700">
                      Eligible: <strong>{evt.eligible_count ?? 0}</strong>
                    </span>
                    <span className="text-emerald-700">
                      Present: <strong>{evt.present_count ?? 0}</strong>
                    </span>
                    <span className="text-red-700">
                      Absent: <strong>{evt.absent_count ?? 0}</strong>
                    </span>
                    <span className="text-amber-800">
                      Unmarked: <strong>{unmarked}</strong>
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(evt.status === 'Scheduled' || evt.status === 'In Progress') && (
                    <>
                      {evt.status === 'Scheduled' ? (
                        <Button size="sm" onClick={() => handleStart(evt)}>
                          <Play className="h-3.5 w-3.5" />
                          Start Attendance
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          onClick={() => navigate(`/take-attendance?eventId=${evt.id}`)}
                        >
                          <ClipboardCheck className="h-3.5 w-3.5" />
                          Mark Attendance
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setCompletingEvent(evt)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                        Complete
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => openEdit(evt)}>
                        <Edit2 className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setCancellingEvent(evt);
                          setCancelReason('');
                        }}
                      >
                        <Ban className="h-3.5 w-3.5 text-red-600" />
                        Cancel
                      </Button>
                    </>
                  )}

                  {evt.status === 'Completed' && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => navigate(`/take-attendance?eventId=${evt.id}`)}
                      >
                        View Attendance
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setReopeningEvent(evt);
                          setReopenReason('');
                        }}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reopen
                      </Button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingEvent ? 'Edit Sabha Event' : 'Schedule Sabha Event'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-charcoal-800">Session Category</label>
            <select
              value={sessionId}
              onChange={(e) => setSessionId(Number(e.target.value))}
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
            value={eventName}
            onChange={(e) => setEventName(e.target.value)}
            placeholder="e.g. Weekly Sabha / Janmashtami Utsav"
            required
          />

          <Input
            label="Event Date (IST) *"
            type="date"
            value={eventDate}
            onChange={(e) => setEventDate(e.target.value)}
            required
          />

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Start Time (IST)"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
            />
            <Input
              label="End Time (IST)"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm text-charcoal-800 cursor-pointer">
            <input
              type="checkbox"
              checked={countsForAbsence}
              onChange={(e) => setCountsForAbsence(e.target.checked)}
              className="rounded border-cream-300 text-saffron-600 focus:ring-saffron-500"
            />
            <span>Counts toward 4-consecutive-absence deactivation rule</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editingEvent ? 'Save Changes' : 'Schedule Event'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Complete Confirmation Modal */}
      <Modal
        isOpen={!!completingEvent}
        onClose={() => setCompletingEvent(null)}
        title="Finalize & Complete Sabha Event"
      >
        {completingEvent && (
          <div className="space-y-4">
            <p className="text-sm text-charcoal-800">
              Finalizing <strong>{completingEvent.event_name}</strong> ({formatKolkataDate(completingEvent.event_date)}) will:
            </p>
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900 space-y-1">
              <p>
                • Mark <strong>{unmarkedForComplete}</strong> unmarked eligible member(s) as{' '}
                <strong>Absent</strong>.
              </p>
              <p>• Lock the event as <strong>Completed</strong>.</p>
              {completingEvent.counts_for_absence && (
                <p>• Evaluate the 4-consecutive-absence deactivation rule.</p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setCompletingEvent(null)}>
                Cancel
              </Button>
              <Button loading={actionLoading} onClick={handleComplete}>
                Confirm &amp; Finalize
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Cancel Modal */}
      <Modal
        isOpen={!!cancellingEvent}
        onClose={() => setCancellingEvent(null)}
        title="Cancel Sabha Event"
      >
        <form onSubmit={handleCancel} className="space-y-4">
          <p className="text-sm text-charcoal-800">
            Cancelled events do not accept attendance and never count toward consecutive absences.
          </p>
          <Input
            label="Cancellation Reason"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Optional reason..."
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCancellingEvent(null)}>
              Back
            </Button>
            <Button type="submit" variant="danger" loading={actionLoading}>
              Cancel Event
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reopen Modal */}
      <Modal
        isOpen={!!reopeningEvent}
        onClose={() => setReopeningEvent(null)}
        title="Reopen Completed Event"
      >
        <form onSubmit={handleReopen} className="space-y-4">
          <p className="text-sm text-charcoal-800">
            Reopening <strong>{reopeningEvent?.event_name}</strong> will be recorded in the event audit log.
          </p>
          <Input
            label="Reason for Reopening *"
            value={reopenReason}
            onChange={(e) => setReopenReason(e.target.value)}
            placeholder="e.g. Late attendance entries to record"
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setReopeningEvent(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={actionLoading}>
              Reopen Event
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
