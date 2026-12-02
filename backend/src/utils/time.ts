export const TIMEZONE = 'Asia/Kolkata';

export function getTodayKolkataDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function formatKolkataDate(isoOrDate: string | Date): string {
  if (!isoOrDate) return '-';
  const d = typeof isoOrDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)
    ? new Date(`${isoOrDate}T00:00:00+05:30`)
    : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return String(isoOrDate);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE,
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

export function formatKolkataTime(iso: string | Date | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(d);
}

export function formatKolkataDateTime(iso: string | Date | null | undefined): string {
  if (!iso) return '-';
  return `${formatKolkataDate(iso)} ${formatKolkataTime(iso)}`;
}

export function getKolkataWeekRange(anchorDateStr?: string): { start: string; end: string } {
  const base = anchorDateStr && /^\d{4}-\d{2}-\d{2}$/.test(anchorDateStr)
    ? new Date(`${anchorDateStr}T12:00:00+05:30`)
    : new Date();
  const day = base.getUTCDay(); // 0 = Sun
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(base.getTime() + diffToMonday * 86400000);
  const sunday = new Date(monday.getTime() + 6 * 86400000);
  return {
    start: getTodayKolkataDate(monday),
    end: getTodayKolkataDate(sunday),
  };
}

export function getKolkataMonthRange(yearMonth?: string): { start: string; end: string } {
  const today = getTodayKolkataDate();
  const ym = yearMonth && /^\d{4}-\d{2}$/.test(yearMonth) ? yearMonth : today.slice(0, 7);
  const [y, m] = ym.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    start: `${ym}-01`,
    end: `${ym}-${String(lastDay).padStart(2, '0')}`,
  };
}
