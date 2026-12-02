import { TodayAttendanceSummary } from '../../types/attendance';

interface AttendanceSummaryProps {
  summary: TodayAttendanceSummary;
}

export function AttendanceSummary({ summary }: AttendanceSummaryProps) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      <div className="bg-white rounded-2xl border border-cream-200 p-4 shadow-sm">
        <p className="text-xs font-medium text-charcoal-700/70">Total Active People</p>
        <p className="mt-1 text-2xl font-bold text-charcoal-900">{summary.total_active}</p>
      </div>
      <div className="bg-emerald-50/70 rounded-2xl border border-emerald-200 p-4 shadow-sm">
        <p className="text-xs font-medium text-emerald-800">Present Count</p>
        <p className="mt-1 text-2xl font-bold text-emerald-700">{summary.present_count}</p>
      </div>
      <div className="bg-red-50/70 rounded-2xl border border-red-200 p-4 shadow-sm">
        <p className="text-xs font-medium text-red-800">Absent Count</p>
        <p className="mt-1 text-2xl font-bold text-red-700">{summary.absent_count}</p>
      </div>
      <div className="bg-amber-50/70 rounded-2xl border border-amber-200 p-4 shadow-sm">
        <p className="text-xs font-medium text-amber-800">Remaining Count</p>
        <p className="mt-1 text-2xl font-bold text-amber-800">{summary.remaining_count}</p>
      </div>
    </div>
  );
}
