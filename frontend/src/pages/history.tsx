import { History, Inbox } from "lucide-react";

import { HistoryList, QueryError, historyDays } from "@/components/domain";
import { PeriodHeader } from "@/components/period-picker";
import { PageSkeleton } from "@/components/shell";
import { EmptyState, PageHeader } from "@/components/ui";
import { formatMonth, number } from "@/lib/date";

import { useOverview } from "./stats";

export default function HistoryPage() {
  const query = useOverview();

  if (query.isPending) return <PageSkeleton blocks={1} />;
  if (query.isError) return <QueryError error={query.error} onRetry={() => query.refetch()} />;

  const { program, programs, view, stats, tadarus, habit } = query.data;
  if (!program || !stats) {
    return (
      <>
        <PageHeader title="Riwayat" />
        <EmptyState
          icon={Inbox}
          title="Belum ada program"
          description="Riwayat akan muncul setelah ada program grup atau habit pribadi."
        />
      </>
    );
  }

  const period = query.data.period ?? { from: view.month, to: view.month, months: 1 };
  const isRange = period.months > 1;
  const days = historyDays(stats);
  // A range lists its days newest first, under one heading per month.
  const byMonth = new Map<string, typeof days>();
  for (const day of days)
    byMonth.set(day.date.slice(0, 7), [...(byMonth.get(day.date.slice(0, 7)) ?? []), day]);
  const strong = (n: number | string) => (
    <span className="font-semibold text-text tabular-nums">{n}</span>
  );

  return (
    <div
      className={query.isPlaceholderData ? "opacity-60 transition-opacity" : "transition-opacity"}
    >
      <PeriodHeader
        title="Riwayat"
        period={period}
        view={view}
        programs={programs}
        selected={program.slug}
      />

      {days.length === 0 ? (
        <EmptyState
          icon={History}
          title="Belum ada riwayat"
          description={`Belum ada hari yang terhitung pada ${isRange ? "periode" : "bulan"} ini.`}
        />
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">
            {habit ? (
              <>
                {strong(stats.hadir)} hari selesai · {strong(stats.missed)} terlewat
              </>
            ) : tadarus ? (
              <>
                {strong(stats.hadir)} sesi hadir · {strong(stats.missed)} belum isi ·{" "}
                {strong(number(tadarus.monthAyahs))} ayat
              </>
            ) : (
              <>
                {strong(stats.jamaah)} berjamaah · {strong(stats.sendiri)} sendiri ·{" "}
                {strong(stats.missed)} belum isi
              </>
            )}
          </p>
          {isRange ? (
            <div className="space-y-5">
              {[...byMonth].map(([month, monthDays]) => (
                <section key={month} aria-label={formatMonth(month)}>
                  <h2 className="mb-2 text-sm font-semibold text-muted">{formatMonth(month)}</h2>
                  <HistoryList days={monthDays} kind={program.kind} />
                </section>
              ))}
            </div>
          ) : (
            <HistoryList days={days} kind={program.kind} />
          )}
        </>
      )}
    </div>
  );
}
