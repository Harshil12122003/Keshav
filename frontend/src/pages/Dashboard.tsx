import { useNavigate } from 'react-router-dom';
import {
  Users,
  UserCheck,
  UserX,
  Percent,
  UserPlus,
  ClipboardCheck,
  History,
  FileBarChart2,
  CalendarDays,
  Loader2,
} from 'lucide-react';
import { useAttendance } from '../hooks/useAttendance';
import { formatKolkataDate } from '../utils/dateFormat';
import { SummaryCard } from '../components/dashboard/SummaryCard';
import { TopMembers } from '../components/dashboard/TopMembers';
import { Button } from '../components/common/Button';

export function Dashboard() {
  const navigate = useNavigate();
  const {
    data,
    sessions,
    sessionId,
    setSessionId,
    topPeriod,
    setTopPeriod,
    loading,
    error,
    refresh,
  } = useAttendance();

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-20 text-charcoal-700">
        <Loader2 className="h-6 w-6 animate-spin text-saffron-600 mr-2" />
        <span>Loading dashboard...</span>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white rounded-2xl border border-red-200 p-6 text-center">
        <p className="text-red-700 text-sm mb-3">{error}</p>
        <Button onClick={refresh} variant="outline" size="sm">
          Retry
        </Button>
      </div>
    );
  }

  const summary = data?.summary ?? {
    total_registered: 0,
    total_active: 0,
    present_count: 0,
    absent_count: 0,
    remaining_count: 0,
    attendance_percentage: 0,
  };

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <SummaryCard
          title="Total Registered People"
          value={summary.total_registered}
          subtitle={`${summary.total_active} Active`}
          icon={<Users className="h-5 w-5" />}
        />
        <SummaryCard
          title="Present Today"
          value={summary.present_count}
          subtitle={data?.session?.session_name || 'Current Session'}
          icon={<UserCheck className="h-5 w-5" />}
          accentClass="bg-emerald-50 text-emerald-700 border-emerald-200"
        />
        <SummaryCard
          title="Absent Today"
          value={summary.absent_count}
          subtitle={`${summary.remaining_count} Not Marked`}
          icon={<UserX className="h-5 w-5" />}
          accentClass="bg-red-50 text-red-700 border-red-200"
        />
        <SummaryCard
          title="Attendance Percentage"
          value={`${summary.attendance_percentage}%`}
          subtitle="Of active people"
          icon={<Percent className="h-5 w-5" />}
          accentClass="bg-amber-50 text-amber-700 border-amber-200"
        />
      </div>

      {/* Today's Attendance & Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-cream-200 p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-cream-200">
            <div className="flex items-center gap-2.5">
              <CalendarDays className="h-5 w-5 text-saffron-600" />
              <div>
                <h3 className="text-sm font-semibold text-charcoal-900">Today&apos;s Attendance</h3>
                <p className="text-xs text-charcoal-700/70">
                  {formatKolkataDate(data?.date)}
                </p>
              </div>
            </div>

            <select
              value={sessionId ?? ''}
              onChange={(e) => setSessionId(Number(e.target.value))}
              className="rounded-xl border border-cream-200 bg-cream-50 px-3 py-1.5 text-sm text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-saffron-500/30"
              aria-label="Select attendance session"
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.session_name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">
            <div className="rounded-xl bg-cream-50 border border-cream-200 p-3.5">
              <p className="text-xs text-charcoal-700/70">Active People</p>
              <p className="text-xl font-bold text-charcoal-900 mt-1">{summary.total_active}</p>
            </div>
            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3.5">
              <p className="text-xs text-emerald-800">Present</p>
              <p className="text-xl font-bold text-emerald-700 mt-1">{summary.present_count}</p>
            </div>
            <div className="rounded-xl bg-red-50/70 border border-red-200 p-3.5">
              <p className="text-xs text-red-800">Absent</p>
              <p className="text-xl font-bold text-red-700 mt-1">{summary.absent_count}</p>
            </div>
            <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3.5">
              <p className="text-xs text-amber-800">Remaining</p>
              <p className="text-xl font-bold text-amber-800 mt-1">{summary.remaining_count}</p>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-cream-200 flex items-center justify-between gap-3">
            <p className="text-xs text-charcoal-700/80">
              Session: <span className="font-semibold text-charcoal-900">{data?.session?.session_name || '-'}</span>
            </p>
            <Button onClick={() => navigate('/take-attendance')} size="sm">
              <ClipboardCheck className="h-4 w-4" />
              Go to Take Attendance
            </Button>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="bg-white rounded-2xl border border-cream-200 p-4 sm:p-5 shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-charcoal-900 pb-3 border-b border-cream-200">
              Quick Actions
            </h3>
            <div className="mt-3 sm:mt-4 grid grid-cols-4 gap-2 lg:flex lg:flex-col lg:gap-2.5">
              <Button
                onClick={() => navigate('/people?new=1')}
                variant="outline"
                className="flex-col lg:flex-row lg:w-full lg:justify-start px-2 py-2.5 lg:px-4 lg:py-2 text-[11px] lg:text-sm gap-1 lg:gap-2"
              >
                <UserPlus className="h-4 w-4 text-saffron-600 shrink-0" />
                <span className="lg:hidden">Register</span>
                <span className="hidden lg:inline">Register New Person</span>
              </Button>
              <Button
                onClick={() => navigate('/take-attendance')}
                variant="primary"
                className="flex-col lg:flex-row lg:w-full lg:justify-start px-2 py-2.5 lg:px-4 lg:py-2 text-[11px] lg:text-sm gap-1 lg:gap-2"
              >
                <ClipboardCheck className="h-4 w-4 shrink-0" />
                <span className="lg:hidden">Attend</span>
                <span className="hidden lg:inline">Take Attendance</span>
              </Button>
              <Button
                onClick={() => navigate('/history')}
                variant="outline"
                className="flex-col lg:flex-row lg:w-full lg:justify-start px-2 py-2.5 lg:px-4 lg:py-2 text-[11px] lg:text-sm gap-1 lg:gap-2"
              >
                <History className="h-4 w-4 text-saffron-600 shrink-0" />
                <span className="lg:hidden">History</span>
                <span className="hidden lg:inline">View Attendance History</span>
              </Button>
              <Button
                onClick={() => navigate('/reports')}
                variant="outline"
                className="flex-col lg:flex-row lg:w-full lg:justify-start px-2 py-2.5 lg:px-4 lg:py-2 text-[11px] lg:text-sm gap-1 lg:gap-2"
              >
                <FileBarChart2 className="h-4 w-4 text-saffron-600 shrink-0" />
                <span className="lg:hidden">Report</span>
                <span className="hidden lg:inline">Generate Report</span>
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Top 5 Punctual & Regular Members */}
      <TopMembers
        members={data?.top_members ?? []}
        period={topPeriod}
        onPeriodChange={setTopPeriod}
      />
    </div>
  );
}
