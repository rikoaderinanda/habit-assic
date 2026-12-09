/** DTOs returned by the ASP.NET Core API (camelCase JSON, enums as UPPER_SNAKE codes, dates "YYYY-MM-DD"). */

import type { AyahRef, Reading } from "./quran";

export type Role = "USER" | "ADMIN";
export type ProgramKind = "SHALAT" | "TADARUS";
export type ActivityStatus = "JAMAAH" | "SENDIRI" | "HADIR";
export type DayState =
  "JAMAAH" | "SENDIRI" | "HADIR" | "MISSED" | "PENDING" | "OUTSIDE" | "OFF" | "FUTURE";

/** "YYYY-MM-DD" (calendar day in the app timezone). */
export type DateKey = string;
/** "YYYY-MM". */
export type MonthKey = string;
/** ISO-8601 instant (UTC). */
export type Instant = string;

export type Program = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  active: boolean;
  kind: ProgramKind;
  scheduleDays: number[];
  startDate: DateKey | null;
  endDate: DateKey | null;
};

export type User = {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  role: Role;
  isActive: boolean;
  joinedOn: DateKey;
};

export type Activity = {
  date: DateKey;
  status: ActivityStatus;
  notes: string | null;
  createdAt: Instant;
  reading: Reading | null;
};

export type DayCell = { date: DateKey; state: DayState; activity: Activity | null };

export type StatsSummary = {
  month: MonthKey;
  daysInMonth: number;
  effectiveDays: number;
  jamaah: number;
  sendiri: number;
  hadir: number;
  missed: number;
  percentage: number;
};

export type MonthlyStats = StatsSummary & { days: DayCell[] };

export type IndexRange = { from: number; to: number };

export type TadarusProgress = {
  totalAyahs: number;
  khatam: number;
  covered: number;
  percent: number;
  ranges: IndexRange[];
  current: { surah: number; covered: number; ayahRanges: IndexRange[] } | null;
  position: AyahRef | null;
  next: AyahRef;
};

export type MonthView = { month: MonthKey; minMonth: MonthKey; maxMonth: MonthKey; today: DateKey };

export type WeekBucket = { label: string; jamaah: number; sendiri: number; missed: number };

// ─── Member ────────────────────────────────────────────────────────────────

export type MeResponse = { user: User; today: DateKey; timeZone: string };

export type HomeResponse = {
  today: DateKey;
  primary: {
    program: Program;
    todayActivity: Activity | null;
    isOpenToday: boolean;
    stats: StatsSummary;
    streak: number;
  } | null;
  tadarus: Array<{
    program: Program;
    todayActivity: Activity | null;
    isOpenToday: boolean;
    nextSession: DateKey | null;
    progress: TadarusProgress;
  }>;
  others: Array<{ program: Program; todayActivity: Activity | null; isOpenToday: boolean }>;
};

export type ActiveProgramsResponse = {
  today: DateKey;
  programs: Array<{ program: Program; isOpenToday: boolean; reported: boolean }>;
};

export type ReportResponse = {
  program: Program;
  today: DateKey;
  activity: Activity | null;
  state: "OPEN" | "OFF_SCHEDULE" | "CLOSED";
  nextDay: DateKey | null;
  last: { date: DateKey; reading: Reading } | null;
  start: AyahRef;
};

export type OverviewResponse = {
  programs: Program[];
  program: Program | null;
  view: MonthView;
  stats?: MonthlyStats;
  shalat?: { streak: number; weekly: WeekBucket[] };
  tadarus?: {
    monthAyahs: number;
    progress: TadarusProgress;
    sessions: Array<{ date: DateKey; reading: Reading; ayat: number }>;
  };
};

// ─── Admin ─────────────────────────────────────────────────────────────────

export type MonitoringRow = {
  member: User;
  jamaah: number;
  sendiri: number;
  hadir: number;
  ayat: number;
  missed: number;
  totalInput: number;
  effectiveDays: number;
  percentage: number;
};

export type DailyPoint = {
  date: DateKey;
  members: number;
  jamaah: number;
  sendiri: number;
  hadir: number;
  missed: number;
};

export type AdminDashboardResponse = {
  programs: Program[];
  program: Program | null;
  view: MonthView;
  today?: {
    totalMembers: number;
    reported: number;
    notReported: number;
    jamaah: number;
    sendiri: number;
    pendingMembers: User[];
    trend: DailyPoint[];
  } | null;
  tadarus?: {
    session: DateKey | null;
    nextSession: DateKey | null;
    totalMembers: number;
    reported: Array<{
      member: User;
      reading: Reading | null;
      notes: string | null;
      reportedAt: Instant;
    }>;
    pendingMembers: User[];
    totalAyahs: number;
    recent: Array<{ date: DateKey; members: number; hadir: number; ayat: number }>;
  } | null;
  month?: MonthKey;
  lowest?: MonitoringRow[];
  average?: number;
};

export type SortKey = "name" | "input" | "jamaah" | "sendiri" | "ayat" | "percentage";

export type MembersResponse = {
  programs: Program[];
  program: Program | null;
  view: MonthView;
  query: { q: string; sort: SortKey; dir: "asc" | "desc"; status: "active" | "inactive" };
  rows?: MonitoringRow[];
  page?: number;
  pageCount?: number;
  total?: number;
  pageSize?: number;
};

export type MemberDetailResponse = {
  member: User;
  isSelf: boolean;
  programs: Program[];
  program: Program | null;
  view: MonthView;
  stats?: MonthlyStats;
  tadarus?: { monthAyahs: number; progress: TadarusProgress } | null;
};

export type AdminProgram = { program: Program; activityCount: number };

export type MessageResponse = { message: string };
