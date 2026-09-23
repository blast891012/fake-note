const DAY = 86_400_000;
export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const pad = (n: number) => String(n).padStart(2, '0');

function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Whole calendar days between ts and now (0 = today). */
export function daysAgo(ts: number, now = Date.now()): number {
  return Math.round((startOfDay(now) - startOfDay(ts)) / DAY);
}

export function timeString(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function shortDate(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

/** Date shown in a list row: "07:10", "Yesterday", "Monday", "2026/9/15". */
export function rowDate(ts: number, now = Date.now()): string {
  const days = daysAgo(ts, now);
  if (days <= 0) return timeString(ts);
  if (days === 1) return 'Yesterday';
  if (days < 7) return WEEKDAYS[new Date(ts).getDay()];
  return shortDate(ts);
}

/** Section a note belongs to when grouped by date. */
export function dateGroup(ts: number, now = Date.now()): string {
  const days = daysAgo(ts, now);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days <= 7) return 'Previous 7 Days';
  if (days <= 30) return 'Previous 30 Days';
  const d = new Date(ts);
  if (d.getFullYear() === new Date(now).getFullYear()) return MONTHS[d.getMonth()];
  return String(d.getFullYear());
}

/** "September 23, 2026 at 07:10" */
export function longDate(ts: number): string {
  const d = new Date(ts);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()} at ${timeString(ts)}`;
}
