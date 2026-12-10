import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Flame, Inbox } from "lucide-react";
import type { CSSProperties } from "react";
import { useSearchParams } from "react-router";

import {
  ChartEmpty,
  MonthCalendar,
  MonthSummary,
  QueryError,
  StackedBars,
  TadarusSummary,
} from "@/components/domain";
import { PeriodHeader } from "@/components/period-picker";
import { PageSkeleton } from "@/components/shell";
import { HabitTile } from "@/components/habits";
import { EmptyState, PageHeader, ProgressRing, Stat } from "@/components/ui";
import { api, withQuery } from "@/lib/api";
import { dayOfMonth, formatDate, formatDayLong, formatMonth, mondayIndex } from "@/lib/date";
import { habitColor } from "@/lib/habits";
import { cn, dayStateLabel, scheduleLabel } from "@/lib/labels";
import { formatReading } from "@/lib/quran";
import type { DayCell, MonthlyStats, OverviewResponse, Program, StatsSummary } from "@/lib/types";

/** Shared by Statistik and Riwayat: the selected program and period (?month= or ?from=&to=) from the URL. */
export function useOverview() {
  const [params] = useSearchParams();
  const program = params.get("program") ?? undefined;
  const month = params.get("month") ?? undefined;
  const from = params.get("from") ?? undefined;
  const to = params.get("to") ?? undefined;
  return useQuery({
    queryKey: ["overview", program, month, from, to],
    queryFn: () =>
      api.get<OverviewResponse>(withQuery("/api/me/overview", { program, month, from, to })),
  });
}

export default function StatsPage() {
  const query = useOverview();

  if (query.isPending) return <PageSkeleton />;
  if (query.isError) return <QueryError error={query.error} onRetry={() => query.refetch()} />;

  const { program, programs, view, stats, shalat, tadarus, habit } = query.data;
  const period = query.data.period ?? { from: view.month, to: view.month, months: 1, perMonth: [] };
  const isRange = period.months > 1;
  const perMonth = period.perMonth;
  if (!program || !stats) {
    return (
      <>
        <PageHeader title="Statistik" />
        <EmptyState
          icon={Inbox}
          title="Belum ada program"
          description="Statistik akan muncul setelah ada program grup atau habit pribadi."
        />
      </>
    );
  }

  return (
    <div
      className={query.isPlaceholderData ? "opacity-60 transition-opacity" : "transition-opacity"}
    >
      <PeriodHeader
        title="Statistik"
        period={period}
        view={view}
        programs={programs}
        selected={program.slug}
      />

      {habit ? (
        <HabitStats
          program={program}
          stats={stats}
          streak={habit.streak}
          isRange={isRange}
          perMonth={perMonth.map((m) => m.stats)}
        />
      ) : tadarus ? (
        <>
          <TadarusSummary
            stats={stats}
            monthAyahs={tadarus.monthAyahs}
            progress={tadarus.progress}
            isRange={isRange}
            className="mb-4"
          />
          {isRange ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <section aria-labelledby="sesi-per-bulan" className="card p-5">
                <h2 id="sesi-per-bulan" className="font-semibold">
                  Kehadiran per bulan
                </h2>
                <p className="mb-4 text-xs text-muted">Sesi hadir dan belum isi setiap bulan</p>
                <StackedBars
                  caption="Jumlah sesi hadir dan belum isi per bulan"
                  series={[
                    { label: "Hadir", className: "bg-jamaah" },
                    { label: "Belum isi", className: "bg-missed" },
                  ]}
                  data={perMonth.map((m) => ({
                    label: shortMonth(m.stats.month),
                    tooltip: formatMonth(m.stats.month),
                    values: [m.stats.hadir, m.stats.missed],
                  }))}
                />
              </section>
              <section aria-labelledby="ayat-per-bulan" className="card p-5">
                <h2 id="ayat-per-bulan" className="font-semibold">
                  Ayat per bulan
                </h2>
                <p className="mb-4 text-xs text-muted">Jumlah ayat yang dibaca setiap bulan</p>
                <StackedBars
                  caption="Jumlah ayat per bulan"
                  series={[{ label: "Ayat", className: "bg-jamaah" }]}
                  data={perMonth.map((m) => ({
                    label: shortMonth(m.stats.month),
                    tooltip: formatMonth(m.stats.month),
                    values: [m.ayat],
                  }))}
                />
              </section>
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              <section aria-labelledby="kalender" className="card p-5">
                <h2 id="kalender" className="mb-4 font-semibold">
                  Kalender sesi
                </h2>
                <MonthCalendar stats={stats} kind="TADARUS" />
              </section>
              <section aria-labelledby="per-sesi" className="card p-5">
                <h2 id="per-sesi" className="font-semibold">
                  Ayat per sesi
                </h2>
                <p className="mb-4 text-xs text-muted">Jumlah ayat yang dibaca setiap sesi</p>
                {tadarus.sessions.length > 0 ? (
                  <StackedBars
                    caption="Jumlah ayat per sesi"
                    series={[{ label: "Ayat", className: "bg-jamaah" }]}
                    data={tadarus.sessions.map((s) => ({
                      label: `${dayOfMonth(s.date)}`,
                      tooltip: `${formatDate(s.date)} · ${formatReading(s.reading)}`,
                      values: [s.ayat],
                    }))}
                  />
                ) : (
                  <ChartEmpty>Belum ada bacaan pada bulan ini.</ChartEmpty>
                )}
              </section>
            </div>
          )}
        </>
      ) : (
        <>
          <MonthSummary stats={stats} isRange={isRange} className="mb-4" />
          {shalat && (
            <div className="card mb-4 flex items-center gap-3 px-4 py-3 text-sm">
              <Flame className="size-5 text-warning" aria-hidden />
              <span>
                <span className="font-semibold tabular-nums">{shalat.streak} hari</span>{" "}
                <span className="text-muted">berjamaah berturut-turut (saat ini)</span>
              </span>
            </div>
          )}
          {isRange ? (
            <section aria-labelledby="per-bulan" className="card p-5">
              <h2 id="per-bulan" className="font-semibold">
                Per bulan
              </h2>
              <p className="mb-4 text-xs text-muted">Jumlah hari setiap bulan</p>
              {stats.effectiveDays > 0 ? (
                <StackedBars
                  caption="Jumlah hari berjamaah, sendiri, dan belum isi per bulan"
                  series={[
                    { label: "Berjamaah", className: "bg-jamaah" },
                    { label: "Sendiri", className: "bg-sendiri" },
                    { label: "Belum isi", className: "bg-missed" },
                  ]}
                  data={perMonth.map((m) => ({
                    label: shortMonth(m.stats.month),
                    tooltip: `${formatMonth(m.stats.month)} · ${m.stats.percentage}% berjamaah`,
                    values: [m.stats.jamaah, m.stats.sendiri, m.stats.missed],
                  }))}
                />
              ) : (
                <ChartEmpty>Belum ada hari yang terhitung pada periode ini.</ChartEmpty>
              )}
            </section>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              <section aria-labelledby="kalender" className="card p-5">
                <h2 id="kalender" className="mb-4 font-semibold">
                  Kalender
                </h2>
                <MonthCalendar stats={stats} />
              </section>
              <section aria-labelledby="per-pekan" className="card p-5">
                <h2 id="per-pekan" className="font-semibold">
                  Per pekan
                </h2>
                <p className="mb-4 text-xs text-muted">Jumlah hari per rentang tanggal</p>
                {stats.effectiveDays > 0 && shalat ? (
                  <StackedBars
                    caption="Jumlah hari berjamaah, sendiri, dan belum isi per pekan"
                    series={[
                      { label: "Berjamaah", className: "bg-jamaah" },
                      { label: "Sendiri", className: "bg-sendiri" },
                      { label: "Belum isi", className: "bg-missed" },
                    ]}
                    data={shalat.weekly.map((b) => ({
                      label: b.label,
                      tooltip: `Tanggal ${b.label}`,
                      values: [b.jamaah, b.sendiri, b.missed],
                    }))}
                  />
                ) : (
                  <ChartEmpty>Belum ada hari yang terhitung pada bulan ini.</ChartEmpty>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}

const shortMonthFormat = new Intl.DateTimeFormat("id-ID", { month: "short", timeZone: "UTC" });
/** "Okt" — a bar label in the per-month charts. */
const shortMonth = (m: string) => shortMonthFormat.format(new Date(`${m}-01T00:00:00Z`));

// ─── Personal habit ────────────────────────────────────────────────────────

function HabitStats({
  program,
  stats,
  streak,
  isRange,
  perMonth,
}: {
  program: Program;
  stats: MonthlyStats;
  streak: number;
  isRange: boolean;
  perMonth: StatsSummary[];
}) {
  const color = habitColor(program.color);
  return (
    <div className="space-y-4">
      <section
        aria-label={isRange ? "Ringkasan periode" : "Ringkasan bulan"}
        className="grid gap-3 sm:grid-cols-[auto_1fr]"
      >
        <div className="card flex flex-col items-center justify-center gap-2 p-5">
          <ProgressRing value={stats.percentage} label="Persentase selesai" sublabel="selesai" />
          <p className="text-xs text-muted">
            {stats.hadir} dari {stats.effectiveDays} hari terjadwal
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="card col-span-2 flex items-center gap-3 p-4">
            <HabitTile program={program} />
            <div className="min-w-0">
              <p className="truncate font-semibold">{program.name}</p>
              <p className="truncate text-xs text-muted">
                {scheduleLabel(program.scheduleDays)}
                {!program.active && " · diarsipkan"}
                {program.description && ` · ${program.description}`}
              </p>
            </div>
          </div>
          <Stat label="Selesai" value={stats.hadir} hint="hari" tone="jamaah" />
          <Stat
            label="Rangkaian"
            value={
              <span className="inline-flex items-center gap-1.5">
                <Flame className="size-5 text-warning" aria-hidden />
                {streak}
              </span>
            }
            hint="hari berturut-turut"
          />
        </div>
      </section>

      {isRange ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <section aria-labelledby="peta-habit" className="card p-5">
            <h2 id="peta-habit" className="font-semibold">
              Peta kebiasaan
            </h2>
            <p className="mb-4 text-xs text-muted">Setiap kotak satu hari, Senin di baris atas</p>
            <HabitHeatmap days={stats.days} color={color} />
          </section>
          <section
            aria-labelledby="habit-per-bulan"
            className="card p-5"
            style={{ "--hc": color } as CSSProperties}
          >
            <h2 id="habit-per-bulan" className="font-semibold">
              Per bulan
            </h2>
            <p className="mb-4 text-xs text-muted">Hari selesai dan terlewat setiap bulan</p>
            {stats.effectiveDays > 0 ? (
              <StackedBars
                caption="Jumlah hari selesai dan terlewat per bulan"
                series={[
                  { label: "Selesai", className: "bg-[var(--hc)]" },
                  { label: "Terlewat", className: "bg-missed" },
                ]}
                data={perMonth.map((m) => ({
                  label: shortMonth(m.month),
                  tooltip: `${formatMonth(m.month)} · ${m.percentage}% selesai`,
                  values: [m.hadir, m.missed],
                }))}
              />
            ) : (
              <ChartEmpty>Belum ada hari yang terhitung pada periode ini.</ChartEmpty>
            )}
          </section>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <section aria-labelledby="kalender" className="card p-5">
            <h2 id="kalender" className="mb-4 font-semibold">
              Kalender
            </h2>
            <MonthCalendar stats={stats} kind="HABIT" color={color} />
          </section>
          <section aria-labelledby="catatan-habit" className="card p-5">
            <h2 id="catatan-habit" className="font-semibold">
              Terakhir selesai
            </h2>
            <p className="mb-3 text-xs text-muted">Hari yang Anda centang bulan ini</p>
            <RecentDone days={stats.days} />
          </section>
        </div>
      )}
    </div>
  );
}

/** GitHub-style map: one column per week (Monday on top), one square per day, done days in the habit's colour. */
function HabitHeatmap({ days, color }: { days: DayCell[]; color: string }) {
  const lead = days.length > 0 ? mondayIndex(days[0].date) : 0;
  return (
    <div className="scrollbar-none overflow-x-auto" style={{ "--hc": color } as CSSProperties}>
      <ol
        className="grid w-max grid-flow-col grid-rows-7 gap-[3px]"
        aria-label="Peta kebiasaan per hari"
      >
        {Array.from({ length: lead }, (_, i) => (
          <li key={`lead-${i}`} aria-hidden className="size-3.5" />
        ))}
        {days.map((day) => (
          <li
            key={day.date}
            title={`${formatDayLong(day.date)} · ${dayStateLabel(day.state, "HABIT")}`}
            className={cn(
              "size-3.5 rounded-[4px]",
              day.state === "HADIR"
                ? "bg-[var(--hc)]"
                : day.state === "MISSED"
                  ? "bg-missed"
                  : day.state === "PENDING"
                    ? "ring-2 ring-[var(--hc)] ring-inset"
                    : "bg-surface-2",
            )}
          >
            <span className="sr-only">
              {formatDayLong(day.date)}: {dayStateLabel(day.state, "HABIT")}
            </span>
          </li>
        ))}
      </ol>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-[var(--hc)]" aria-hidden />
          Selesai
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-missed" aria-hidden />
          Terlewat
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-surface-2" aria-hidden />
          Tidak terjadwal
        </li>
      </ul>
    </div>
  );
}

function RecentDone({ days }: { days: DayCell[] }) {
  const done = days
    .filter((d) => d.state === "HADIR")
    .reverse()
    .slice(0, 6);
  if (done.length === 0) return <ChartEmpty>Belum ada hari yang selesai bulan ini.</ChartEmpty>;
  return (
    <ul className="divide-y">
      {done.map((d) => (
        <li key={d.date} className="flex items-center justify-between gap-3 py-2.5 text-sm">
          {formatDayLong(d.date)}
          <CheckCircle2 className="size-4 text-primary" aria-label="Selesai" />
        </li>
      ))}
    </ul>
  );
}
