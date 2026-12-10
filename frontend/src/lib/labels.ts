import type { ActivityStatus, DayState, ProgramKind, Role } from "./types";

export const STATUS_LABEL: Record<ActivityStatus, string> = {
  JAMAAH: "Berjamaah",
  SENDIRI: "Sendiri",
  HADIR: "Sudah tadarus",
};

export const DAY_STATE_LABEL: Record<DayState, string> = {
  JAMAAH: "Berjamaah",
  SENDIRI: "Sendiri",
  HADIR: "Sudah tadarus",
  MISSED: "Belum isi",
  PENDING: "Hari ini",
  OUTSIDE: "Di luar periode",
  OFF: "Tidak ada jadwal",
  FUTURE: "Belum tiba",
};

/** Day label for a program: a personal habit's done day is "Selesai", not "Sudah tadarus". */
export const dayStateLabel = (state: DayState, kind?: ProgramKind) =>
  kind === "HABIT" && state === "HADIR" ? "Selesai" : DAY_STATE_LABEL[state];

export const WEEKDAYS = [
  { iso: 1, short: "Sen", long: "Senin" },
  { iso: 2, short: "Sel", long: "Selasa" },
  { iso: 3, short: "Rab", long: "Rabu" },
  { iso: 4, short: "Kam", long: "Kamis" },
  { iso: 5, short: "Jum", long: "Jumat" },
  { iso: 6, short: "Sab", long: "Sabtu" },
  { iso: 7, short: "Ahad", long: "Ahad" },
] as const;

/** "Setiap hari", "Setiap Senin", "Senin & Kamis", "Sen, Rab, Jum". */
export function scheduleLabel(scheduleDays: number[]): string {
  const days = WEEKDAYS.filter((d) => scheduleDays.includes(d.iso));
  if (days.length === 0 || days.length === 7) return "Setiap hari";
  if (days.length === 1) return `Setiap ${days[0].long}`;
  if (days.length === 2) return `${days[0].long} & ${days[1].long}`;
  return days.map((d) => d.short).join(", ");
}

/** Shalat program CTA: the primary Subuh program keeps its familiar wording. */
export function reportCtaLabel(program: { slug: string; name: string }): string {
  return program.slug === "subuh-berjamaah"
    ? "Isi Laporan Subuh Hari Ini"
    : `Isi Laporan ${program.name} Hari Ini`;
}

/** "Ahmad Fauzan" → "AF"; words without letters/digits (e.g. "(test)") are skipped. */
export function initials(name: string | null | undefined, email: string): string {
  const words = (name ?? "")
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter(Boolean);
  if (words.length > 1) return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  const single = words[0] ?? email.replace(/[^\p{L}\p{N}]/gu, "");
  return single.slice(0, 2).toUpperCase();
}

export const displayName = (u: { name: string | null; email: string }) => u.name?.trim() || u.email;

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export const ROLE_LABEL: Record<Role, string> = {
  SUPER_USER: "Super User",
  ADMIN: "Admin",
  USER: "Anggota",
};

/** ADMIN (own group) or SUPER_USER (every group). */
export const canAdminister = (role: Role) => role === "ADMIN" || role === "SUPER_USER";
