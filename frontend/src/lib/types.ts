/** DTOs returned by the ASP.NET Core API (camelCase JSON, enums as UPPER_SNAKE codes, dates "YYYY-MM-DD"). */

import type { AyahRef, Reading } from "./quran";

export type Role = "USER" | "ADMIN" | "SUPER_USER";
/** HABIT: a member's personal habit (never a group program). */
export type ProgramKind = "SHALAT" | "TADARUS" | "HABIT";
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
  /** A personal habit of the signed-in member (private). */
  personal: boolean;
  /** Personal habits: icon and colour keys (see lib/habits.ts). */
  icon: string | null;
  color: string | null;
};

export type User = {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  role: Role;
  isActive: boolean;
  joinedOn: DateKey;
  groupId: string | null;
};

export type Group = { id: string; name: string; isActive: boolean };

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

export type MeResponse = { user: User; group: Group | null; today: DateKey; timeZone: string };

/** Who in the member's group has not reported a program open today (to remind each other). */
export type Reminder = {
  program: Program;
  total: number;
  reported: number;
  pending: Array<{ member: User; isSelf: boolean }>;
};

export type HomeResponse = {
  today: DateKey;
  group: Group;
  reminders: Reminder[];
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

/** The months a page sums: one month, or a range of up to 12 (?from=&to=). */
export type Period = { from: MonthKey; to: MonthKey; months: number };

export type OverviewResponse = {
  programs: Program[];
  program: Program | null;
  view: MonthView;
  /** Range: stats/tadarus sum every month; perMonth feeds the per-month chart. */
  period?: Period & { perMonth: Array<{ stats: StatsSummary; ayat: number }> };
  stats?: MonthlyStats;
  shalat?: { streak: number; weekly: WeekBucket[] };
  habit?: { streak: number };
  tadarus?: {
    monthAyahs: number;
    progress: TadarusProgress;
    sessions: Array<{ date: DateKey; reading: Reading; ayat: number }>;
  };
};

// ─── Personal habits ──────────────────────────────────────────────────────

export type HabitDay = { canCheck: boolean; done: boolean };

export type HabitItem = {
  habit: Program;
  createdOn: DateKey;
  today: HabitDay;
  yesterday: HabitDay;
  streak: number;
  month: StatsSummary;
};

export type HabitsResponse = {
  today: DateKey;
  yesterday: DateKey;
  /** Maximum number of active habits. */
  limit: number;
  /** Active habits first, then archived ones. */
  habits: HabitItem[];
};

export type HabitInput = {
  name: string;
  description: string;
  icon: string;
  color: string;
  scheduleDays: number[];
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
  group: Group | null;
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
  /** The selected period: one month (from = to) or up to 12 months. */
  period?: Period;
  /** "day": one bar per day (one month); "month": one bar per month (date = first day). */
  trendBy?: "day" | "month";
  /** Totals over the members counted in the selected period. */
  summary?: {
    members: number;
    jamaah: number;
    sendiri: number;
    hadir: number;
    missed: number;
    ayat: number;
    effectiveDays: number;
  };
  /** Participation per day of the selected month (up to today); members = 0 off schedule. */
  monthTrend?: DailyPoint[];
  best?: MonitoringRow[];
  lowest?: MonitoringRow[];
  average?: number;
};

export type SortKey = "name" | "input" | "jamaah" | "sendiri" | "ayat" | "percentage";

export type MembersResponse = {
  group: Group | null;
  programs: Program[];
  program: Program | null;
  view: MonthView;
  query: { q: string; sort: SortKey; dir: "asc" | "desc"; status: "active" | "inactive" };
  period?: Period;
  rows?: MonitoringRow[];
  page?: number;
  pageCount?: number;
  total?: number;
  pageSize?: number;
};

export type MemberDetailResponse = {
  group: Group | null;
  member: User;
  isSelf: boolean;
  programs: Program[];
  program: Program | null;
  view: MonthView;
  stats?: MonthlyStats;
  tadarus?: { monthAyahs: number; progress: TadarusProgress } | null;
};

export type AdminProgram = { program: Program; activityCount: number };
export type AdminProgramsResponse = { group: Group | null; programs: AdminProgram[] };

export type AdminGroup = Group & {
  inviteCode: string;
  memberCount: number;
  programCount: number;
  admins: Array<{ id: string; name: string | null; email: string; role: Role }>;
};

export type MessageResponse = { message: string };
