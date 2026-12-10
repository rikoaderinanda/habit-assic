import { useQuery } from "@tanstack/react-query";
import { Flame, Inbox } from "lucide-react";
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
import { EmptyState, PageHeader } from "@/components/ui";
import { api, withQuery } from "@/lib/api";
import { dayOfMonth, formatDate, formatMonth } from "@/lib/date";
import { formatReading } from "@/lib/quran";
import type { OverviewResponse } from "@/lib/types";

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

  const { program, programs, view, stats, shalat, tadarus } = query.data;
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
          description="Statistik akan muncul setelah ada program aktif."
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

      {tadarus ? (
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
