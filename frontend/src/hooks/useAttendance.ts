import { useCallback, useEffect, useState } from 'react';
import { attendanceService, TodayAttendanceResponse } from '../services/attendanceService';
import { eventService } from '../services/eventService';
import { sessionService } from '../services/sessionService';
import { SabhaEvent } from '../types/event';
import { Session } from '../types/session';
import { TopPeriod } from '../types/attendance';
import { getTodayKolkataDate } from '../utils/dateFormat';

export function useAttendance(initialEventId?: string) {
  const [date, setDate] = useState<string>(getTodayKolkataDate());
  const [sessions, setSessions] = useState<Session[]>([]);
  const [events, setEvents] = useState<SabhaEvent[]>([]);
  const [eventId, setEventId] = useState<string | undefined>(initialEventId);
  const [topPeriod, setTopPeriod] = useState<TopPeriod>('1m');
  const [data, setData] = useState<TodayAttendanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadEventsAndSessions = useCallback(async () => {
    const [sessRes, evtRes] = await Promise.all([sessionService.list(), eventService.list()]);
    setSessions(sessRes.sessions);
    setEvents(evtRes.events);
    if (!eventId && evtRes.events.length > 0) {
      const preferred =
        evtRes.events.find((e) => e.status === 'In Progress') ||
        evtRes.events.find((e) => e.status === 'Scheduled') ||
        evtRes.events[0];
      if (preferred) setEventId(preferred.id);
    }
  }, [eventId]);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await attendanceService.getToday({ date, eventId, topPeriod });
      setData(res);
      if (!eventId && res.event) {
        setEventId(res.event.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load attendance');
    } finally {
      setLoading(false);
    }
  }, [date, eventId, topPeriod]);

  useEffect(() => {
    loadEventsAndSessions().catch(() => {});
  }, [loadEventsAndSessions]);

  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  return {
    date,
    setDate,
    sessions,
    events,
    eventId,
    setEventId,
    topPeriod,
    setTopPeriod,
    data,
    loading,
    error,
    refresh: loadAttendance,
    refreshEvents: loadEventsAndSessions,
  };
}
