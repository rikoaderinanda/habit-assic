/**
 * Formatting for the API's calendar values. Dates arrive as "YYYY-MM-DD" (already the member's day
 * in the app timezone), so they are parsed and formatted in UTC: the day never shifts with the
 * browser's own timezone. Instants (createdAt) are shown in the app timezone (WIB).
 */

import type { DateKey, Instant, MonthKey } from "./types";

export const APP_TIMEZONE = "Asia/Jakarta";

export function parseDate(key: DateKey): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toDateKey(date: Date): DateKey {
  return date.toISOString().slice(0, 10);
}

export function addDays(key: DateKey, days: number): DateKey {
  return toDateKey(new Date(parseDate(key).getTime() + days * 86_400_000));
}

export function diffInDays(to: DateKey, from: DateKey): number {
  return Math.round((parseDate(to).getTime() - parseDate(from).getTime()) / 86_400_000);
}

const fmt = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", ...options });

const longDate = fmt({ day: "numeric", month: "long", year: "numeric" });
const weekdayDate = fmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
const weekdayShortDate = fmt({ weekday: "long", day: "numeric", month: "long" });
const shortDate = fmt({ day: "numeric", month: "short" });
const monthYear = fmt({ month: "long", year: "numeric" });
const weekdayShort = fmt({ weekday: "short" });

/** "5 September 2026" */
export const formatDate = (key: DateKey) => longDate.format(parseDate(key));
/** "Sabtu, 5 September 2026" */
export const formatDateWithWeekday = (key: DateKey) => weekdayDate.format(parseDate(key));
/** "Sabtu, 5 September" */
export const formatDayLong = (key: DateKey) => weekdayShortDate.format(parseDate(key));
/** "5 Sep" */
export const formatDateShort = (key: DateKey) => shortDate.format(parseDate(key));
/** "Sab" */
export const formatWeekdayShort = (key: DateKey) => weekdayShort.format(parseDate(key));

/** "September 2026" */
export function formatMonth(key: MonthKey): string {
  return monthYear.format(parseDate(`${key}-01`));
}

/** "04.35" — wall-clock time of an instant in WIB. */
export function formatTime(instant: Instant): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: APP_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(instant));
}

export function addMonths(key: MonthKey, delta: number): MonthKey {
  const [y, m] = key.split("-").map(Number);
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** Month keys compare lexicographically ("2026-09" < "2026-10"). */
export const compareMonths = (a: MonthKey, b: MonthKey) => (a < b ? -1 : a > b ? 1 : 0);

/** 0 = Monday … 6 = Sunday (Indonesian calendars start on Monday). */
export function mondayIndex(key: DateKey): number {
  return (parseDate(key).getUTCDay() + 6) % 7;
}

export const dayOfMonth = (key: DateKey) => Number(key.slice(8, 10));

/** "besok" / "3 hari lagi" */
export function relativeDay(day: DateKey, today: DateKey): string {
  const days = diffInDays(day, today);
  return days === 0 ? "hari ini" : days === 1 ? "besok" : `${days} hari lagi`;
}

export const number = (n: number) => n.toLocaleString("id-ID");
