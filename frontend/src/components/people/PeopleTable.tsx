import { Edit2, Eye, Trash2, UserCheck, UserX } from 'lucide-react';
import { Person } from '../../types/person';
import { formatKolkataDate } from '../../utils/dateFormat';
import { StatusBadge } from '../common/StatusBadge';
import { Button } from '../common/Button';

interface PeopleTableProps {
  people: Person[];
  onEdit: (person: Person) => void;
  onView: (person: Person) => void;
  onToggleStatus: (person: Person) => void;
  onDelete: (person: Person) => void;
}

export function PeopleTable({
  people,
  onEdit,
  onView,
  onToggleStatus,
  onDelete,
}: PeopleTableProps) {
  if (people.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-cream-200 p-10 text-center text-sm text-charcoal-700/70">
        No people found matching your search or filter.
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-cream-200 shadow-sm overflow-hidden">
      {/* Mobile Card View */}
      <div className="sm:hidden divide-y divide-cream-200">
        {people.map((person) => (
          <div key={person.id} className="p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="font-mono text-xs font-semibold text-saffron-700">
                  {person.person_code}
                </span>
                <p className="font-semibold text-charcoal-900 truncate">{person.full_name}</p>
                <p className="text-xs text-charcoal-700/75 mt-0.5">
                  {person.mobile_number || 'No mobile'} • {formatKolkataDate(person.registration_date)}
                </p>
              </div>
              <StatusBadge status={person.status} />
            </div>
            <div className="flex items-center justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => onView(person)}>
                <Eye className="h-3.5 w-3.5" />
                View
              </Button>
              <Button size="sm" variant="outline" onClick={() => onEdit(person)}>
                <Edit2 className="h-3.5 w-3.5" />
                Edit
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onToggleStatus(person)}
                aria-label={person.status === 'Active' ? 'Deactivate' : 'Activate'}
              >
                {person.status === 'Active' ? (
                  <UserX className="h-3.5 w-3.5 text-amber-700" />
                ) : (
                  <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                )}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onDelete(person)}
                aria-label="Delete Person"
              >
                <Trash2 className="h-3.5 w-3.5 text-red-600" />
              </Button>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop / Tablet Table View */}
      <div className="hidden sm:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-cream-200 text-xs font-semibold text-charcoal-700 bg-cream-50">
              <th className="py-3.5 px-4">Person ID</th>
              <th className="py-3.5 px-4">Full Name</th>
              <th className="py-3.5 px-4">Mobile Number</th>
              <th className="py-3.5 px-4 hidden md:table-cell">Registration Date</th>
              <th className="py-3.5 px-4">Status</th>
              <th className="py-3.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-cream-200/70 text-sm">
            {people.map((person) => (
              <tr key={person.id} className="hover:bg-cream-50/60 transition-colors">
                <td className="py-3 px-4 font-mono text-xs font-semibold text-saffron-700">
                  {person.person_code}
                </td>
                <td className="py-3 px-4 font-medium text-charcoal-900">{person.full_name}</td>
                <td className="py-3 px-4 text-charcoal-700">
                  {person.mobile_number || <span className="text-charcoal-700/40">—</span>}
                </td>
                <td className="py-3 px-4 hidden md:table-cell text-charcoal-700">
                  {formatKolkataDate(person.registration_date)}
                </td>
                <td className="py-3 px-4">
                  <StatusBadge status={person.status} />
                </td>
                <td className="py-3 px-4">
                  <div className="flex items-center justify-end gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onView(person)}
                      title="View Details"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span className="hidden lg:inline">View</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onEdit(person)}
                      title="Edit Person"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                      <span className="hidden lg:inline">Edit</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => onToggleStatus(person)}
                      title={person.status === 'Active' ? 'Deactivate' : 'Activate'}
                    >
                      {person.status === 'Active' ? (
                        <UserX className="h-3.5 w-3.5 text-amber-700" />
                      ) : (
                        <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => onDelete(person)}
                      title="Delete Person & Renumber IDs"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-600" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
