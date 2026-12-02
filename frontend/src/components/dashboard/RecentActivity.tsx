import { AttendanceRecord } from '../../types/attendance';
import { formatKolkataDate, formatKolkataTime } from '../../utils/dateFormat';
import { StatusBadge } from '../common/StatusBadge';

interface RecentActivityProps {
  records: AttendanceRecord[];
}

export function RecentActivity({ records }: RecentActivityProps) {
  return (
    <div className="bg-white rounded-2xl border border-cream-200 shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-cream-200 bg-cream-50/70 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-charcoal-900">Recent Attendance Activity</h3>
        <span className="text-xs text-charcoal-700/70">Latest {records.length} entries</span>
      </div>

      {records.length === 0 ? (
        <div className="p-8 text-center text-sm text-charcoal-700/70">
          No attendance activity recorded yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-cream-200 text-xs font-semibold text-charcoal-700 bg-cream-50/40">
                <th className="py-3 px-4">Person ID</th>
                <th className="py-3 px-4">Person Name</th>
                <th className="py-3 px-4">Session</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Marked Date</th>
                <th className="py-3 px-4">Marked Time (IST)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cream-200/70 text-sm">
              {records.map((rec) => (
                <tr key={rec.id} className="hover:bg-cream-50/60 transition-colors">
                  <td className="py-3 px-4 font-mono text-xs font-semibold text-saffron-700">
                    {rec.person_code}
                  </td>
                  <td className="py-3 px-4 font-medium text-charcoal-900">{rec.full_name}</td>
                  <td className="py-3 px-4 text-charcoal-700">{rec.session_name}</td>
                  <td className="py-3 px-4">
                    <StatusBadge status={rec.status} />
                  </td>
                  <td className="py-3 px-4 text-charcoal-700">
                    {formatKolkataDate(rec.attendance_date)}
                  </td>
                  <td className="py-3 px-4 text-charcoal-700 font-mono text-xs">
                    {formatKolkataTime(rec.updated_at || rec.marked_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
