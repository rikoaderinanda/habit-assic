import { useQuery } from "@tanstack/react-query";
import { Flame, Inbox } from "lucide-react";
import { useSearchParams } from "react-router";

import {
  ChartEmpty,
  MonthCalendar,
  MonthSummary,
  MonthSwitcher,
  ProgramTabs,
  QueryError,
  StackedBars,
  TadarusSummary,
} from "@/components/domain";
import { PageSkeleton } from "@/components/shell";
import { EmptyState, PageHeader } from "@/components/ui";
import { api, withQuery } from "@/lib/api";
import { dayOfMonth, formatDate, formatMonth } from "@/lib/date";
import { formatReading } from "@/lib/quran";
import type { OverviewResponse } from "@/lib/types";

/** Shared by Statistik and Riwayat: the selected program + month from the URL. */
export function useOverview() {
  const [params] = useSearchParams();
  const program = params.get("program") ?? undefined;
  const month = params.get("month") ?? undefined;
  return useQuery({
    queryKey: ["overview", program, month],
    queryFn: () => api.get<OverviewResponse>(withQuery("/api/me/overview", { program, month })),
  });
}

export default function StatsPage() {
  const query = useOverview();

  if (query.isPending) return <PageSkeleton />;
  if (query.isError) return <QueryError error={query.error} onRetry={() => query.refetch()} />;

  const { program, programs, view, stats, shalat, tadarus } = query.data;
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
      <PageHeader
        title="Statistik"
        description={`${program.name} · ${formatMonth(view.month)}`}
        actions={<MonthSwitcher view={view} />}
      />
      <ProgramTabs programs={programs} selected={program.slug} />

      {tadarus ? (
        <>
          <TadarusSummary
            stats={stats}
            monthAyahs={tadarus.monthAyahs}
            progress={tadarus.progress}
            className="mb-4"
          />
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
        </>
      ) : (
        <>
          <MonthSummary stats={stats} className="mb-4" />
          {shalat && (
            <div className="card mb-4 flex items-center gap-3 px-4 py-3 text-sm">
              <Flame className="size-5 text-warning" aria-hidden />
              <span>
                <span className="font-semibold tabular-nums">{shalat.streak} hari</span>{" "}
                <span className="text-muted">berjamaah berturut-turut (saat ini)</span>
              </span>
            </div>
          )}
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
        </>
      )}
    </div>
  );
}
