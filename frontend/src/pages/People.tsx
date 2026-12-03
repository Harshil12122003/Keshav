import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { UserPlus, Loader2, RotateCcw } from 'lucide-react';
import { usePeople } from '../hooks/usePeople';
import { useToast } from '../hooks/useToast';
import { peopleService } from '../services/peopleService';
import { Person, PersonPayload, PersonStats, PersonStatusHistory } from '../types/person';
import { AttendanceRecord } from '../types/attendance';
import { formatKolkataDate, formatKolkataDateTime } from '../utils/dateFormat';
import { Button } from '../components/common/Button';
import { SearchBar } from '../components/common/SearchBar';
import { Modal } from '../components/common/Modal';
import { Input } from '../components/common/Input';
import { StatusBadge } from '../components/common/StatusBadge';
import { PeopleTable } from '../components/people/PeopleTable';
import { PersonForm } from '../components/people/PersonForm';

export function People() {
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    people,
    nextPersonCode,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    loading,
    error,
    refresh,
  } = usePeople('All');
  const { showSuccess, showError } = useToast();

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState<Person | null>(null);
  const [viewingData, setViewingData] = useState<{
    person: Person;
    stats: PersonStats;
    status_history: PersonStatusHistory[];
    attendance_history: AttendanceRecord[];
  } | null>(null);
  const [deletingPerson, setDeletingPerson] = useState<Person | null>(null);
  const [isDeletingPerson, setIsDeletingPerson] = useState(false);

  const [reactivatingPerson, setReactivatingPerson] = useState<Person | null>(null);
  const [reactivateReason, setReactivateReason] = useState('');
  const [isReactivating, setIsReactivating] = useState(false);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setEditingPerson(null);
      setFormModalOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleOpenCreate = () => {
    setEditingPerson(null);
    setFormModalOpen(true);
  };

  const handleOpenEdit = (person: Person) => {
    if (person.deleted_at) {
      showError('Soft-deleted members cannot be edited.');
      return;
    }
    setEditingPerson(person);
    setFormModalOpen(true);
  };

  const handleView = async (person: Person) => {
    try {
      const [detailRes, historyRes] = await Promise.all([
        peopleService.getById(person.id),
        peopleService.getHistory(person.id),
      ]);
      setViewingData({
        person: detailRes.person,
        stats: detailRes.stats,
        status_history: historyRes.status_history,
        attendance_history: historyRes.attendance_history,
      });
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to load member details');
    }
  };

  const handleFormSubmit = async (payload: PersonPayload) => {
    if (editingPerson) {
      await peopleService.update(editingPerson.id, payload);
      showSuccess(`Updated ${payload.full_name} (${editingPerson.person_code})`);
    } else {
      const res = await peopleService.create(payload);
      showSuccess(`Registered ${res.person.full_name} (${res.person.person_code})`);
    }
    setFormModalOpen(false);
    await refresh();
  };

  const handleToggleStatus = async (person: Person) => {
    if (person.deleted_at) return;
    if (person.status === 'Inactive') {
      setReactivatingPerson(person);
      setReactivateReason('');
      return;
    }
    try {
      await peopleService.updateStatus(person.id, 'Inactive', 'Manually deactivated by admin');
      showSuccess(`${person.full_name} marked as Inactive`);
      await refresh();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  const handleReactivateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reactivatingPerson) return;
    setIsReactivating(true);
    try {
      const res = await peopleService.reactivate(
        reactivatingPerson.id,
        reactivateReason.trim() || 'Manual admin reactivation'
      );
      showSuccess(res.message);
      setReactivatingPerson(null);
      await refresh();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to reactivate member');
    } finally {
      setIsReactivating(false);
    }
  };

  const handleDeletePerson = async () => {
    if (!deletingPerson) return;
    setIsDeletingPerson(true);
    try {
      const res = await peopleService.remove(deletingPerson.id);
      showSuccess(res.message);
      setDeletingPerson(null);
      await refresh();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to soft-delete member');
    } finally {
      setIsDeletingPerson(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="bg-white rounded-2xl border border-cream-200 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-1 flex-col sm:flex-row gap-3">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search by ID (BAPS-001), name, or mobile..."
            className="sm:w-80"
          />
          <div className="flex flex-wrap items-center gap-1.5 bg-cream-50 p-1 rounded-xl border border-cream-200 self-start">
            {(['All', 'Active', 'Inactive', 'Deleted'] as const).map((tab) => (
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
        </div>

        <Button onClick={handleOpenCreate}>
          <UserPlus className="h-4 w-4" />
          Register New Member
        </Button>
      </div>

      {/* Count Info */}
      <div className="flex items-center justify-between text-xs text-charcoal-700/80 px-1">
        <span>Showing {people.length} {people.length === 1 ? 'member' : 'members'}</span>
        <span>Next Permanent ID: <strong className="text-saffron-700 font-mono">{nextPersonCode}</strong></span>
      </div>

      {/* Table / Loading / Error */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-cream-200 p-12 flex items-center justify-center text-charcoal-700">
          <Loader2 className="h-5 w-5 animate-spin text-saffron-600 mr-2" />
          <span>Loading members...</span>
        </div>
      ) : error ? (
        <div className="bg-white rounded-2xl border border-red-200 p-6 text-center">
          <p className="text-sm text-red-700 mb-3">{error}</p>
          <Button variant="outline" size="sm" onClick={refresh}>
            Retry
          </Button>
        </div>
      ) : (
        <PeopleTable
          people={people}
          onEdit={handleOpenEdit}
          onView={handleView}
          onToggleStatus={handleToggleStatus}
          onDelete={(p) => !p.deleted_at && setDeletingPerson(p)}
        />
      )}

      {/* Register / Edit Modal */}
      <Modal
        isOpen={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        title={editingPerson ? `Edit Member – ${editingPerson.person_code}` : 'Register New Member'}
      >
        <PersonForm
          initialPerson={editingPerson}
          nextPersonCode={nextPersonCode}
          onSubmit={handleFormSubmit}
          onCancel={() => setFormModalOpen(false)}
        />
      </Modal>

      {/* View Details & History Modal */}
      <Modal
        isOpen={!!viewingData}
        onClose={() => setViewingData(null)}
        title={viewingData ? `${viewingData.person.full_name} (${viewingData.person.person_code})` : 'Member Details'}
        maxWidthClass="max-w-2xl"
      >
        {viewingData && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="p-3 rounded-xl bg-cream-50 border border-cream-200">
                <p className="text-xs text-charcoal-700/70">Permanent Member ID</p>
                <p className="font-mono font-semibold text-saffron-700 mt-0.5">
                  {viewingData.person.person_code}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-cream-50 border border-cream-200">
                <p className="text-xs text-charcoal-700/70">Status</p>
                <div className="mt-1 flex items-center gap-2">
                  <StatusBadge status={viewingData.person.status} />
                  {viewingData.person.status === 'Inactive' && !viewingData.person.deleted_at && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const p = viewingData.person;
                        setViewingData(null);
                        setReactivatingPerson(p);
                        setReactivateReason('');
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reactivate
                    </Button>
                  )}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-cream-50 border border-cream-200">
                <p className="text-xs text-charcoal-700/70">Mobile Number</p>
                <p className="font-medium text-charcoal-900 mt-0.5">
                  {viewingData.person.mobile_number || '—'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-cream-50 border border-cream-200">
                <p className="text-xs text-charcoal-700/70">Registration Date</p>
                <p className="font-medium text-charcoal-900 mt-0.5">
                  {formatKolkataDate(viewingData.person.registration_date)}
                </p>
              </div>
              <div className="col-span-2 p-3 rounded-xl bg-cream-50 border border-cream-200">
                <p className="text-xs text-charcoal-700/70">Address</p>
                <p className="font-medium text-charcoal-900 mt-0.5">
                  {viewingData.person.address || '—'}
                </p>
              </div>
            </div>

            <div className="border-t border-cream-200 pt-4">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-charcoal-700/70 mb-2.5">
                Attendance Summary
              </h4>
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="p-2.5 rounded-xl bg-cream-50 border border-cream-200">
                  <p className="text-xs text-charcoal-700/70">Marked</p>
                  <p className="text-base font-bold text-charcoal-900">
                    {viewingData.stats.total_marked}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <p className="text-xs text-emerald-700">Present</p>
                  <p className="text-base font-bold text-emerald-700">
                    {viewingData.stats.present_count}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200">
                  <p className="text-xs text-red-700">Absent</p>
                  <p className="text-base font-bold text-red-700">
                    {viewingData.stats.absent_count}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                  <p className="text-xs text-amber-800">Rate</p>
                  <p className="text-base font-bold text-amber-800">
                    {viewingData.stats.attendance_percentage}%
                  </p>
                </div>
              </div>
            </div>

            {viewingData.status_history.length > 0 && (
              <div className="border-t border-cream-200 pt-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-charcoal-700/70 mb-2">
                  Status Change History
                </h4>
                <div className="max-h-40 overflow-y-auto space-y-2">
                  {viewingData.status_history.map((h) => (
                    <div
                      key={h.id}
                      className="p-2.5 rounded-xl bg-cream-50 border border-cream-200 text-xs flex items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-semibold text-charcoal-900">
                          {h.previous_status ? `${h.previous_status} → ${h.new_status}` : h.new_status}
                        </span>
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-white border border-cream-200 text-[10px] font-mono">
                          {h.trigger_type}
                        </span>
                        <p className="text-charcoal-700/80 mt-0.5">{h.reason}</p>
                      </div>
                      <span className="text-charcoal-700/70 shrink-0">
                        {formatKolkataDateTime(h.changed_at)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Reactivate Member Modal */}
      <Modal
        isOpen={!!reactivatingPerson}
        onClose={() => setReactivatingPerson(null)}
        title={`Reactivate ${reactivatingPerson?.person_code || 'Member'}`}
      >
        {reactivatingPerson && (
          <form onSubmit={handleReactivateSubmit} className="space-y-4">
            <p className="text-sm text-charcoal-800">
              Reactivating <strong>{reactivatingPerson.full_name} ({reactivatingPerson.person_code})</strong> will preserve their full attendance history and make them eligible for future Sabha events.
            </p>
            <Input
              label="Reactivation Reason"
              value={reactivateReason}
              onChange={(e) => setReactivateReason(e.target.value)}
              placeholder="e.g. Member resumed attending weekly sabha"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setReactivatingPerson(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={isReactivating}>
                Reactivate Member
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Soft Delete Person Confirmation Modal */}
      <Modal
        isOpen={!!deletingPerson}
        onClose={() => setDeletingPerson(null)}
        title="Soft-Delete Member"
      >
        {deletingPerson && (
          <div className="space-y-4">
            <p className="text-sm text-charcoal-800">
              Are you sure you want to soft-delete{' '}
              <strong>
                {deletingPerson.full_name} ({deletingPerson.person_code})
              </strong>
              ? Their permanent ID and all historical attendance records will be preserved, and their ID will never be reused.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" onClick={() => setDeletingPerson(null)}>
                Cancel
              </Button>
              <Button variant="danger" loading={isDeletingPerson} onClick={handleDeletePerson}>
                Confirm Soft Delete
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
