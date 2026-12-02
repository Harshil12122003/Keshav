import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { UserPlus, Loader2 } from 'lucide-react';
import { usePeople } from '../hooks/usePeople';
import { useToast } from '../hooks/useToast';
import { peopleService } from '../services/peopleService';
import { Person, PersonPayload, PersonStats } from '../types/person';
import { formatKolkataDate } from '../utils/dateFormat';
import { Button } from '../components/common/Button';
import { SearchBar } from '../components/common/SearchBar';
import { Modal } from '../components/common/Modal';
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
  const [viewingData, setViewingData] = useState<{ person: Person; stats: PersonStats } | null>(
    null
  );
  const [deletingPerson, setDeletingPerson] = useState<Person | null>(null);
  const [isDeletingPerson, setIsDeletingPerson] = useState(false);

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
    setEditingPerson(person);
    setFormModalOpen(true);
  };

  const handleView = async (person: Person) => {
    try {
      const data = await peopleService.getById(person.id);
      setViewingData(data);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to load person details');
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
    const newStatus = person.status === 'Active' ? 'Inactive' : 'Active';
    try {
      await peopleService.updateStatus(person.id, newStatus);
      showSuccess(`${person.full_name} marked as ${newStatus}`);
      await refresh();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to update status');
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
      showError(err instanceof Error ? err.message : 'Failed to delete person');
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
          <div className="flex items-center gap-1.5 bg-cream-50 p-1 rounded-xl border border-cream-200 self-start">
            {(['All', 'Active', 'Inactive'] as const).map((tab) => (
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
          Register New Person
        </Button>
      </div>

      {/* Count Info */}
      <div className="flex items-center justify-between text-xs text-charcoal-700/80 px-1">
        <span>Showing {people.length} registered {people.length === 1 ? 'person' : 'people'}</span>
        <span>Next Available ID: <strong className="text-saffron-700 font-mono">{nextPersonCode}</strong></span>
      </div>

      {/* Table / Loading / Error */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-cream-200 p-12 flex items-center justify-center text-charcoal-700">
          <Loader2 className="h-5 w-5 animate-spin text-saffron-600 mr-2" />
          <span>Loading people...</span>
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
          onDelete={(p) => setDeletingPerson(p)}
        />
      )}

      {/* Register / Edit Modal */}
      <Modal
        isOpen={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        title={editingPerson ? `Edit Person – ${editingPerson.person_code}` : 'Register New Person'}
      >
        <PersonForm
          initialPerson={editingPerson}
          nextPersonCode={nextPersonCode}
          onSubmit={handleFormSubmit}
          onCancel={() => setFormModalOpen(false)}
        />
      </Modal>

      {/* View Details Modal */}
      <Modal
        isOpen={!!viewingData}
        onClose={() => setViewingData(null)}
        title={viewingData ? `${viewingData.person.full_name} (${viewingData.person.person_code})` : 'Person Details'}
      >
        {viewingData && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="p-3 rounded-xl bg-cream-50 border border-cream-200">
                <p className="text-xs text-charcoal-700/70">Person ID</p>
                <p className="font-mono font-semibold text-saffron-700 mt-0.5">
                  {viewingData.person.person_code}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-cream-50 border border-cream-200">
                <p className="text-xs text-charcoal-700/70">Status</p>
                <div className="mt-1">
                  <StatusBadge status={viewingData.person.status} />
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
          </div>
        )}
      </Modal>

      {/* Delete Person Confirmation Modal */}
      <Modal
        isOpen={!!deletingPerson}
        onClose={() => setDeletingPerson(null)}
        title="Remove Person & Renumber IDs"
      >
        {deletingPerson && (
          <div className="space-y-4">
            <p className="text-sm text-charcoal-800">
              Are you sure you want to permanently remove{' '}
              <strong>
                {deletingPerson.full_name} ({deletingPerson.person_code})
              </strong>
              ? Remaining members will automatically shift their IDs sequentially.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" onClick={() => setDeletingPerson(null)}>
                Cancel
              </Button>
              <Button variant="danger" loading={isDeletingPerson} onClick={handleDeletePerson}>
                Remove Person
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
