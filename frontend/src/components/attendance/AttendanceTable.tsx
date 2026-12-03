import { AttendanceStatus, TodayAttendanceRow } from '../../types/attendance';
import { formatKolkataTime } from '../../utils/dateFormat';
import { StatusBadge } from '../common/StatusBadge';
import { AttendanceActions } from './AttendanceActions';

interface AttendanceTableProps {
  rows: TodayAttendanceRow[];
  savingPersonId: string | null;
  disabled?: boolean;
  onMark: (personId: string, status: AttendanceStatus) => void;
}

export function AttendanceTable({
  rows,
  savingPersonId,
  disabled = false,
  onMark,
}: AttendanceTableProps) {
  if (rows.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-cream-200 p-10 text-center text-sm text-charcoal-700/70">
        No people match the current search or filter.
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-cream-200 shadow-sm overflow-hidden">
      {/* Mobile Card View */}
      <div className="sm:hidden divide-y divide-cream-200">
        {rows.map((row) => (
          <div
            key={row.person_id}
            className={`p-4 space-y-3 ${
              row.attendance_status === 'Present'
                ? 'bg-emerald-50/25'
                : row.attendance_status === 'Absent'
                ? 'bg-red-50/25'
                : ''
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="font-mono text-xs font-semibold text-saffron-700">
                  {row.person_code}
                </span>
                <p className="font-semibold text-charcoal-900 truncate">{row.full_name}</p>
                {(row.updated_at || row.marked_at) && (
                  <p className="text-xs font-mono text-charcoal-700/70 mt-0.5">
                    {formatKolkataTime(row.updated_at || row.marked_at)} (IST)
                  </p>
                )}
              </div>
              <StatusBadge status={row.attendance_status} />
            </div>
            <div className="flex justify-end">
              <AttendanceActions
                currentStatus={row.attendance_status}
                saving={savingPersonId === row.person_id}
                disabled={disabled}
                onMark={(status) => onMark(row.person_id, status)}
              />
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
              <th className="py-3.5 px-4">Name</th>
              <th className="py-3.5 px-4">Status</th>
              <th className="py-3.5 px-4 hidden md:table-cell">Marked Time (IST)</th>
              <th className="py-3.5 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-cream-200/70 text-sm">
            {rows.map((row) => (
              <tr
                key={row.person_id}
                className={`transition-colors ${
                  row.attendance_status === 'Present'
                    ? 'bg-emerald-50/20 hover:bg-emerald-50/40'
                    : row.attendance_status === 'Absent'
                    ? 'bg-red-50/20 hover:bg-red-50/40'
                    : 'hover:bg-cream-50/70'
                }`}
              >
                <td className="py-3 px-4 font-mono text-xs font-semibold text-saffron-700">
                  {row.person_code}
                </td>
                <td className="py-3 px-4 font-medium text-charcoal-900">{row.full_name}</td>
                <td className="py-3 px-4">
                  <StatusBadge status={row.attendance_status} />
                </td>
                <td className="py-3 px-4 hidden md:table-cell font-mono text-xs text-charcoal-700">
                  {row.updated_at || row.marked_at
                    ? formatKolkataTime(row.updated_at || row.marked_at)
                    : '—'}
                </td>
                <td className="py-3 px-4">
                  <AttendanceActions
                    currentStatus={row.attendance_status}
                    saving={savingPersonId === row.person_id}
                    disabled={disabled}
                    onMark={(status) => onMark(row.person_id, status)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
