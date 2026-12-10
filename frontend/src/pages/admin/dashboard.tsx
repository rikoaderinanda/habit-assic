import { useQuery } from "@tanstack/react-query";
import { BookOpen, CalendarClock, ChevronRight, Clock, FolderKanban } from "lucide-react";
import { Link, useSearchParams } from "react-router";

import { MemberMiniList, ProgramTabs, QueryError, StackedBars } from "@/components/domain";
import { PageSkeleton } from "@/components/shell";
import { Avatar, EmptyState, LinkButton, PageHeader, Stat } from "@/components/ui";
import { api, withQuery } from "@/lib/api";
import {
  dayOfMonth,
  formatDate,
  formatDateShort,
  formatDateWithWeekday,
  formatDayLong,
  formatMonth,
  formatTime,
  formatWeekdayShort,
  number,
  relativeDay,
} from "@/lib/date";
import { displayName, scheduleLabel } from "@/lib/labels";
import { formatReading, readingLength } from "@/lib/quran";
import type { AdminDashboardResponse } from "@/lib/types";

const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

export default function AdminDashboardPage() {
  const [params] = useSearchParams();
  const program = params.get("program") ?? undefined;
  const query = useQuery({
    queryKey: ["admin-dashboard", program],
    queryFn: () => api.get<AdminDashboardResponse>(withQuery("/api/admin/dashboard", { program })),
  });

  if (query.isPending) return <PageSkeleton />;
  if (query.isError) return <QueryError error={query.error} onRetry={() => query.refetch()} />;

  const data = query.data;
  if (!data.program) {
    return (
      <>
        <PageHeader title="Dashboard Admin" />
        <EmptyState
          icon={FolderKanban}
          title="Belum ada program"
          description="Buat program pertama untuk mulai memantau anggota."
          action={<LinkButton to="/admin/programs">Kelola program</LinkButton>}
        />
      </>
    );
  }

  const { today, tadarus, lowest = [], average = 0, view } = data;
  const isTadarus = data.program.kind === "TADARUS";
  const memberLink = (id: string) => `/admin/members/${id}?program=${data.program!.slug}`;

  return (
    <div
      className={query.isPlaceholderData ? "opacity-60 transition-opacity" : "transition-opacity"}
    >
      <PageHeader
        title="Dashboard Admin"
        description={`${data.program.name} · ${formatDateWithWeekday(view.today)}`}
      />
      <ProgramTabs programs={data.programs} selected={data.program.slug} />

      {today && (
        <>
          <section aria-label="Statistik hari ini" className="mb-6">
            <h2 className="mb-3 text-sm font-semibold text-muted">Hari ini</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <Stat label="Total anggota" value={today.totalMembers} hint="anggota aktif" />
              <Stat
                label="Sudah input"
                value={today.reported}
                hint={`${pct(today.reported, today.totalMembers)}% anggota`}
              />
              <Stat
                label="Belum input"
                value={today.notReported}
                tone="missed"
                hint={`${pct(today.notReported, today.totalMembers)}% anggota`}
              />
              <Stat
                label="Berjamaah"
                value={today.jamaah}
                tone="jamaah"
                hint={`${pct(today.jamaah, today.totalMembers)}% anggota`}
              />
              <Stat
                label="Sendiri"
                value={today.sendiri}
                tone="sendiri"
                hint={`${pct(today.sendiri, today.totalMembers)}% anggota`}
                className="col-span-2 sm:col-span-1"
              />
            </div>
          </section>

          <div className="mb-6 grid gap-4 lg:grid-cols-[1fr_20rem]">
            <section aria-labelledby="tren" className="card p-5">
              <h2 id="tren" className="font-semibold">
                14 hari terakhir
              </h2>
              <p className="mb-4 text-xs text-muted">Jumlah anggota per status setiap hari</p>
              <StackedBars
                caption="Jumlah anggota berjamaah, sendiri, dan belum isi per hari selama 14 hari terakhir"
                series={[
                  { label: "Berjamaah", className: "bg-jamaah" },
                  { label: "Sendiri", className: "bg-sendiri" },
                  { label: "Belum isi", className: "bg-missed" },
                ]}
                data={today.trend.map((p) => ({
                  label: `${dayOfMonth(p.date)}`,
                  tooltip: `${formatWeekdayShort(p.date)}, ${formatDate(p.date)}`,
                  values: [p.jamaah, p.sendiri, p.missed],
                }))}
              />
            </section>

            <section aria-labelledby="belum-input" className="card p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 id="belum-input" className="flex items-center gap-2 font-semibold">
                  <Clock className="size-4 text-muted" aria-hidden />
                  Belum input hari ini
                </h2>
                <span className="text-sm font-semibold text-muted tabular-nums">
                  {today.notReported}
                </span>
              </div>
              <MemberMiniList
                items={today.pendingMembers.slice(0, 8)}
                empty="Alhamdulillah, semua anggota sudah input."
                linkTo={(u) => memberLink(u.id)}
              />
              {today.notReported > 8 && (
                <p className="mt-2 text-xs text-muted">+{today.notReported - 8} anggota lainnya</p>
              )}
            </section>
          </div>
        </>
      )}

      {tadarus && (
        <>
          <section aria-label="Sesi tadarus" className="mb-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-muted">
                {tadarus.session ? `Sesi ${formatDayLong(tadarus.session)}` : "Belum ada sesi"}
              </h2>
              <p className="flex items-center gap-1.5 text-xs text-muted">
                <CalendarClock className="size-3.5" aria-hidden />
                {scheduleLabel(data.program.scheduleDays)}
                {tadarus.nextSession && (
                  <>
                    {" "}
                    · berikutnya {formatDayLong(tadarus.nextSession)} (
                    {relativeDay(tadarus.nextSession, view.today)})
                  </>
                )}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Anggota" value={tadarus.totalMembers} hint="terjadwal" />
              <Stat
                label="Hadir"
                value={tadarus.reported.length}
                tone="jamaah"
                hint={`${pct(tadarus.reported.length, tadarus.totalMembers)}% anggota`}
              />
              <Stat
                label="Belum isi"
                value={tadarus.pendingMembers.length}
                tone="missed"
                hint={`${pct(tadarus.pendingMembers.length, tadarus.totalMembers)}% anggota`}
              />
              <Stat label="Ayat dibaca" value={number(tadarus.totalAyahs)} hint="sesi ini" />
            </div>
          </section>

          <div className="mb-6 grid gap-4 lg:grid-cols-[1fr_20rem]">
            <section aria-labelledby="bacaan" className="card p-5">
              <h2 id="bacaan" className="mb-3 flex items-center gap-2 font-semibold">
                <BookOpen className="size-4 text-muted" aria-hidden />
                Bacaan anggota
              </h2>
              {tadarus.reported.length === 0 ? (
                <p className="rounded-xl bg-surface-2 px-4 py-6 text-center text-sm text-muted">
                  Belum ada yang mengisi bacaan pada sesi ini.
                </p>
              ) : (
                <ul className="-mx-2">
                  {tadarus.reported.map((r) => (
                    <li key={r.member.id}>
                      <Link
                        to={memberLink(r.member.id)}
                        className="flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-surface-2"
                      >
                        <Avatar
                          name={r.member.name}
                          email={r.member.email}
                          image={r.member.image}
                          className="size-8 text-xs"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">
                            {displayName(r.member)}
                          </span>
                          <span className="block truncate text-xs text-muted">
                            {r.reading
                              ? `${formatReading(r.reading)} · ${readingLength(r.reading)} ayat`
                              : "—"}{" "}
                            · {formatTime(r.reportedAt)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section aria-labelledby="belum-tadarus" className="card p-5">
              <h2
                id="belum-tadarus"
                className="mb-3 flex items-center justify-between font-semibold"
              >
                Belum isi
                <span className="text-sm text-muted tabular-nums">
                  {tadarus.pendingMembers.length}
                </span>
              </h2>
              <MemberMiniList
                items={tadarus.pendingMembers.slice(0, 8)}
                empty="Semua anggota sudah mengisi."
                linkTo={(u) => memberLink(u.id)}
              />
              {tadarus.pendingMembers.length > 8 && (
                <p className="mt-2 text-xs text-muted">
                  +{tadarus.pendingMembers.length - 8} anggota lainnya
                </p>
              )}
            </section>
          </div>

          {tadarus.recent.length > 1 && (
            <section aria-labelledby="riwayat-sesi" className="card mb-6 p-5">
              <h2 id="riwayat-sesi" className="font-semibold">
                Sesi terakhir
              </h2>
              <p className="mb-4 text-xs text-muted">Kehadiran per sesi</p>
              <StackedBars
                caption="Jumlah anggota hadir dan belum isi per sesi"
                series={[
                  { label: "Hadir", className: "bg-jamaah" },
                  { label: "Belum isi", className: "bg-missed" },
                ]}
                data={tadarus.recent.map((s) => ({
                  label: formatDateShort(s.date),
                  tooltip: `${formatDate(s.date)} · ${number(s.ayat)} ayat`,
                  values: [s.hadir, Math.max(0, s.members - s.hadir)],
                }))}
              />
            </section>
          )}
        </>
      )}

      <section aria-labelledby="perhatian" className="card p-5">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="perhatian" className="font-semibold">
              Perlu perhatian · {data.month ? formatMonth(data.month) : ""}
            </h2>
            <p className="text-xs text-muted">
              {isTadarus ? "Kehadiran tadarus terendah" : "Persentase berjamaah terendah"} ·
              rata-rata <span className="font-semibold text-text tabular-nums">{average}%</span>
            </p>
          </div>
          <Link
            to={`/admin/members?program=${data.program.slug}&sort=percentage&dir=asc`}
            className="inline-flex items-center gap-0.5 text-sm font-medium text-primary hover:underline"
          >
            Semua anggota <ChevronRight className="size-4" aria-hidden />
          </Link>
        </div>
        <MemberMiniList
          items={lowest.map((r) => r.member)}
          empty="Belum ada data bulan ini."
          linkTo={(u) => memberLink(u.id)}
          trailing={(_, i) => {
            const r = lowest[i];
            return (
              <span className="flex items-center gap-3 text-right">
                <span className="hidden text-xs text-muted sm:inline">
                  {isTadarus
                    ? `${r.hadir}/${r.effectiveDays} sesi`
                    : `${r.jamaah}/${r.effectiveDays} hari`}
                </span>
                <span className="w-11 text-sm font-semibold tabular-nums">{r.percentage}%</span>
              </span>
            );
          }}
        />
      </section>
    </div>
  );
}
