import { History, Inbox } from "lucide-react";

import {
  HistoryList,
  MonthSwitcher,
  ProgramTabs,
  QueryError,
  historyDays,
} from "@/components/domain";
import { PageSkeleton } from "@/components/shell";
import { EmptyState, PageHeader } from "@/components/ui";
import { formatMonth, number } from "@/lib/date";

import { useOverview } from "./stats";

export default function HistoryPage() {
  const query = useOverview();

  if (query.isPending) return <PageSkeleton blocks={1} />;
  if (query.isError) return <QueryError error={query.error} onRetry={() => query.refetch()} />;

  const { program, programs, view, stats, tadarus } = query.data;
  if (!program || !stats) {
    return (
      <>
        <PageHeader title="Riwayat" />
        <EmptyState
          icon={Inbox}
          title="Belum ada program"
          description="Riwayat akan muncul setelah ada program aktif."
        />
      </>
    );
  }

  const days = historyDays(stats);
  const strong = (n: number | string) => (
    <span className="font-semibold text-text tabular-nums">{n}</span>
  );

  return (
    <div
      className={query.isPlaceholderData ? "opacity-60 transition-opacity" : "transition-opacity"}
    >
      <PageHeader
        title="Riwayat"
        description={`${program.name} · ${formatMonth(view.month)}`}
        actions={<MonthSwitcher view={view} />}
      />
      <ProgramTabs programs={programs} selected={program.slug} />

      {days.length === 0 ? (
        <EmptyState
          icon={History}
          title="Belum ada riwayat"
          description="Belum ada hari yang terhitung pada bulan ini."
        />
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">
            {tadarus ? (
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
          <HistoryList days={days} />
        </>
      )}
    </div>
  );
}
