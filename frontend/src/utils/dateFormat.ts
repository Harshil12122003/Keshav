export const TIMEZONE = 'Asia/Kolkata';

export function getTodayKolkataDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function formatKolkataDate(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return '-';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)
    ? new Date(`${isoOrDate}T00:00:00+05:30`)
    : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE,
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

export function formatKolkataTime(iso: string | null | undefined): string {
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

export function formatKolkataDateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  return `${formatKolkataDate(iso)}, ${formatKolkataTime(iso)}`;
}
