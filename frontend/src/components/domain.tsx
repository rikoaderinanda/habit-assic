/** Feature components shared by member and admin pages. Pure rendering of API DTOs. */
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Clock,
  RefreshCw,
  Trophy,
  User as UserIcon,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { Link, useSearchParams } from "react-router";

import { ApiError } from "@/lib/api";
import {
  addMonths,
  compareMonths,
  dayOfMonth,
  formatDayLong,
  formatMonth,
  formatTime,
  mondayIndex,
  number,
} from "@/lib/date";
import { habitColor, habitIcon } from "@/lib/habits";
import { cn, dayStateLabel, displayName } from "@/lib/labels";
import { TOTAL_AYAHS, ayahAt, formatReading, getSurah, juzOf, readingLength } from "@/lib/quran";
import type {
  DayCell,
  DayState,
  MonthKey,
  MonthlyStats,
  Program,
  ProgramKind,
  TadarusProgress,
  User,
} from "@/lib/types";

import { Avatar, Button, EmptyState, ProgressRing, Stat } from "./ui";

// ─── URL state helpers ─────────────────────────────────────────────────────

/** Returns a "?a=..&b=.." string with `patch` applied to the current search params. */
export function useSearchWith() {
  const [params] = useSearchParams();
  return (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined || value === "") next.delete(key);
      else next.set(key, value);
    }
    const qs = next.toString();
    return qs ? `?${qs}` : "?";
  };
}

const shortMonth = new Intl.DateTimeFormat("id-ID", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** `compact`: smaller, with "Des 2026" — fits next to a page title on a phone. */
export function MonthSwitcher({
  view,
  compact,
}: {
  view: { month: MonthKey; minMonth: MonthKey; maxMonth: MonthKey };
  compact?: boolean;
}) {
  const searchWith = useSearchWith();
  const prev = addMonths(view.month, -1);
  const next = addMonths(view.month, 1);
  const canPrev = compareMonths(prev, view.minMonth) >= 0;
  const canNext = compareMonths(next, view.maxMonth) <= 0;
  const arrow = cn(
    "flex items-center justify-center text-muted transition-colors hover:bg-surface-2 hover:text-text",
    compact ? "size-8 rounded-lg" : "size-10 rounded-xl",
  );

  return (
    <nav
      aria-label="Pilih bulan"
      className={cn("card flex shrink-0 items-center p-1", compact ? "gap-0.5" : "gap-1")}
    >
      {canPrev ? (
        <Link
          to={searchWith({ month: prev, page: undefined })}
          className={arrow}
          aria-label={`Bulan sebelumnya, ${formatMonth(prev)}`}
        >
          <ChevronLeft className="size-5" />
        </Link>
      ) : (
        <span className={cn(arrow, "opacity-30")} aria-hidden>
          <ChevronLeft className="size-5" />
        </span>
      )}
      {compact ? (
        <span
          className="min-w-20 text-center text-sm font-semibold tabular-nums"
          aria-live="polite"
        >
          <span aria-hidden>{shortMonth.format(new Date(`${view.month}-01T00:00:00Z`))}</span>
          <span className="sr-only">{formatMonth(view.month)}</span>
        </span>
      ) : (
        <span
          className="min-w-32 text-center text-sm font-semibold tabular-nums"
          aria-live="polite"
        >
          {formatMonth(view.month)}
        </span>
      )}
      {canNext ? (
        <Link
          to={searchWith({ month: next, page: undefined })}
          className={arrow}
          aria-label={`Bulan berikutnya, ${formatMonth(next)}`}
        >
          <ChevronRight className="size-5" />
        </Link>
      ) : (
        <span className={cn(arrow, "opacity-30")} aria-hidden>
          <ChevronRight className="size-5" />
        </span>
      )}
    </nav>
  );
}

/** Segmented program picker (hidden when there is only one program). */
export function ProgramTabs({ programs, selected }: { programs: Program[]; selected: string }) {
  const searchWith = useSearchWith();
  if (programs.length <= 1) return null;
  return (
    <nav aria-label="Pilih program" className="-mx-4 mb-5 scrollbar-none overflow-x-auto px-4">
      <div className="inline-flex gap-1 rounded-xl bg-surface-2 p-1">
        {programs.map((p, i) => {
          const active = p.slug === selected;
          const firstPersonal = p.personal && !programs[i - 1]?.personal && i > 0;
          const Icon = p.personal ? habitIcon(p.icon) : null;
          return (
            <Link
              key={p.id}
              data-first-personal={firstPersonal || undefined}
              to={searchWith({ program: p.slug, page: undefined })}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-sm font-medium whitespace-nowrap transition-colors",
                active ? "bg-surface text-text shadow-xs" : "text-muted hover:text-text",
                firstPersonal &&
                  "relative ml-2 before:absolute before:-left-1.5 before:h-5 before:w-px before:bg-border-strong",
              )}
            >
              {Icon && (
                <Icon className="size-3.5" style={{ color: habitColor(p.color) }} aria-hidden />
              )}
              {p.name}
              {!p.active && <span className="text-xs font-normal text-muted">(nonaktif)</span>}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

// ─── Status ────────────────────────────────────────────────────────────────

const STATE_STYLE: Record<DayState, { icon: LucideIcon; className: string }> = {
  JAMAAH: { icon: CheckCircle2, className: "bg-primary-soft text-primary-soft-fg" },
  HADIR: { icon: BookOpen, className: "bg-primary-soft text-primary-soft-fg" },
  SENDIRI: { icon: UserIcon, className: "bg-warning-soft text-warning-fg" },
  MISSED: { icon: XCircle, className: "bg-surface-2 text-muted" },
  PENDING: {
    icon: Clock,
    className: "border border-dashed border-primary/50 text-primary-soft-fg",
  },
  OUTSIDE: { icon: CircleDashed, className: "bg-surface-2 text-muted" },
  OFF: { icon: CircleDashed, className: "bg-surface-2 text-muted" },
  FUTURE: { icon: CircleDashed, className: "bg-surface-2 text-muted" },
};

/** Status is always icon + text (never colour alone). HABIT: a done day reads "Selesai". */
export function StatusBadge({
  state,
  kind,
  className,
}: {
  state: DayState;
  kind?: ProgramKind;
  className?: string;
}) {
  const { className: tone } = STATE_STYLE[state];
  const Icon = kind === "HABIT" && state === "HADIR" ? CheckCircle2 : STATE_STYLE[state].icon;
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap",
        tone,
        className,
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {dayStateLabel(state, kind)}
    </span>
  );
}

// ─── Calendar ──────────────────────────────────────────────────────────────

const WEEK_HEAD = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Ahd"];

function dayClass(state: DayState): string {
  switch (state) {
    case "JAMAAH":
    case "HADIR":
      return "bg-primary text-primary-fg font-semibold";
    case "SENDIRI":
      return "bg-sendiri text-[oklch(0.25_0.05_60)] font-semibold";
    case "MISSED":
      return "bg-missed/60 text-text";
    case "PENDING":
      return "ring-2 ring-primary ring-inset font-semibold text-primary-soft-fg";
    default:
      // Future / outside-period days: plain muted text (no fill) — still WCAG AA contrast.
      return "text-muted";
  }
}

export function MonthCalendar({
  stats,
  kind = "SHALAT",
  color,
}: {
  stats: MonthlyStats;
  kind?: ProgramKind;
  /** Personal habit: done days in the habit's colour. */
  color?: string;
}) {
  const lead = stats.days.length > 0 ? mondayIndex(stats.days[0].date) : 0;
  const tint = color ? ({ "--hc": color } as CSSProperties) : undefined;
  const legend: Array<[string, string]> =
    kind === "TADARUS"
      ? [
          ["bg-primary", "Hadir"],
          ["bg-missed", "Belum isi"],
        ]
      : kind === "HABIT"
        ? [
            [color ? "bg-[var(--hc)]" : "bg-primary", "Selesai"],
            ["bg-missed", "Belum"],
          ]
        : [
            ["bg-primary", "Berjamaah"],
            ["bg-sendiri", "Sendiri"],
            ["bg-missed", "Belum isi"],
          ];

  return (
    <div style={tint}>
      <div className="grid grid-cols-7 gap-1.5 text-center" aria-hidden>
        {WEEK_HEAD.map((d) => (
          <span key={d} className="pb-1 text-[11px] font-medium text-muted">
            {d}
          </span>
        ))}
      </div>
      <ol className="grid grid-cols-7 gap-1.5" aria-label={`Kalender ${formatMonth(stats.month)}`}>
        {Array.from({ length: lead }, (_, i) => (
          <li key={`lead-${i}`} aria-hidden />
        ))}
        {stats.days.map((day) => (
          <li
            key={day.date}
            title={`${formatDayLong(day.date)} · ${dayStateLabel(day.state, kind)}`}
            aria-label={`${formatDayLong(day.date)}: ${dayStateLabel(day.state, kind)}`}
            className={cn(
              "flex aspect-square items-center justify-center rounded-lg text-sm tabular-nums",
              dayClass(day.state),
              color && day.state === "HADIR" && "bg-[var(--hc)] text-white",
              color && day.state === "PENDING" && "ring-[var(--hc)]",
            )}
          >
            {dayOfMonth(day.date)}
          </li>
        ))}
      </ol>
      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
        {legend.map(([swatch, label]) => (
          <li key={label} className="flex items-center gap-1.5">
            <span className={cn("size-2.5 rounded-sm", swatch)} aria-hidden />
            {label}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm ring-2 ring-primary ring-inset" aria-hidden />
          Hari ini
        </li>
      </ul>
    </div>
  );
}

// ─── History list ──────────────────────────────────────────────────────────

const LISTED = new Set<DayState>(["JAMAAH", "SENDIRI", "HADIR", "MISSED", "PENDING"]);

/** Counted days, newest first. */
export const historyDays = (stats: MonthlyStats) =>
  stats.days.filter((d) => LISTED.has(d.state)).reverse();

export function HistoryList({ days, kind }: { days: DayCell[]; kind?: ProgramKind }) {
  return (
    <ul className="card divide-y overflow-hidden">
      {days.map((day) => (
        <li key={day.date} className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">{formatDayLong(day.date)}</p>
            {day.activity && (
              <p className="truncate text-xs text-muted">
                Pukul {formatTime(day.activity.createdAt)}
                {day.activity.reading && (
                  <>
                    {" · "}
                    {formatReading(day.activity.reading)} ({readingLength(day.activity.reading)}{" "}
                    ayat)
                  </>
                )}
                {day.activity.notes && <> · {day.activity.notes}</>}
              </p>
            )}
          </div>
          <StatusBadge state={day.state} kind={kind} />
        </li>
      ))}
    </ul>
  );
}

// ─── Charts (CSS, no chart library) ────────────────────────────────────────

export type BarDatum = { label: string; tooltip: string; values: number[] };

/**
 * Stacked columns. `series` gives a colour class and label per stack segment. Accessible as a
 * labelled image with an equivalent visually-hidden table.
 */
export function StackedBars({
  data,
  series,
  caption,
  height = 160,
}: {
  data: BarDatum[];
  series: Array<{ label: string; className: string }>;
  caption: string;
  height?: number;
}) {
  const max = Math.max(1, ...data.map((d) => d.values.reduce((a, b) => a + b, 0)));
  const every = data.length > 10 ? 2 : 1;

  return (
    <figure className="relative">
      <div
        role="img"
        aria-label={caption}
        className="flex items-end justify-center gap-1 sm:gap-1.5"
        style={{ height }}
      >
        {data.map((d) => {
          const total = d.values.reduce((a, b) => a + b, 0);
          return (
            <div
              key={d.label}
              title={`${d.tooltip}: ${series.map((s, i) => `${s.label} ${d.values[i]}`).join(", ")}`}
              className="group flex h-full max-w-14 min-w-0 flex-1 flex-col justify-end"
            >
              <div
                className="flex w-full flex-col-reverse overflow-hidden rounded-md bg-surface-2 transition-opacity group-hover:opacity-80"
                style={{ height: `${Math.max(total > 0 ? 6 : 2, (total / max) * 100)}%` }}
              >
                {d.values.map((v, i) =>
                  v > 0 ? (
                    <span
                      key={i}
                      className={series[i].className}
                      style={{ height: `${(v / total) * 100}%` }}
                    />
                  ) : null,
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div
        className="mt-2 flex justify-center gap-1 text-center text-[10px] text-muted tabular-nums sm:gap-1.5"
        aria-hidden
      >
        {data.map((d, i) => (
          <span key={d.label} className="max-w-14 min-w-0 flex-1 truncate">
            {i % every === 0 || i === data.length - 1 ? d.label : ""}
          </span>
        ))}
      </div>
      <figcaption className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {series.map((s) => (
          <span key={s.label} className="flex items-center gap-1.5">
            <span className={cn("size-2.5 rounded-sm", s.className)} aria-hidden />
            {s.label}
          </span>
        ))}
      </figcaption>
      <div className="sr-only">
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th>Tanggal</th>
              {series.map((s) => (
                <th key={s.label}>{s.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.label}>
                <td>{d.tooltip}</td>
                {d.values.map((v, i) => (
                  <td key={i}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

export function ChartEmpty({ children }: { children: ReactNode }) {
  return (
    <p className="flex h-40 items-center justify-center rounded-xl bg-surface-2 px-6 text-center text-sm text-muted">
      {children}
    </p>
  );
}

// ─── Monthly summary (Shalat) ──────────────────────────────────────────────

export function MonthSummary({
  stats,
  isRange = false,
  className,
}: {
  stats: MonthlyStats;
  /** Stats sum several months (a period), not one. */
  isRange?: boolean;
  className?: string;
}) {
  return (
    <section
      aria-label={isRange ? "Ringkasan periode" : "Ringkasan bulan"}
      className={cn("grid gap-3 sm:grid-cols-[auto_1fr]", className)}
    >
      <div className="card flex flex-col items-center justify-center gap-2 p-5">
        <ProgressRing value={stats.percentage} label="Persentase berjamaah" sublabel="berjamaah" />
        <p className="text-xs text-muted">
          {stats.jamaah} dari {stats.effectiveDays} hari terhitung
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Stat
          label="Total hari"
          value={stats.daysInMonth}
          hint={isRange ? "dalam periode ini" : "dalam bulan ini"}
        />
        <Stat label="Berjamaah" value={stats.jamaah} hint="hari" tone="jamaah" />
        <Stat label="Sendiri" value={stats.sendiri} hint="hari" tone="sendiri" />
        <Stat label="Belum isi" value={stats.missed} hint="hari" tone="missed" />
      </div>
    </section>
  );
}

// ─── Tadarus ───────────────────────────────────────────────────────────────

function formatAyahRanges(ranges: Array<{ from: number; to: number }>): string {
  return ranges.map((r) => (r.from === r.to ? `${r.from}` : `${r.from}–${r.to}`)).join(", ");
}

function rangeLabel(r: { from: number; to: number }): string {
  const a = ayahAt(r.from);
  const b = ayahAt(r.to);
  const name = (n: number) => getSurah(n)!.name;
  if (a.surah === b.surah)
    return a.ayah === b.ayah
      ? `${name(a.surah)} ${a.ayah}`
      : `${name(a.surah)} ${a.ayah}–${b.ayah}`;
  return `${name(a.surah)} ${a.ayah} – ${name(b.surah)} ${b.ayah}`;
}

/** Juz boundaries as % positions (ticks on the large bar). */
const JUZ_TICKS = Array.from({ length: TOTAL_AYAHS }, (_, i) => i + 1)
  .filter((i) => i > 1 && juzOf(ayahAt(i)) !== juzOf(ayahAt(i - 1)))
  .map((i) => ((i - 1) / TOTAL_AYAHS) * 100);

function ProgressStatus({ progress }: { progress: TadarusProgress }) {
  const { current } = progress;
  if (!current) return <span className="text-muted">Belum ada ayat yang dibaca</span>;
  if (progress.covered === TOTAL_AYAHS)
    return <span className="font-medium">Semua ayat telah dibaca</span>;
  const surah = getSurah(current.surah)!;
  if (current.covered === surah.ayahs) {
    return (
      <span className="min-w-0 truncate">
        <span className="text-muted">Surah selesai: </span>
        <span className="font-semibold">{surah.name}</span>
        <span className="text-muted"> · lanjut {getSurah(progress.next.surah)!.name}</span>
      </span>
    );
  }
  return (
    <span className="min-w-0 truncate">
      <span className="text-muted">Sedang membaca </span>
      <span className="font-semibold">{surah.name}</span>
      <span className="text-muted tabular-nums">
        {" "}
        · ayat {formatAyahRanges(current.ayahRanges)} ({current.covered}/{surah.ayahs})
      </span>
    </span>
  );
}

/**
 * The whole mushaf as one bar, Al-Fatihah on the left to An-Nas on the right. Only what has been
 * read is filled, at its place in the mushaf, so members can read in any order.
 */
export function QuranProgress({
  progress,
  large,
  className,
}: {
  progress: TadarusProgress;
  large?: boolean;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="flex items-baseline justify-between gap-3">
        <p className={cn("font-semibold", large ? "text-base" : "text-sm")}>Progres khatam</p>
        <p className="text-sm tabular-nums">
          <span className="font-semibold">{progress.percent.toLocaleString("id-ID")}%</span>
          <span className="text-muted">
            {" "}
            · {number(progress.covered)}/{number(TOTAL_AYAHS)} ayat
          </span>
        </p>
      </div>
      <div
        role="img"
        aria-label={`Sudah dibaca ${number(progress.covered)} dari ${number(TOTAL_AYAHS)} ayat (${progress.percent.toLocaleString("id-ID")}%)`}
        className={cn(
          "relative mt-2.5 overflow-hidden rounded-full bg-surface-2",
          large ? "h-3" : "h-2",
        )}
      >
        {large &&
          JUZ_TICKS.map((left) => (
            <span
              key={left}
              aria-hidden
              className="absolute inset-y-0 w-px bg-surface"
              style={{ left: `${left}%` }}
            />
          ))}
        {progress.ranges.map((r) => (
          <span
            key={r.from}
            title={rangeLabel(r)}
            className="absolute inset-y-0 min-w-1.5 rounded-full bg-jamaah"
            style={{
              left: `${((r.from - 1) / TOTAL_AYAHS) * 100}%`,
              width: `${((r.to - r.from + 1) / TOTAL_AYAHS) * 100}%`,
            }}
          />
        ))}
      </div>
      {large && (
        <div className="mt-1 flex justify-between text-[11px] text-muted" aria-hidden>
          <span>Al-Fatihah</span>
          <span>An-Nas</span>
        </div>
      )}
      <div className="mt-2 flex items-center gap-2 text-xs">
        <ProgressStatus progress={progress} />
        {progress.khatam > 0 && (
          <span className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning-fg">
            <Trophy className="size-3" aria-hidden />
            {progress.khatam}× khatam
          </span>
        )}
      </div>
    </div>
  );
}

export function TadarusSummary({
  stats,
  monthAyahs,
  progress,
  isRange = false,
  className,
}: {
  stats: MonthlyStats;
  monthAyahs: number;
  progress: TadarusProgress;
  isRange?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("grid gap-3", className)}>
      <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
        <div className="card flex flex-col items-center justify-center gap-2 p-5">
          <ProgressRing value={stats.percentage} label="Kehadiran tadarus" sublabel="kehadiran" />
          <p className="text-xs text-muted">
            {stats.hadir} dari {stats.effectiveDays} sesi
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Sesi terjadwal" value={stats.effectiveDays} hint="sampai hari ini" />
          <Stat label="Hadir" value={stats.hadir} hint="sesi" tone="jamaah" />
          <Stat label="Belum isi" value={stats.missed} hint="sesi" tone="missed" />
          <Stat
            label="Ayat dibaca"
            value={number(monthAyahs)}
            hint={isRange ? "periode ini" : "bulan ini"}
          />
        </div>
      </div>
      <section className="card p-5">
        <QuranProgress progress={progress} large />
      </section>
    </div>
  );
}

// ─── Members ───────────────────────────────────────────────────────────────

export function MemberMiniList({
  items,
  empty,
  trailing,
  linkTo,
}: {
  items: User[];
  empty: string;
  trailing?: (user: User, index: number) => ReactNode;
  linkTo?: (user: User) => string;
}) {
  if (items.length === 0)
    return (
      <p className="rounded-xl bg-surface-2 px-4 py-6 text-center text-sm text-muted">{empty}</p>
    );
  return (
    <ul className="-mx-2">
      {items.map((u, i) => {
        const body = (
          <>
            <Avatar name={u.name} email={u.email} image={u.image} className="size-8 text-xs" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{displayName(u)}</span>
            {trailing?.(u, i)}
          </>
        );
        return (
          <li key={u.id}>
            {linkTo ? (
              <Link
                to={linkTo(u)}
                className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface-2"
              >
                {body}
              </Link>
            ) : (
              <div className="flex items-center gap-3 px-2 py-2">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// ─── Query states ──────────────────────────────────────────────────────────

export function QueryError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const message = error instanceof ApiError ? error.message : "Terjadi kesalahan saat memuat data.";
  return (
    <EmptyState
      icon={RefreshCw}
      title="Gagal memuat data"
      description={message}
      action={
        <Button variant="secondary" onClick={onRetry}>
          <RefreshCw aria-hidden />
          Coba lagi
        </Button>
      }
    />
  );
}
