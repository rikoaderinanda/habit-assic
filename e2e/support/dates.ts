import { TIME_ZONE } from "./env";

/** Today's date in WIB as "YYYY-MM-DD" (the API's notion of "today"). */
export function todayKey(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(now);
}

export function addDays(key: string, days: number): string {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** "2026-12" → "Desember 2026", as rendered by the SPA. */
export function formatMonth(monthKey: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${monthKey}-01T00:00:00Z`));
}

/** "2026-12" → "Des 2026": a one-month period as the period picker and page descriptions render it. */
export function shortMonthLabel(monthKey: string): string {
  const month = new Intl.DateTimeFormat("id-ID", { month: "short", timeZone: "UTC" }).format(
    new Date(`${monthKey}-01T00:00:00Z`),
  );
  return `${month} ${monthKey.slice(0, 4)}`;
}

/** "2026-12" + 1 → "2027-01". */
export function addMonthsKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** Every month from `from` to `to`, oldest first. */
export function monthsBetween(from: string, to: string): string[] {
  const months = [from];
  while (months[months.length - 1] < to) months.push(addMonthsKey(months[months.length - 1], 1));
  return months;
}
