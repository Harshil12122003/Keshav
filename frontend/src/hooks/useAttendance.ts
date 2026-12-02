import { useCallback, useEffect, useState } from 'react';
import { attendanceService, TodayAttendanceResponse } from '../services/attendanceService';
import { sessionService } from '../services/sessionService';
import { Session } from '../types/session';
import { TopPeriod } from '../types/attendance';
import { getTodayKolkataDate } from '../utils/dateFormat';

export function useAttendance() {
  const [date, setDate] = useState<string>(getTodayKolkataDate());
  const [sessions, setSessions] = useState<Session[]>([]);
  const [sessionId, setSessionId] = useState<number | undefined>(undefined);
  const [topPeriod, setTopPeriod] = useState<TopPeriod>('1m');
  const [data, setData] = useState<TodayAttendanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    const res = await sessionService.list();
    setSessions(res.sessions);
    if (!sessionId && res.sessions.length > 0) {
      setSessionId(res.sessions[0].id);
    }
  }, [sessionId]);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await attendanceService.getToday({ date, sessionId, topPeriod });
      setData(res);
      if (!sessionId && res.session) {
        setSessionId(res.session.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load attendance');
    } finally {
      setLoading(false);
    }
  }, [date, sessionId, topPeriod]);

  useEffect(() => {
    loadSessions().catch(() => {});
  }, [loadSessions]);

  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  return {
    date,
    setDate,
    sessions,
    sessionId,
    setSessionId,
    topPeriod,
    setTopPeriod,
    data,
    loading,
    error,
    refresh: loadAttendance,
    refreshSessions: loadSessions,
  };
}
