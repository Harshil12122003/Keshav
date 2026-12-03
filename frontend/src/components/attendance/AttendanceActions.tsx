import { Check, X, Loader2 } from 'lucide-react';
import { AttendanceStatus, TodayAttendanceStatus } from '../../types/attendance';

interface AttendanceActionsProps {
  currentStatus: TodayAttendanceStatus;
  saving: boolean;
  disabled?: boolean;
  onMark: (status: AttendanceStatus) => void;
}

export function AttendanceActions({
  currentStatus,
  saving,
  disabled = false,
  onMark,
}: AttendanceActionsProps) {
  const isDisabled = saving || disabled;
  return (
    <div className="flex items-center justify-end gap-2">
      <button
        type="button"
        disabled={isDisabled}
        onClick={() => onMark('Present')}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors disabled:opacity-50 ${
          currentStatus === 'Present'
            ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
            : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
        }`}
      >
        {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
        Present
      </button>

      <button
        type="button"
        disabled={isDisabled}
        onClick={() => onMark('Absent')}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors disabled:opacity-50 ${
          currentStatus === 'Absent'
            ? 'bg-red-600 text-white border-red-600 shadow-sm'
            : 'bg-white text-red-700 border-red-200 hover:bg-red-50'
        }`}
      >
        {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}
        Absent
      </button>
    </div>
  );
}
