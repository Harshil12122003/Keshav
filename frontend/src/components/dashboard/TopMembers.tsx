import { Trophy } from 'lucide-react';
import { TopMember, TopPeriod } from '../../types/attendance';

interface TopMembersProps {
  members: TopMember[];
  period: TopPeriod;
  onPeriodChange: (period: TopPeriod) => void;
}

const PERIOD_OPTIONS: { id: TopPeriod; label: string }[] = [
  { id: '1m', label: '1 Month' },
  { id: '3m', label: '3 Months' },
  { id: '6m', label: '6 Months' },
  { id: 'all', label: 'All Time' },
];

export function TopMembers({ members, period, onPeriodChange }: TopMembersProps) {
  return (
    <div className="bg-white rounded-2xl border border-cream-200 shadow-sm overflow-hidden">
      <div className="px-4 sm:px-5 py-4 border-b border-cream-200 bg-cream-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-saffron-600 shrink-0" />
          <div>
            <h3 className="text-sm font-semibold text-charcoal-900">
              Top 5 Punctual &amp; Regular Members
            </h3>
            <p className="text-xs text-charcoal-700/70">
              Ranked by attendance &amp; on-time arrival vs Sabha start time
            </p>
          </div>
        </div>

        <div className="grid grid-cols-4 sm:flex items-center gap-1 bg-white p-1 rounded-xl border border-cream-200 w-full sm:w-auto">
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onPeriodChange(opt.id)}
              className={`px-1.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-medium transition-colors text-center whitespace-nowrap ${
                period === opt.id
                  ? 'bg-saffron-600 text-white shadow-sm'
                  : 'text-charcoal-700 hover:bg-cream-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {members.length === 0 ? (
        <div className="p-8 text-center text-sm text-charcoal-700/70">
          No completed Sabha attendance records available for this period yet.
        </div>
      ) : (
        <>
          {/* Mobile Card View */}
          <div className="sm:hidden divide-y divide-cream-200">
            {members.map((m, idx) => (
              <div key={m.person_id} className="p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`inline-flex items-center justify-center h-7 w-7 rounded-full text-xs font-bold shrink-0 ${
                      idx === 0
                        ? 'bg-saffron-600 text-white'
                        : idx === 1
                        ? 'bg-saffron-100 text-saffron-700'
                        : idx === 2
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-cream-100 text-charcoal-700'
                    }`}
                  >
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-charcoal-900 truncate">
                      {m.full_name}
                    </p>
                    <p className="text-xs text-charcoal-700/75 font-mono">
                      {m.person_code} • {m.punctuality_label || '—'}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    {m.attendance_percentage}%
                  </span>
                  <p className="text-xs text-charcoal-700 mt-0.5">
                    {m.present_count}/{m.total_marked}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop / Tablet Table View */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-cream-200 text-xs font-semibold text-charcoal-700 bg-cream-50/40">
                  <th className="py-3 px-4">Rank</th>
                  <th className="py-3 px-4">Member ID</th>
                  <th className="py-3 px-4">Full Name</th>
                  <th className="py-3 px-4">Present</th>
                  <th className="py-3 px-4">Attendance %</th>
                  <th className="py-3 px-4">Punctuality</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-200/70 text-sm">
                {members.map((m, idx) => (
                  <tr key={m.person_id} className="hover:bg-cream-50/60 transition-colors">
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center justify-center h-6 w-6 rounded-full text-xs font-bold ${
                          idx === 0
                            ? 'bg-saffron-600 text-white'
                            : idx === 1
                            ? 'bg-saffron-100 text-saffron-700'
                            : idx === 2
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-cream-100 text-charcoal-700'
                        }`}
                      >
                        #{idx + 1}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-saffron-700">
                      {m.person_code}
                    </td>
                    <td className="py-3 px-4 font-medium text-charcoal-900">{m.full_name}</td>
                    <td className="py-3 px-4 text-charcoal-800">
                      <span className="font-semibold text-emerald-700">{m.present_count}</span>
                      <span className="text-charcoal-700/60"> / {m.total_marked}</span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {m.attendance_percentage}%
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs font-medium">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full border ${
                          m.punctuality_label === 'On Time'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : m.punctuality_label && m.punctuality_label !== '—'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-cream-50 text-charcoal-700 border-cream-200'
                        }`}
                      >
                        {m.punctuality_label || '—'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
