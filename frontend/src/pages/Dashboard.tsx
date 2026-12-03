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
    events,
    eventId,
    setEventId,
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
    total_inactive: 0,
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
          title="Total Registered Members"
          value={summary.total_registered}
          subtitle={`${summary.total_active} Active • ${summary.total_inactive ?? 0} Inactive`}
          icon={<Users className="h-5 w-5" />}
        />
        <SummaryCard
          title="Present (Selected Event)"
          value={summary.present_count}
          subtitle={data?.event?.event_name || 'No Event Selected'}
          icon={<UserCheck className="h-5 w-5" />}
          accentClass="bg-emerald-50 text-emerald-700 border-emerald-200"
        />
        <SummaryCard
          title="Absent (Selected Event)"
          value={summary.absent_count}
          subtitle={`${summary.remaining_count} Unmarked`}
          icon={<UserX className="h-5 w-5" />}
          accentClass="bg-red-50 text-red-700 border-red-200"
        />
        <SummaryCard
          title="Attendance Percentage"
          value={`${summary.attendance_percentage}%`}
          subtitle="Of eligible members"
          icon={<Percent className="h-5 w-5" />}
          accentClass="bg-amber-50 text-amber-700 border-amber-200"
        />
      </div>

      {/* Selected Event Attendance & Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-cream-200 p-4 sm:p-5 shadow-sm overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-cream-200">
            <div className="flex items-center gap-2.5 min-w-0">
              <CalendarDays className="h-5 w-5 text-saffron-600 shrink-0" />
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-charcoal-900 truncate">
                  {data?.event ? data.event.event_name : 'Sabha Event Overview'}
                </h3>
                <p className="text-xs text-charcoal-700/70 truncate">
                  {data?.event
                    ? `${formatKolkataDate(data.event.event_date)}${
                        data.event.start_time ? ` • ${data.event.start_time.slice(0, 5)} IST` : ''
                      } • ${data.event.status}`
                    : formatKolkataDate(data?.date)}
                </p>
              </div>
            </div>

            <select
              value={eventId ?? ''}
              onChange={(e) => setEventId(e.target.value)}
              className="w-full sm:w-auto sm:max-w-xs min-w-0 rounded-xl border border-cream-200 bg-cream-50 px-3 py-2 text-sm text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-saffron-500/30"
              aria-label="Select Sabha event"
            >
              {events.length === 0 ? (
                <option value="">No Sabha events scheduled</option>
              ) : (
                events
                  .filter((ev) => ev.status !== 'Cancelled')
                  .map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.event_name} ({formatKolkataDate(ev.event_date)})
                    </option>
                  ))
              )}
            </select>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">
            <div className="rounded-xl bg-cream-50 border border-cream-200 p-3.5">
              <p className="text-xs text-charcoal-700/70">Eligible Active</p>
              <p className="text-xl font-bold text-charcoal-900 mt-1">
                {summary.present_count + summary.absent_count + summary.remaining_count}
              </p>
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
              <p className="text-xs text-amber-800">Unmarked</p>
              <p className="text-xl font-bold text-amber-800 mt-1">{summary.remaining_count}</p>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-cream-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-charcoal-700/80">
              Category:{' '}
              <span className="font-semibold text-charcoal-900">
                {data?.session?.session_name || '-'}
              </span>
            </p>
            <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
              <Button variant="outline" onClick={() => navigate('/events')} size="sm" className="w-full sm:w-auto">
                <CalendarDays className="h-4 w-4" />
                Manage Events
              </Button>
              <Button
                onClick={() =>
                  navigate(eventId ? `/take-attendance?eventId=${eventId}` : '/take-attendance')
                }
                size="sm"
                className="w-full sm:w-auto"
              >
                <ClipboardCheck className="h-4 w-4" />
                Take Attendance
              </Button>
            </div>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="bg-white rounded-2xl border border-cream-200 p-4 sm:p-5 shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-charcoal-900 pb-3 border-b border-cream-200">
              Quick Actions
            </h3>
            <div className="mt-3 sm:mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2 lg:flex lg:flex-col lg:gap-2.5">
              <button
                onClick={() => navigate('/people?new=1')}
                className="flex flex-col lg:flex-row items-center justify-center lg:justify-start gap-1.5 lg:gap-3 px-2 py-2.5 lg:px-4 lg:py-2.5 rounded-xl bg-cream-50 hover:bg-saffron-50 border border-cream-200 hover:border-saffron-200 text-xs lg:text-sm font-medium text-charcoal-800 transition-colors text-center"
              >
                <UserPlus className="h-4 w-4 text-saffron-600 shrink-0" />
                <span className="hidden sm:inline">Register New Member</span>
                <span className="sm:hidden text-[11px] leading-tight">Register</span>
              </button>
              <button
                onClick={() => navigate('/events')}
                className="flex flex-col lg:flex-row items-center justify-center lg:justify-start gap-1.5 lg:gap-3 px-2 py-2.5 lg:px-4 lg:py-2.5 rounded-xl bg-saffron-600 hover:bg-saffron-700 text-white text-xs lg:text-sm font-medium transition-colors shadow-sm text-center"
              >
                <CalendarDays className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">Sabha Events</span>
                <span className="sm:hidden text-[11px] leading-tight">Events</span>
              </button>
              <button
                onClick={() => navigate('/history')}
                className="flex flex-col lg:flex-row items-center justify-center lg:justify-start gap-1.5 lg:gap-3 px-2 py-2.5 lg:px-4 lg:py-2.5 rounded-xl bg-cream-50 hover:bg-saffron-50 border border-cream-200 hover:border-saffron-200 text-xs lg:text-sm font-medium text-charcoal-800 transition-colors text-center"
              >
                <History className="h-4 w-4 text-saffron-600 shrink-0" />
                <span className="hidden sm:inline">Attendance History</span>
                <span className="sm:hidden text-[11px] leading-tight">History</span>
              </button>
              <button
                onClick={() => navigate('/reports')}
                className="flex flex-col lg:flex-row items-center justify-center lg:justify-start gap-1.5 lg:gap-3 px-2 py-2.5 lg:px-4 lg:py-2.5 rounded-xl bg-cream-50 hover:bg-saffron-50 border border-cream-200 hover:border-saffron-200 text-xs lg:text-sm font-medium text-charcoal-800 transition-colors text-center"
              >
                <FileBarChart2 className="h-4 w-4 text-saffron-600 shrink-0" />
                <span className="hidden sm:inline">Generate Report</span>
                <span className="sm:hidden text-[11px] leading-tight">Report</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Top 5 Members */}
      <TopMembers members={data?.top_members ?? []} period={topPeriod} onPeriodChange={setTopPeriod} />
    </div>
  );
}
