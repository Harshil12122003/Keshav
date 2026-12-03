import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import { reportService, ReportResponse } from '../services/reportService';
import { eventService } from '../services/eventService';
import { sessionService } from '../services/sessionService';
import { peopleService } from '../services/peopleService';
import { useToast } from '../hooks/useToast';
import { SabhaEvent } from '../types/event';
import { Session } from '../types/session';
import { Person } from '../types/person';
import { formatKolkataDate, formatKolkataTime, getTodayKolkataDate } from '../utils/dateFormat';
import { Button } from '../components/common/Button';
import { SearchBar } from '../components/common/SearchBar';
import { StatusBadge } from '../components/common/StatusBadge';

type ReportType = 'daily' | 'weekly' | 'monthly' | 'individual' | 'event';

export function Reports() {
  const { showError } = useToast();

  const [reportType, setReportType] = useState<ReportType>('daily');
  const [date, setDate] = useState(getTodayKolkataDate());
  const [month, setMonth] = useState(getTodayKolkataDate().slice(0, 7));
  const [sessionId, setSessionId] = useState<string>('');
  const [eventId, setEventId] = useState<string>('');
  const [personId, setPersonId] = useState<string>('');
  const [personSearch, setPersonSearch] = useState<string>('');

  const [sessions, setSessions] = useState<Session[]>([]);
  const [events, setEvents] = useState<SabhaEvent[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const filteredPeople = useMemo(() => {
    const q = personSearch.trim().toLowerCase();
    if (!q) return people;
    return people.filter(
      (p) =>
        p.person_code.toLowerCase().includes(q) ||
        p.full_name.toLowerCase().includes(q)
    );
  }, [people, personSearch]);

  const handlePersonSearchChange = (value: string) => {
    setPersonSearch(value);
    const q = value.trim().toLowerCase();
    const matches = q
      ? people.filter(
          (p) =>
            p.person_code.toLowerCase().includes(q) ||
            p.full_name.toLowerCase().includes(q)
        )
      : people;
    if (matches.length > 0 && !matches.some((m) => String(m.id) === personId)) {
      setPersonId(String(matches[0].id));
    } else if (matches.length === 0) {
      setPersonId('');
    }
  };

  useEffect(() => {
    Promise.all([sessionService.list(), eventService.list(), peopleService.list()])
      .then(([sessRes, evtRes, pplRes]) => {
        setSessions(sessRes.sessions);
        setEvents(evtRes.events);
        setPeople(pplRes.people);
        if (evtRes.events.length > 0 && !eventId) {
          setEventId(evtRes.events[0].id);
        }
        if (pplRes.people.length > 0 && !personId) {
          setPersonId(pplRes.people[0].id);
        }
      })
      .catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const sId = sessionId ? Number(sessionId) : undefined;
      let res: ReportResponse;
      if (reportType === 'daily') {
        res = await reportService.getDaily(date, sId);
      } else if (reportType === 'event') {
        if (!eventId) {
          setReport(null);
          setLoading(false);
          return;
        }
        res = await reportService.getEvent(eventId);
      } else if (reportType === 'weekly') {
        res = await reportService.getWeekly(date, undefined, undefined, sId);
      } else if (reportType === 'monthly') {
        res = await reportService.getMonthly(month, sId);
      } else {
        if (!personId) {
          setReport(null);
          setLoading(false);
          return;
        }
        res = await reportService.getIndividual(personId, undefined, undefined, sId);
      }
      setReport(res);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to generate report');
    } finally {
      setLoading(false);
    }
  }, [reportType, date, month, sessionId, eventId, personId, showError]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const shiftWeek = (deltaDays: number) => {
    const [y, m, d] = date.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
    const nextDate = dt.toISOString().slice(0, 10);
    setDate(nextDate);
  };

  const shiftMonth = (deltaMonths: number) => {
    const [y, m] = month.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
    const nextMonth = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    setMonth(nextMonth);
  };

  const handleDownload = (format: 'pdf' | 'xlsx' | 'csv') => {
    const url = reportService.getExportUrl({
      type: reportType,
      format,
      date,
      month,
      sessionId: sessionId ? Number(sessionId) : undefined,
      eventId: reportType === 'event' && eventId ? eventId : undefined,
      personId: reportType === 'individual' && personId ? personId : undefined,
    });
    window.open(url, '_blank');
  };

  const summary = report?.summary ?? {
    total_registered: 0,
    total_records: 0,
    total_present: 0,
    total_absent: 0,
    attendance_percentage: 0,
  };

  return (
    <div className="space-y-5">
      {/* Report Type Tabs & Filters */}
      <div className="bg-white rounded-2xl border border-cream-200 p-4 sm:p-5 shadow-sm space-y-4">
        <div className="grid grid-cols-5 sm:flex sm:flex-wrap items-center gap-1 sm:gap-1.5 bg-cream-50 p-1 rounded-xl border border-cream-200">
          {(
            [
              { id: 'daily', label: 'Daily Report', shortLabel: 'Daily' },
              { id: 'weekly', label: 'Weekly Report', shortLabel: 'Weekly' },
              { id: 'monthly', label: 'Monthly Report', shortLabel: 'Monthly' },
              { id: 'individual', label: 'Individual Report', shortLabel: 'Person' },
              { id: 'event', label: 'Event-wise Report', shortLabel: 'Event' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setReportType(t.id)}
              className={`px-1 sm:px-3.5 py-2 rounded-lg text-[11px] sm:text-xs font-medium transition-colors text-center whitespace-nowrap ${
                reportType === t.id
                  ? 'bg-saffron-600 text-white shadow-sm'
                  : 'text-charcoal-700 hover:bg-cream-200/60'
              }`}
            >
              <span className="sm:hidden">{t.shortLabel}</span>
              <span className="hidden sm:inline">{t.label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-3 w-full lg:w-auto">
            {(reportType === 'daily' || reportType === 'weekly') && (
              <div className="w-full sm:w-auto">
                <label className="block text-xs font-medium text-charcoal-700 mb-1">
                  {reportType === 'weekly' ? 'Week Containing Date' : 'Select Date'}
                </label>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full sm:w-auto sm:order-2 rounded-xl border border-cream-200 bg-white px-3 py-2 text-sm text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-saffron-500/30"
                  />
                  {reportType === 'weekly' && (
                    <div className="grid grid-cols-2 sm:contents gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => shiftWeek(-7)}
                        title="Previous Week"
                        className="sm:order-1"
                      >
                        <ChevronLeft className="h-4 w-4" />
                        Prev Week
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => shiftWeek(7)}
                        title="Next Week"
                        className="sm:order-3"
                      >
                        Next Week
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {reportType === 'event' && (
              <div className="w-full sm:w-auto">
                <label className="block text-xs font-medium text-charcoal-700 mb-1">
                  Select Sabha Event
                </label>
                <select
                  value={eventId}
                  onChange={(e) => setEventId(e.target.value)}
                  className="w-full sm:w-auto rounded-xl border border-cream-200 bg-white px-3 py-2 text-sm text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-saffron-500/30"
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.event_name} ({formatKolkataDate(ev.event_date)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {reportType === 'monthly' && (
              <div className="w-full sm:w-auto">
                <label className="block text-xs font-medium text-charcoal-700 mb-1">
                  Select Month
                </label>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <input
                    type="month"
                    value={month}
                    onChange={(e) => setMonth(e.target.value)}
                    className="w-full sm:w-auto sm:order-2 rounded-xl border border-cream-200 bg-white px-3 py-2 text-sm text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-saffron-500/30"
                  />
                  <div className="grid grid-cols-2 sm:contents gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => shiftMonth(-1)}
                      title="Previous Month"
                      className="sm:order-1"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Prev Month
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => shiftMonth(1)}
                      title="Next Month"
                      className="sm:order-3"
                    >
                      Next Month
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {reportType === 'individual' && (
              <>
                <div className="w-full sm:w-56">
                  <label className="block text-xs font-medium text-charcoal-700 mb-1">
                    Search Person
                  </label>
                  <SearchBar
                    value={personSearch}
                    onChange={handlePersonSearchChange}
                    placeholder="Search ID or name..."
                    className="w-full"
                  />
                </div>
                <div className="w-full sm:w-auto">
                  <label className="block text-xs font-medium text-charcoal-700 mb-1">
                    Select Person
                  </label>
                  <select
                    value={personId}
                    onChange={(e) => setPersonId(e.target.value)}
                    className="w-full sm:min-w-[220px] rounded-xl border border-cream-200 bg-white px-3 py-2 text-sm text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-saffron-500/30"
                  >
                    {filteredPeople.length === 0 ? (
                      <option value="">No matching person</option>
                    ) : (
                      filteredPeople.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.person_code} – {p.full_name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </>
            )}

            <div className="w-full sm:w-auto">
              <label className="block text-xs font-medium text-charcoal-700 mb-1">Session</label>
              <select
                value={sessionId}
                onChange={(e) => setSessionId(e.target.value)}
                className="w-full sm:w-auto rounded-xl border border-cream-200 bg-white px-3 py-2 text-sm text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-saffron-500/30"
              >
                <option value="">All Sessions</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.session_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
            <Button variant="outline" size="sm" onClick={() => handleDownload('pdf')}>
              <FileText className="h-4 w-4 text-red-600 shrink-0" />
              <span>PDF</span>
            </Button>
            <Button variant="outline" size="sm" onClick={() => handleDownload('xlsx')}>
              <FileSpreadsheet className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>Excel</span>
            </Button>
            <Button variant="outline" size="sm" onClick={() => handleDownload('csv')}>
              <Download className="h-4 w-4 text-saffron-600 shrink-0" />
              <span>CSV</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-cream-200 p-4 shadow-sm">
          <p className="text-xs text-charcoal-700/70">Total Registered</p>
          <p className="mt-1 text-2xl font-bold text-charcoal-900">{summary.total_registered}</p>
        </div>
        <div className="bg-emerald-50/70 rounded-2xl border border-emerald-200 p-4 shadow-sm">
          <p className="text-xs text-emerald-800">Total Present</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{summary.total_present}</p>
        </div>
        <div className="bg-red-50/70 rounded-2xl border border-red-200 p-4 shadow-sm">
          <p className="text-xs text-red-800">Total Absent</p>
          <p className="mt-1 text-2xl font-bold text-red-700">{summary.total_absent}</p>
        </div>
        <div className="bg-amber-50/70 rounded-2xl border border-amber-200 p-4 shadow-sm">
          <p className="text-xs text-amber-800">Attendance Percentage</p>
          <p className="mt-1 text-2xl font-bold text-amber-800">
            {summary.attendance_percentage}%
          </p>
        </div>
      </div>

      {/* Preview Table */}
      <div className="bg-white rounded-2xl border border-cream-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-cream-200 bg-cream-50/70 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-charcoal-900">
              Keshavpark Sabha – {report?.report_type || 'Attendance Report'}
            </h3>
            <p className="text-xs text-charcoal-700/70">
              {report?.start_date && report?.end_date
                ? `${formatKolkataDate(report.start_date)} to ${formatKolkataDate(report.end_date)}`
                : report?.date
                ? formatKolkataDate(report.date)
                : 'Filtered Records'}
            </p>
          </div>
          <span className="text-xs text-charcoal-700/70">
            {report?.records.length ?? 0} records
          </span>
        </div>

        {loading ? (
          <div className="p-12 flex items-center justify-center text-charcoal-700">
            <Loader2 className="h-5 w-5 animate-spin text-saffron-600 mr-2" />
            <span>Generating report...</span>
          </div>
        ) : !report || report.records.length === 0 ? (
          <div className="p-10 text-center text-sm text-charcoal-700/70">
            No attendance records found for this report criteria.
          </div>
        ) : (
          <>
            {/* Mobile Card View */}
            <div className="sm:hidden divide-y divide-cream-200">
              {report.records.map((r, i) => (
                <div
                  key={`m-${r.person_code}-${r.attendance_date}-${r.session_name}-${i}`}
                  className="p-4 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <span className="font-mono text-xs font-semibold text-saffron-700">
                      {r.person_code}
                    </span>
                    <p className="font-semibold text-charcoal-900 truncate">{r.full_name}</p>
                    <p className="text-xs text-charcoal-700/75 mt-0.5">
                      {formatKolkataDate(r.attendance_date)} • {formatKolkataTime(r.marked_at)}
                    </p>
                    <p className="text-xs text-charcoal-700/75">{r.session_name}</p>
                  </div>
                  <StatusBadge status={r.status} />
                </div>
              ))}
            </div>

            {/* Desktop / Tablet Table View */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-cream-200 text-xs font-semibold text-charcoal-700 bg-cream-50/40">
                    <th className="py-3 px-4">Person ID</th>
                    <th className="py-3 px-4">Person Name</th>
                    <th className="py-3 px-4">Session</th>
                    <th className="py-3 px-4">Attendance Date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 hidden md:table-cell">Marked Time (IST)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-200/70 text-sm">
                  {report.records.map((r, i) => (
                    <tr key={`${r.person_code}-${r.attendance_date}-${r.session_name}-${i}`}>
                      <td className="py-2.5 px-4 font-mono text-xs font-semibold text-saffron-700">
                        {r.person_code}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-charcoal-900">{r.full_name}</td>
                      <td className="py-2.5 px-4 text-charcoal-700">{r.session_name}</td>
                      <td className="py-2.5 px-4 text-charcoal-700">
                        {formatKolkataDate(r.attendance_date)}
                      </td>
                      <td className="py-2.5 px-4">
                        <StatusBadge status={r.status} />
                      </td>
                      <td className="py-2.5 px-4 hidden md:table-cell font-mono text-xs text-charcoal-700">
                        {formatKolkataTime(r.marked_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
